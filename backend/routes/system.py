from fastapi import APIRouter, File, UploadFile, HTTPException, Depends
import os
import tempfile
import subprocess
import shutil
from sqlalchemy.orm import Session
from typing import List

from ..database import get_db
from ..models import SystemSetting
from ..schemas import SystemSettingUpdate, SystemSettingResponse
from ..utils.crypto import encrypt_value, decrypt_value, is_encrypted
from ..utils import fs_wrapper
from pydantic import BaseModel
import smbclient
from ..utils import fs_wrapper
from pydantic import BaseModel
import smbclient

router = APIRouter(prefix="/api/system", tags=["System"])

SENSITIVE_KEYS = {"llm_api_key", "sso_client_secret", "smb_password"}


@router.get("/upgrade-log")
def get_upgrade_log():
    log_file = "/tmp/upgrade.log"
    if not os.path.exists(log_file):
        return {"log": ""}
    try:
        with open(log_file, "r", encoding="utf-8") as f:
            return {"log": f.read()}
    except Exception:
        return {"log": ""}


@router.get("/settings", response_model=List[SystemSettingResponse])
def get_system_settings(db: Session = Depends(get_db)):
    settings = db.query(SystemSetting).all()
    result = []
    for s in settings:
        val = s.value
        if s.key in SENSITIVE_KEYS and isinstance(val, str) and is_encrypted(val):
            val = decrypt_value(val)
        result.append(SystemSetting(key=s.key, value=val, updated_at=s.updated_at))
    return result


@router.post("/settings", response_model=SystemSettingResponse)
def update_system_setting(setting: SystemSettingUpdate, db: Session = Depends(get_db)):
    value = setting.value
    if setting.key in SENSITIVE_KEYS and isinstance(value, str) and value and not is_encrypted(value):
        value = encrypt_value(value)
    db_setting = db.query(SystemSetting).filter(SystemSetting.key == setting.key).first()
    if db_setting:
        db_setting.value = value
    else:
        db_setting = SystemSetting(key=setting.key, value=value)
        db.add(db_setting)
    db.commit()
    db.refresh(db_setting)
    display_value = db_setting.value
    if db_setting.key in SENSITIVE_KEYS and isinstance(display_value, str) and is_encrypted(display_value):
        display_value = decrypt_value(display_value)
    return SystemSetting(key=db_setting.key, value=display_value, updated_at=db_setting.updated_at)

@router.post("/self-upgrade")
async def self_upgrade(file: UploadFile = File(...)):
    """
    接收升级包，分离出一个后台进程覆盖文件并执行 upgrade.sh。
    """
    tmp_dir = "/tmp"
    zip_path = os.path.join(tmp_dir, "service-panel-upgrade.zip")
    
    try:
        # 写入上传的文件到临时目录
        with open(zip_path, "wb") as f:
            shutil.copyfileobj(file.file, f)
            
        # 准备后台脚本，先睡眠 2 秒让当前接口成功返回，然后解压并升级
        script_path = os.path.join(tmp_dir, "do_upgrade.sh")
        script_content = f"""#!/bin/bash
sleep 2
echo "开始解压新版升级包..." >> /tmp/upgrade.log
rm -rf /tmp/service-panel-update
unzip -o {zip_path} -d /tmp/service-panel-update >> /tmp/upgrade.log 2>&1
echo "开始执行升级脚本..." >> /tmp/upgrade.log
cd /tmp/service-panel-update
sudo bash upgrade.sh >> /tmp/upgrade.log 2>&1
echo "升级完成" >> /tmp/upgrade.log
"""
        with open(script_path, "w") as f:
            f.write(script_content)
        
        os.chmod(script_path, 0o755)
        
        # 使用 nohup 启动独立进程
        subprocess.Popen(
            ["nohup", "bash", script_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            preexec_fn=os.setpgrp
        )
        
        return {"message": "升级任务已提交，系统将于2秒后开始解压重启，请稍后刷新浏览器查看最新界面。"}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

from ..utils.github_proxy import get_proxy_list, get_active_github_proxy

@router.get("/github-proxy")
def get_github_proxy(db: Session = Depends(get_db)):
    proxies = get_proxy_list(db)
    active = get_active_github_proxy(db, force_check=False)
    return {"proxies": proxies, "active": active}

@router.post("/github-proxy/check")
def check_github_proxy(db: Session = Depends(get_db)):
    active = get_active_github_proxy(db, force_check=True)
    return {"active": active}

class FSBrowseRequest(BaseModel):
    path: str
    username: str = ""
    password: str = ""

@router.post("/fs/browse")
def browse_fs(req: FSBrowseRequest, db: Session = Depends(get_db)):
    path = req.path.strip()
    if not path:
        return {"directories": []}
        
    if path.startswith("smb://"):
        path = path.replace("smb://", "\\\\").replace("/", "\\")
        
    try:
        # if path is smb and we have credentials, configure session
        if fs_wrapper._is_smb(path):
            parts = [p for p in path.replace("/", "\\").split("\\") if p]
            if len(parts) < 2:
                # No share name provided, use impacket to list shares
                from impacket.smbconnection import SMBConnection
                from impacket.dcerpc.v5 import srvs, transport
                
                ip = parts[0] if parts else ""
                if not ip:
                    return {"directories": []}
                username = req.username or ""
                password = req.password or ""
                try:
                    smb = SMBConnection(ip, ip, sess_port=445)
                    smb.login(username, password)
                    rpcsvc = transport.DCERPCTransportFactory(rf'ncacn_np:{ip}[\pipe\srvsvc]')
                    rpcsvc.set_smb_connection(smb)
                    dce = rpcsvc.get_dce_rpc()
                    dce.connect()
                    dce.bind(srvs.MSRPC_UUID_SRVS)
                    resp = srvs.hNetrShareEnum(dce, 1)
                    shares = []
                    for share in resp['InfoStruct']['ShareInfo']['Level1']['Buffer']:
                        share_name = share['shi1_netname'][:-1]
                        if share_name not in ['IPC$', 'ADMIN$', 'C$']:
                            shares.append(share_name)
                    shares.sort()
                    return {"directories": shares}
                except Exception as e:
                    return {"directories": [], "error": f"Failed to list shares: {str(e)}"}
            
            if req.username:
                smbclient.ClientConfig(username=req.username, password=req.password)
            else:
                fs_wrapper.ensure_smb_session(db)
        
        if not fs_wrapper.exists(path) or not fs_wrapper.isdir(path):
            return {"directories": [], "error": "Path does not exist or is not a directory."}
            
        items = fs_wrapper.listdir(path)
        directories = []
        for item in items:
            item_path = fs_wrapper.join(path, item)
            try:
                if fs_wrapper.isdir(item_path):
                    directories.append(item)
            except:
                pass
                
        directories.sort()
        return {"directories": directories}
    except Exception as e:
        return {"directories": [], "error": str(e)}
