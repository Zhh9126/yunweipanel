import os
import json
import zipfile
import datetime
import tempfile
import shutil
import logging
import requests
from typing import Optional, List, Dict
from ..models import SystemSetting
from sqlalchemy.orm import Session
from . import fs_wrapper

logger = logging.getLogger(__name__)

BACKUP_FILES = [
    "service_panel.db",
    "config.yaml"
]

# 远程备份落盘的远程服务器默认目录（当未配置 local_path 时使用）
REMOTE_DEFAULT_BACKUP_DIR = "/opt/service-panel/backups"

def get_base_dir():
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

def _settings_prefix(server_id: Optional[int]) -> str:
    """备份配置命名空间前缀：本机 backup_*，远程 backup_{server_id}_*。"""
    return f"backup_{server_id}_" if server_id is not None else "backup_"

def create_backup_zip(entries: Optional[List[str]] = None) -> str:
    """Creates a backup zip file containing the specified files/dirs.

    - entries: 待备份的文件/目录清单（可绝对路径或相对 base_dir 的相对路径）。
      相对路径按 base_dir 解析；绝对路径原样归档（arcname 去掉前导 /）。
      目录会递归打包。若 entries 为空/None，回退到默认项 BACKUP_FILES（向后兼容）。
    Returns the path to the zip.
    """
    base_dir = get_base_dir()
    timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    tmp_dir = tempfile.mkdtemp()
    zip_filename = f"service_panel_backup_{timestamp}.zip"
    zip_path = os.path.join(tmp_dir, zip_filename)

    target_entries = list(entries) if entries else list(BACKUP_FILES)

    def _resolve(p: str) -> str:
        return p if os.path.isabs(p) else os.path.join(base_dir, p)

    def _arcname(entry: str, fpath: str) -> str:
        # 绝对路径：去掉前导 /，保留层级；相对路径：用原 entry
        if os.path.isabs(entry):
            return entry.lstrip("/") or os.path.basename(fpath)
        return entry

    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zipf:
        for entry in target_entries:
            fpath = _resolve(entry)
            if os.path.isdir(fpath):
                base_arc = _arcname(entry, fpath)
                for root, _, files in os.walk(fpath):
                    for f in files:
                        fp = os.path.join(root, f)
                        rel = os.path.relpath(fp, fpath)
                        arc = os.path.join(base_arc, rel) if base_arc else os.path.basename(fp)
                        zipf.write(fp, arcname=arc)
            elif os.path.isfile(fpath):
                zipf.write(fpath, arcname=_arcname(entry, fpath))
            else:
                logger.warning("备份项不存在，已跳过: %s (%s)", entry, fpath)

    return zip_path

def get_backup_settings(db: Session, server_id: Optional[int] = None) -> dict:
    """读取备份配置；按 server_id 命名空间隔离（本机 backup_*，远程 backup_{server_id}_*）。"""
    prefix = _settings_prefix(server_id)
    keys = [
        f"{prefix}local_enabled", f"{prefix}local_path",
        f"{prefix}network_enabled", f"{prefix}network_type",
        f"{prefix}network_path", f"{prefix}network_username", f"{prefix}network_password",
        f"{prefix}interval_hours", f"{prefix}backup_entries"
    ]
    settings = db.query(SystemSetting).filter(SystemSetting.key.in_(keys)).all()
    setting_map = {s.key: s.value for s in settings}

    raw_entries = setting_map.get(f"{prefix}backup_entries", "")
    backup_entries = []
    if raw_entries:
        try:
            parsed = json.loads(raw_entries)
            if isinstance(parsed, list):
                backup_entries = [str(x) for x in parsed]
        except Exception:
            backup_entries = []

    return {
        "server_id": server_id,
        "local_enabled": setting_map.get(f"{prefix}local_enabled") == "true",
        "local_path": setting_map.get(f"{prefix}local_path", ""),
        "network_enabled": setting_map.get(f"{prefix}network_enabled") == "true",
        "network_type": setting_map.get(f"{prefix}network_type", "smb"),
        "network_path": setting_map.get(f"{prefix}network_path", ""),
        "network_username": setting_map.get(f"{prefix}network_username", ""),
        "network_password": setting_map.get(f"{prefix}network_password", ""),
        "interval_hours": int(setting_map.get(f"{prefix}interval_hours", 24)),
        "backup_entries": backup_entries,
    }

