import os
import shutil
import datetime
import json
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import SystemSetting
from pydantic import BaseModel
from typing import List, Optional
from ..utils.backup_manager import get_backup_settings, run_backup_now, restore_backup, get_base_dir
import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/backup", tags=["backup"])

class BackupSettingsReq(BaseModel):
    local_enabled: bool
    local_path: str
    network_enabled: bool
    network_type: str
    network_path: str
    network_username: str = ""
    network_password: str = ""
    interval_hours: int
    backup_entries: List[str] = []

@router.get("/settings")
def get_settings(db: Session = Depends(get_db), server_id: Optional[int] = Query(None, description="远程服务器 ID，为空则本机配置")):
    return get_backup_settings(db, server_id)

@router.post("/settings")
def save_settings(req: BackupSettingsReq, db: Session = Depends(get_db), server_id: Optional[int] = Query(None, description="远程服务器 ID，为空则本机配置")):
    # 按 server_id 命名空间隔离配置：本机 -> backup_*，远程 -> backup_{server_id}_*
    prefix = f"backup_{server_id}_" if server_id is not None else "backup_"
    keys = {
        f"{prefix}local_enabled": "true" if req.local_enabled else "false",
        f"{prefix}local_path": req.local_path,
        f"{prefix}network_enabled": "true" if req.network_enabled else "false",
        f"{prefix}network_type": req.network_type,
        f"{prefix}network_path": req.network_path,
        f"{prefix}network_username": req.network_username,
        f"{prefix}network_password": req.network_password,
        f"{prefix}interval_hours": str(req.interval_hours),
        f"{prefix}backup_entries": json.dumps(req.backup_entries or []),
    }

    for k, v in keys.items():
        db_setting = db.query(SystemSetting).filter(SystemSetting.key == k).first()
        if db_setting:
            db_setting.value = v
        else:
            db_setting = SystemSetting(key=k, value=v)
            db.add(db_setting)

    db.commit()
    return {"message": "Backup settings saved"}

@router.post("/run")
def trigger_backup(db: Session = Depends(get_db), server_id: Optional[int] = Query(None, description="远程服务器 ID，为空则本机")):
    settings = get_backup_settings(db, server_id)
    entries = settings.get("backup_entries") or []
    if not entries:
        raise HTTPException(status_code=400, detail="请先选择要备份的文件/目录")
    try:
        run_backup_now(db, server_id)
        return {"message": "Backup executed successfully"}
    except Exception as e:
        logger.error(f"Backup failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/restore")
async def restore_from_upload(file: UploadFile = File(...)):
    if not file.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="Only .zip backup files are supported")
        
    temp_zip_path = os.path.join(get_base_dir(), "temp_restore.zip")
    try:
        with open(temp_zip_path, "wb") as f:
            shutil.copyfileobj(file.file, f)
            
        restore_backup(temp_zip_path)
        def _restart():
            import time, os, subprocess, sys
            time.sleep(2)
            try:
                if sys.platform == "win32":
                    subprocess.Popen(["cmd.exe", "/c", "start", "start.bat"], cwd=os.getcwd())
                else:
                    # On Linux, exiting the process will trigger systemd Restart=always
                    logger.info("Exiting process to allow systemd to restart the service.")
            except Exception as e:
                logger.error(f"Restart failed: {e}")
            os._exit(0)
        import threading
        threading.Thread(target=_restart, daemon=True).start()
        return {"message": "备份恢复成功，系统即将自动重启以应用更改..."}
    except Exception as e:
        logger.error(f"Restore failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if os.path.exists(temp_zip_path):
            os.remove(temp_zip_path)


import asyncio
_backup_task = None

async def backup_loop():
    from ..database import SessionLocal
    while True:
        db = SessionLocal()
        try:
            settings = get_backup_settings(db)
            enabled = settings.get('local_enabled') or settings.get('network_enabled')
            if enabled and settings.get('interval_hours', 0) > 0:
                last_backup = db.query(SystemSetting).filter(SystemSetting.key == 'last_backup_time').first()
                now = datetime.datetime.now()
                last_time = datetime.datetime.fromisoformat(last_backup.value) if last_backup and last_backup.value else None
                if not last_time or (now - last_time).total_seconds() >= settings['interval_hours'] * 3600:
                    logger.info('Starting scheduled backup...')
                    try:
                        run_backup_now(db)
                        if last_backup:
                            last_backup.value = now.isoformat()
                        else:
                            db.add(SystemSetting(key='last_backup_time', value=now.isoformat()))
                        db.commit()
                    except Exception as e:
                        logger.error(f'Scheduled backup failed: {e}')
        finally:
            db.close()
        await asyncio.sleep(3600)  # Check every hour

def start_backup_scheduler():
    global _backup_task
    if _backup_task is None or _backup_task.done():
        try:
            loop = asyncio.get_running_loop()
            if loop and loop.is_running():
                _backup_task = loop.create_task(backup_loop())
            else:
                _backup_task = asyncio.ensure_future(backup_loop())
        except Exception:
            _backup_task = asyncio.ensure_future(backup_loop())
