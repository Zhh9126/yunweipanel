import os
import smbclient
import smbclient.path
from sqlalchemy.orm import Session
from ..models import SystemSetting
from ..utils.crypto import decrypt_value, is_encrypted

def _is_smb(path: str) -> bool:
    return path.startswith("\\\\") or path.startswith("//")

def ensure_smb_session(db: Session):
    settings = db.query(SystemSetting).filter(SystemSetting.key.in_(["smb_username", "smb_password"])).all()
    username = None
    password = None
    for s in settings:
        val = s.value
        if is_encrypted(val):
            val = decrypt_value(val)
        if s.key == "smb_username":
            username = val
        elif s.key == "smb_password":
            password = val
            
    if username:
        smbclient.ClientConfig(username=username, password=password)

def exists(path: str) -> bool:
    if _is_smb(path):
        try:
            smbclient.stat(path)
            return True
        except Exception:
            return False
    return os.path.exists(path)

def isdir(path: str) -> bool:
    if _is_smb(path):
        return smbclient.path.isdir(path)
    return os.path.isdir(path)

def listdir(path: str) -> list:
    if _is_smb(path):
        return smbclient.listdir(path)
    return os.listdir(path)

def makedirs(path: str, exist_ok: bool = True):
    if _is_smb(path):
        if exist_ok and exists(path):
            return
        smbclient.makedirs(path, exist_ok=exist_ok)
    else:
        os.makedirs(path, exist_ok=exist_ok)

def walk(path: str):
    if _is_smb(path):
        return smbclient.walk(path)
    return os.walk(path)

def open_file(path: str, mode: str = "r"):
    if _is_smb(path):
        return smbclient.open_file(path, mode=mode)
    return open(path, mode=mode)

def join(*args):
    if len(args) > 0 and _is_smb(args[0]):
        # Preserve leading \\ for SMB paths
        joined = "\\".join(arg.strip("\\/") for arg in args if arg)
        return "\\\\" + joined
    return os.path.join(*args)

def relpath(path: str, start: str):
    if _is_smb(path) or _is_smb(start):
        start_norm = start.replace("/", "\\").rstrip("\\")
        path_norm = path.replace("/", "\\")
        if path_norm.startswith(start_norm):
            return path_norm[len(start_norm):].lstrip("\\")
        return path_norm
    return os.path.relpath(path, start)

def basename(path: str):
    if _is_smb(path):
        return path.replace("/", "\\").rstrip("\\").split("\\")[-1]
    return os.path.basename(path)

def rename(src: str, dst: str):
    if _is_smb(src):
        import smbclient
        smbclient.rename(src, dst)
    else:
        os.rename(src, dst)

def remove(path: str):
    if _is_smb(path):
        import smbclient
        smbclient.remove(path)
    else:
        os.remove(path)

def rmtree(path: str):
    if _is_smb(path):
        import smbclient
        for root, dirs, files in smbclient.walk(path, topdown=False):
            for name in files:
                smbclient.remove(smbclient.path.join(root, name))
            for name in dirs:
                smbclient.rmdir(smbclient.path.join(root, name))
        smbclient.rmdir(path)
    else:
        import shutil
        shutil.rmtree(path)