def push_backup(zip_path: str, settings: dict, server_id: Optional[int] = None, db: Session = None):
    """Pushes the backup zip to the configured destination(s).

    - server_id 为 None：本机模式，沿用既有 local + network 推送（落盘到本机/网络共享）。
    - server_id 非 None：远程模式，经 get_executor 取目标机执行器，将 zip 经
      executor.put_file 推送到该远程服务器的 local_path（默认 /opt/service-panel/backups）。
      远程模式下不再执行本机 local/network 推送（local_path 即指代远程服务器上的路径）。
    """
    local_enabled = settings.get("local_enabled")
    local_path = settings.get("local_path")
    network_enabled = settings.get("network_enabled")
    network_type = settings.get("network_type")
    network_path = settings.get("network_path")

    filename = os.path.basename(zip_path)

    try:
        # ---- 远程目标（server_id 指定）----
        if server_id is not None:
            if not local_enabled and not network_enabled:
                logger.warning("远程备份：未启用任何目标（local_enabled / network_enabled 均关闭）")
            elif local_enabled:
                from .executor import get_executor
                executor = get_executor(server_id, db)
                target_dir = local_path or REMOTE_DEFAULT_BACKUP_DIR
                executor.makedirs(target_dir)
                remote_zip = os.path.join(target_dir, filename)
                if not executor.put_file(remote_zip, zip_path):
                    raise RuntimeError(f"备份推送到远程服务器 {server_id} 失败: {remote_zip}")
                logger.info(f"Backup pushed to remote server {server_id}: {remote_zip}")
            # 远程模式下网络目标由目标机自行处理，本机不再二次推送
            return

        # ---- 本机目标 ----
        # Push to local
        if local_enabled and local_path:
            os.makedirs(local_path, exist_ok=True)
            dest_path = os.path.join(local_path, filename)
            shutil.copy2(zip_path, dest_path)
            logger.info(f"Backup saved locally to {dest_path}")
        elif local_enabled:
            logger.warning("Local backup enabled but no path specified")

        # Push to network
        if network_enabled and network_path:
            if network_type == "smb":
                import smbclient
                if settings.get("network_username"):
                    smbclient.ClientConfig(username=settings.get("network_username"), password=settings.get("network_password", ""))

                fs_wrapper.makedirs(network_path, exist_ok=True)
                smb_dest = network_path.rstrip("\\/") + "\\" + filename

                with open(zip_path, "rb") as src:
                    with fs_wrapper.open_file(smb_dest, mode="wb") as dst:
                        dst.write(src.read())
                logger.info(f"Backup uploaded to SMB: {network_path}")

            elif network_type == "webdav":
                url = network_path
                if not url.endswith("/"):
                    url += "/"
                url += filename

                auth = None
                if settings.get("network_username") and settings.get("network_password"):
                    auth = (settings.get("network_username"), settings.get("network_password"))

                with open(zip_path, "rb") as f:
                    res = requests.put(url, data=f, auth=auth, timeout=60)
                if res.status_code not in (200, 201, 204):
                    raise ValueError(f"WebDAV upload failed with status {res.status_code}: {res.text}")
                logger.info(f"Backup uploaded to WebDAV: {url}")
        elif network_enabled:
            logger.warning("Network backup enabled but no path specified")

        if not local_enabled and not network_enabled:
            logger.warning("No backup destination enabled.")

    finally:
        # Cleanup temp file
        try:
            os.remove(zip_path)
            os.rmdir(os.path.dirname(zip_path))
        except:
            pass

def run_backup_now(db: Session, server_id: Optional[int] = None):
    """立即执行一次备份。server_id 为 None 表示本机，否则推送到指定远程服务器。"""
    settings = get_backup_settings(db, server_id)
    entries = settings.get("backup_entries") or []
    if not entries:
        raise ValueError("请先选择要备份的文件/目录")
    if server_id is None and not settings.get("local_enabled") and not settings.get("network_enabled"):
        raise ValueError("No backup destination enabled.")

    zip_path = create_backup_zip(entries)
    push_backup(zip_path, settings, server_id, db)

def restore_backup(zip_path: str):
    """Restores files from a backup zip to the base directory."""
    base_dir = get_base_dir()
    with zipfile.ZipFile(zip_path, 'r') as zipf:
        zipf.extractall(base_dir)
    logger.info("Backup restored successfully.")
