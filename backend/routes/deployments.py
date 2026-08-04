import os
import shutil
import tarfile
import zipfile
import tempfile
import fnmatch
import uuid
import json
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import List, Optional
import asyncio
from ..database import get_db
from ..models import Service, Deployment, AITroubleshootingSession, SystemSetting
from ..schemas import DeploymentResponse
from ..utils.process_manager import process_manager, ProcessManager, guess_start_command, detect_project_language
from ..utils.firewall import allow_port
from ..utils.executor import Executor, LocalExecutor, RemoteExecutor, get_executor
import yaml


def _safe_extract_zip(zf, dest):
    dest = os.path.realpath(dest)
    for member in zf.infolist():
        member_path = os.path.realpath(os.path.join(dest, member.filename))
        if not member_path.startswith(dest + os.sep) and member_path != dest:
            raise HTTPException(400, f"压缩包包含非法路径: {member.filename}")
    zf.extractall(dest)


def _safe_extract_tar(tf, dest):
    dest = os.path.realpath(dest)
    for member in tf.getmembers():
        member_path = os.path.realpath(os.path.join(dest, member.name))
        if not member_path.startswith(dest + os.sep) and member_path != dest:
            raise HTTPException(400, f"压缩包包含非法路径: {member.name}")
    tf.extractall(dest)


import socket
from datetime import datetime

# ===== AI 部署会话管理 =====
_deploy_sessions = {}  # session_id -> {"messages": [...], "pending_user_msgs": [], "status": "running"}


def _get_pm(service, db):
    from ..utils.executor import get_executor as _ge
    if service.server_id and db:
        return ProcessManager(executor=_ge(service.server_id, db))
    return process_manager


def _get_extract_cmd(file_path: str) -> str:
    import shlex
    q = shlex.quote(file_path)
    if file_path.endswith(".zip"):
        return f"unzip -o {q}"
    elif file_path.endswith((".tar.gz", ".tgz")):
        return f"tar xzf {q}"
    return None


_LOCAL_HOSTS = {"", "localhost", "127.0.0.1", "::1"}


def _parse_target(target_form):
    """解析前端传来的 target JSON（dict 或字符串）。无有效主机则返回 None。"""
    if not target_form:
        return None
    t = target_form
    if isinstance(t, str):
        try:
            import json
            t = json.loads(t)
        except Exception:
            return None
    if not isinstance(t, dict):
        return None
    host = (t.get("host") or "").strip()
    if not host or host.lower() in _LOCAL_HOSTS:
        return None
    return t


def _resolve_executor(server_id, db, target=None):
    """优先用 target 直连目标机；其次 server_id 预登记；最后本机。"""
    t = _parse_target(target)
    if t:
        port = int(t.get("ssh_port") or 22)
        user = t.get("username") or "root"
        auth = t.get("auth_type") or "password"
        if auth == "key" and t.get("private_key"):
            return RemoteExecutor(host=t["host"], port=port, username=user, private_key=t["private_key"])
        return RemoteExecutor(host=t["host"], port=port, username=user, password=t.get("password"))
    if server_id:
        return get_executor(server_id, db)
    return LocalExecutor()


def _host_fields(target):
    t = _parse_target(target)
    if not t:
        return {}
    auth = t.get("auth_type") or "password"
    return {
        "host": (t.get("host") or "").strip(),
        "ssh_port": int(t.get("ssh_port") or 22),
        "username": t.get("username"),
        "auth_type": auth,
        "password": t.get("private_key") if auth == "key" else t.get("password"),
    }


def _apply_target(service, target):
    for k, v in _host_fields(target).items():
        setattr(service, k, v)
    return service


def _do_extract_and_deploy(file_path: str, deploy_path: str, protected_files_str: str, executor: Executor = None) -> str:
    import shlex
    ex = executor or LocalExecutor()
    protected_patterns = [p.strip() for p in protected_files_str.split(",") if p.strip()]

    if ex.is_remote():
        ex.makedirs(deploy_path)
        _ecmd = _get_extract_cmd(file_path)
        if not _ecmd:
            return f"不支持的文件格式: {file_path}"
        q_deploy = shlex.quote(deploy_path)
        r = ex.exec_sync(f"mkdir -p {q_deploy} && cd {q_deploy} && test -f {shlex.quote(file_path)} && {_ecmd}", timeout=120)
        if r["exit_code"] != 0:
            return f"远程解压失败: {r['stderr']}"
        items = ex.list_dir(deploy_path)
        if len(items) == 1 and ex.is_dir(os.path.join(deploy_path, items[0])):
            sub_dir = os.path.join(deploy_path, items[0])
            ex.exec_sync(f"shopt -s dotglob && mv {shlex.quote(sub_dir)}/* {q_deploy}/ 2>/dev/null; rmdir {shlex.quote(sub_dir)} 2>/dev/null", timeout=30)
        return f"已解压到 {deploy_path}"

    ex.makedirs(deploy_path)
    temp_extract_dir = tempfile.mkdtemp()
    try:
        if file_path.endswith(".zip"):
            with zipfile.ZipFile(file_path, "r") as zf:
                _safe_extract_zip(zf, temp_extract_dir)
        elif file_path.endswith((".tar.gz", ".tgz")):
            with tarfile.open(file_path, "r:gz") as tf:
                _safe_extract_tar(tf, temp_extract_dir)
        else:
            return f"不支持的文件格式: {file_path}"

        extracted_items = [i for i in os.listdir(temp_extract_dir) if i != "__MACOSX"]
        if len(extracted_items) == 1 and os.path.isdir(os.path.join(temp_extract_dir, extracted_items[0])):
            source_dir = os.path.join(temp_extract_dir, extracted_items[0])
        else:
            source_dir = temp_extract_dir

        def is_protected(rel_path):
            for pattern in protected_patterns:
                if fnmatch.fnmatch(os.path.basename(rel_path), pattern) or fnmatch.fnmatch(rel_path, pattern):
                    return True
            return False

        # 清理目标目录中已不存在于新包里的文件（升级场景）
        skipped_protected = []
        if os.path.exists(deploy_path):
            for root, dirs, files in os.walk(deploy_path, topdown=False):
                rel_root = os.path.relpath(root, deploy_path)
                if rel_root == '.':
                    rel_root = ''
                for f in files:
                    rel_file = os.path.join(rel_root, f).replace("\\", "/")
                    if is_protected(rel_file):
                        skipped_protected.append(rel_file)
                        continue
                    if not os.path.exists(os.path.join(source_dir, rel_file)):
                        os.remove(os.path.join(root, f))
                for d in dirs:
                    rel_dir = os.path.join(rel_root, d).replace("\\", "/")
                    if is_protected(rel_dir) or is_protected(rel_dir + "/"):
                        continue
                    if not os.path.exists(os.path.join(source_dir, rel_dir)):
                        try:
                            os.rmdir(os.path.join(root, d))
                        except OSError:
                            pass

        def ignore_protected_copy(src, names):
            ignored = []
            rel_src = os.path.relpath(src, source_dir)
            if rel_src == '.':
                rel_src = ''
            for name in names:
                rel_path = os.path.join(rel_src, name).replace("\\", "/")
                if is_protected(rel_path):
                    ignored.append(name)
            return ignored

        shutil.copytree(source_dir, deploy_path, dirs_exist_ok=True, ignore=ignore_protected_copy)

        result = f"✅ 解压覆盖完成！部署目录: {deploy_path}"
        if skipped_protected:
            result += f"\n受保护文件已跳过 ({len(skipped_protected)} 个): {', '.join(skipped_protected[:20])}"
        return result
    except Exception as e:
        return f"❌ 解压覆盖失败: {str(e)}"
    finally:
        shutil.rmtree(temp_extract_dir, ignore_errors=True)

with open(os.path.join(os.path.dirname(__file__), "..", "..", "config.yaml"), "r", encoding="utf-8") as f:
    config = yaml.safe_load(f)

PACKAGES_DIR = config["storage"]["packages_dir"]
# 默认部署根目录（Linux 上正式部署时使用）
DEPLOY_ROOT = config["storage"].get("deploy_root", "/opt/services")

router = APIRouter(prefix="/api/deploy", tags=["deployments"])

def get_free_port(start_port=8000, max_port=65535, executor: Executor = None):
    ex = executor or LocalExecutor()
    if ex.is_remote():
        r = ex.exec_sync("ss -tlnp 2>/dev/null | awk '{print $4}' | grep -oP ':\\d+$' | sort -un", timeout=10)
        used = set()
        if r.get("exit_code") == 0:
            for line in r.get("stdout", "").strip().split("\n"):
                line = line.strip().lstrip(":")
                if line.isdigit():
                    used.add(int(line))
        for port in range(start_port, max_port + 1):
            if port not in used:
                return port
        return None
    for port in range(start_port, max_port + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(('0.0.0.0', port))
                return port
            except OSError:
                continue
    return None

@router.get("/recommend-port")
async def recommend_port(server_id: Optional[int] = None, target: Optional[str] = None, db: Session = Depends(get_db)):
    executor = _resolve_executor(server_id, db, target)
    port = get_free_port(executor=executor)
    if port:
        return {"port": port}
    raise HTTPException(status_code=500, detail="无法找到可用端口")


@router.post("/smart-upload")
async def smart_upload(
    service_name: str = Form(...),
    file: UploadFile = File(...),
    server_id: Optional[int] = Form(None),
    target: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    executor = _resolve_executor(server_id, db, target)
    upload_dir = os.path.join(PACKAGES_DIR, service_name, "pending")
    os.makedirs(upload_dir, exist_ok=True)
    file_path = os.path.join(upload_dir, file.filename)

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    if server_id or _parse_target(target):
        import shlex
        remote_path = f"/tmp/upload_{uuid.uuid4().hex}_{file.filename}"
        executor.upload_file(file_path, remote_path)
        remote_extract = f"/tmp/scan_{uuid.uuid4().hex}"
        _ecmd = _get_extract_cmd(remote_path)
        if not _ecmd:
            executor.exec_sync(f"rm -f {shlex.quote(remote_path)}")
            raise HTTPException(status_code=400, detail="不支持的文件格式")

        r = executor.exec_sync(f"mkdir -p {shlex.quote(remote_extract)} && cd {shlex.quote(remote_extract)} && {_ecmd}", timeout=120)
        if r["exit_code"] != 0:
            executor.exec_sync(f"rm -rf {shlex.quote(remote_extract)}")
            language = "unknown"
            indicators = []
            deploy_path = os.path.join(DEPLOY_ROOT, service_name)
            start_command = ""
            command_reason = "远程扫描失败，将由 AI 部署时自动识别"
            existing_service = db.query(Service).filter(Service.name == service_name).first()
            is_upgrade = existing_service is not None
            current_version = existing_service.current_version if existing_service else "无"
            remote_deploy_path = deploy_path if not is_upgrade else existing_service.deploy_path
            return {
                "service_name": service_name, "file_path": remote_path, "filename": file.filename,
                "language": language, "indicators": indicators,
                "deploy_path": remote_deploy_path,
                "start_command": start_command if not is_upgrade else existing_service.start_command,
                "command_reason": command_reason, "is_upgrade": is_upgrade,
                "current_version": current_version, "service_id": existing_service.id if existing_service else None,
                "server_id": server_id, "scan_failed": True,
                "scan_error": f"远程扫描解压失败: {r['stderr'][:200]}",
            }

        items = executor.list_dir(remote_extract)
        project_root = os.path.join(remote_extract, items[0]) if len(items) == 1 and executor.is_dir(os.path.join(remote_extract, items[0])) else remote_extract
        language, indicators = detect_project_language(project_root, executor=executor)
        deploy_path = os.path.join(DEPLOY_ROOT, service_name)
        start_command, command_reason = guess_start_command(language, project_root, executor=executor)

        existing_service = db.query(Service).filter(Service.name == service_name).first()
        is_upgrade = existing_service is not None
        current_version = existing_service.current_version if existing_service else "无"

        remote_deploy_path = deploy_path if not is_upgrade else existing_service.deploy_path
        executor.exec_sync(f"mkdir -p {shlex.quote(remote_deploy_path)} && shopt -s dotglob && cp -r {shlex.quote(project_root)}/* {shlex.quote(remote_deploy_path)}/ 2>/dev/null; rm -rf {shlex.quote(remote_extract)}")

        return {
            "service_name": service_name, "file_path": remote_path, "filename": file.filename,
            "language": language, "indicators": indicators,
            "deploy_path": remote_deploy_path,
            "start_command": start_command if not is_upgrade else existing_service.start_command,
            "command_reason": command_reason, "is_upgrade": is_upgrade,
            "current_version": current_version, "service_id": existing_service.id if existing_service else None,
            "server_id": server_id,
        }

    temp_dir = tempfile.mkdtemp(prefix="scan_")
    try:
        if file.filename.endswith(".zip"):
            with zipfile.ZipFile(file_path, "r") as zf:
                _safe_extract_zip(zf, temp_dir)
        elif file.filename.endswith((".tar.gz", ".tgz")):
            with tarfile.open(file_path, "r:gz") as tf:
                _safe_extract_tar(tf, temp_dir)
        else:
            raise HTTPException(status_code=400, detail="不支持的文件格式，仅支持 .zip / .tar.gz / .tgz")
    except (zipfile.BadZipFile, tarfile.TarError):
        raise HTTPException(status_code=400, detail="文件损坏或格式不正确")

    extracted_items = os.listdir(temp_dir)
    if len(extracted_items) == 1 and os.path.isdir(os.path.join(temp_dir, extracted_items[0])):
        project_root = os.path.join(temp_dir, extracted_items[0])
    else:
        project_root = temp_dir

    language, indicators = detect_project_language(project_root)
    deploy_path = os.path.join(DEPLOY_ROOT, service_name)
    start_command, command_reason = guess_start_command(language, project_root)

    existing_service = db.query(Service).filter(Service.name == service_name).first()
    is_upgrade = existing_service is not None
    current_version = existing_service.current_version if existing_service else "无"

    shutil.rmtree(temp_dir, ignore_errors=True)

    return {
        "service_name": service_name, "file_path": file_path, "filename": file.filename,
        "language": language, "indicators": indicators,
        "deploy_path": deploy_path if not is_upgrade else existing_service.deploy_path,
        "start_command": start_command if not is_upgrade else existing_service.start_command,
        "command_reason": command_reason, "is_upgrade": is_upgrade,
        "current_version": current_version, "service_id": existing_service.id if existing_service else None,
    }

@router.post("/server-path-analyze")
async def analyze_path(
    service_name: str = Form(...),
    file_path: str = Form(...),
    server_id: Optional[int] = Form(None),
    target: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    executor = _resolve_executor(server_id, db, target)
    import shlex
    filename = os.path.basename(file_path)
    remote_extract = f"/tmp/scan_{uuid.uuid4().hex}"
    _ecmd = _get_extract_cmd(file_path)
    if not _ecmd:
        raise HTTPException(status_code=400, detail="不支持的文件格式，仅支持 .zip / .tar.gz / .tgz")

    r = executor.exec_sync(f"mkdir -p {shlex.quote(remote_extract)} && cd {shlex.quote(remote_extract)} && {_ecmd}", timeout=120)
    if r["exit_code"] != 0:
        executor.exec_sync(f"rm -rf {shlex.quote(remote_extract)}")
        language = "unknown"
        indicators = []
        deploy_path = os.path.join(DEPLOY_ROOT, service_name)
        start_command = ""
        command_reason = "扫描失败，将由 AI 部署时自动识别"
    else:
        items = executor.list_dir(remote_extract)
        project_root = os.path.join(remote_extract, items[0]) if len(items) == 1 and executor.is_dir(os.path.join(remote_extract, items[0])) else remote_extract
        language, indicators = detect_project_language(project_root, executor=executor)
        deploy_path = os.path.join(DEPLOY_ROOT, service_name)
        start_command, command_reason = guess_start_command(language, project_root, executor=executor)
        executor.exec_sync(f"rm -rf {shlex.quote(remote_extract)}")

    existing_service = db.query(Service).filter(Service.name == service_name).first()
    is_upgrade = existing_service is not None
    current_version = existing_service.current_version if existing_service else "无"

    return {
        "service_name": service_name, "file_path": file_path, "filename": filename,
        "language": language, "indicators": indicators,
        "deploy_path": deploy_path if not is_upgrade else existing_service.deploy_path,
        "start_command": start_command if not is_upgrade else existing_service.start_command,
        "command_reason": command_reason, "is_upgrade": is_upgrade,
        "current_version": current_version, "service_id": existing_service.id if existing_service else None,
        "server_id": server_id,
    }

def get_project_context(root_dir, executor: Executor = None):
    ex = executor or LocalExecutor()
    tree_str = []
    file_contents = []
    total_chars = 0
    
    ext_counts = {}
    dir_counts = {}
    total_files_scanned = 0
    try:
        if ex.is_remote():
            r = ex.exec_sync(f"cd {root_dir} && find . -not -path './.git/*' -not -path './node_modules/*' -not -path './__pycache__/*' -not -path './venv/*' -not -path './.venv/*' -not -path './dist/*' -not -path './build/*' -not -path './.idea/*' | head -500", 30)
            lines = r.get("stdout", "").strip().split("\n") if r.get("exit_code") == 0 else []
            for line in lines:
                if not line.strip() or line == ".":
                    continue
                name = os.path.basename(line)
                ext = os.path.splitext(name)[1].lower() or "无后缀文件"
                ext_counts[ext] = ext_counts.get(ext, 0) + 1
                if "/" not in line[2:]:
                    dir_counts[name] = dir_counts.get(name, 0) + 1
                total_files_scanned += 1
                tree_str.append(line)
        else:
            for root, dirs, files in os.walk(root_dir):
                dirs[:] = [d for d in dirs if d not in ['.git', 'node_modules', '__pycache__', 'venv', '.venv', '.idea', 'dist', 'build']]
                for d in dirs:
                    dir_counts[d] = dir_counts.get(d, 0) + 1
                for f in files:
                    total_files_scanned += 1
                    ext = os.path.splitext(f)[1].lower() or "无后缀文件"
                    ext_counts[ext] = ext_counts.get(ext, 0) + 1
    except Exception:
        pass
        
    top_dirs = sorted(dir_counts.items(), key=lambda x: x[1], reverse=True)[:20]
    top_exts = sorted(ext_counts.items(), key=lambda x: x[1], reverse=True)[:20]
    
    stats_str = f"项目扫描 (约 {total_files_scanned} 文件):\n"
    stats_str += "常见目录: " + ", ".join([f"{k}({v})" for k, v in top_dirs]) + "\n"
    stats_str += "常见后缀: " + ", ".join([f"{k}({v})" for k, v in top_exts]) + "\n"

    def walk_tree(current_dir, current_depth):
        nonlocal total_chars
        if current_depth > 10: return
        try:
            for item in ex.list_dir(current_dir):
                if item in ['.git', 'node_modules', '__pycache__', 'venv', '.venv', '.idea', 'dist', 'build']:
                    continue
                path = os.path.join(current_dir, item)
                indent = "  " * current_depth
                if ex.is_dir(path):
                    tree_str.append(f"{indent}{item}/")
                    walk_tree(path, current_depth + 1)
                else:
                    tree_str.append(f"{indent}{item}")
                    if total_chars < 500000:
                        if item.endswith(('.py', '.js', '.json', '.md', '.txt', '.html', '.css', '.sh', '.yaml', '.yml', '.toml', '.rs', '.go', '.java', '.c', '.cpp', '.h', 'Dockerfile', 'docker-compose.yml')):
                            try:
                                content = ex.read_file(path)
                                if content and len(content) < 100000:
                                    file_contents.append(f"\n--- {item} ---\n{content}")
                                    total_chars += len(content)
                            except Exception:
                                pass
        except Exception:
            pass
            
    walk_tree(root_dir, 0)
    
    if len(tree_str) > 10000:
        tree_str = tree_str[:10000]
        tree_str.append("... (目录过大已截断)")
        
    context = f"【统计】\n{stats_str}\n\n【目录树】\n" + "\n".join(tree_str) + "\n\n【核心文件】\n" + "".join(file_contents)
    return context[:600000]

from .ai import _get_openai_client

@router.post("/ai-analyze")
async def ai_analyze_deployment(
    file_path: str = Form(...),
    server_id: Optional[int] = Form(None),
    target: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    """
    AI 智能分析包：解压并读取结构，交由 LLM 判断如何部署和保护文件
    """
    executor = _resolve_executor(server_id, db, target)

    if executor.is_remote():
        remote_extract = f"/tmp/ai_scan_{uuid.uuid4().hex}"
        _ecmd = _get_extract_cmd(file_path)
        if not _ecmd:
            executor.exec_sync(f"rm -rf '{remote_extract}'")
            raise HTTPException(status_code=500, detail="不支持的文件格式")
        r = executor.exec_sync(f"mkdir -p '{remote_extract}' && cd '{remote_extract}' && {_ecmd}", timeout=120)
        if r["exit_code"] != 0:
            executor.exec_sync(f"rm -rf {remote_extract}")
            raise HTTPException(status_code=500, detail=f"远程解压失败: {r['stderr']}")

        items = executor.list_dir(remote_extract)
        project_root = os.path.join(remote_extract, items[0]) if len(items) == 1 and executor.is_dir(os.path.join(remote_extract, items[0])) else remote_extract

        try:
            context = get_project_context(project_root, executor=executor)
        except Exception as e:
            executor.exec_sync(f"rm -rf {remote_extract}")
            raise HTTPException(status_code=500, detail=f"项目解析失败: {str(e)}")
        finally:
            executor.exec_sync(f"rm -rf {remote_extract}")
    else:
        temp_dir = tempfile.mkdtemp(prefix="ai_scan_")
        try:
            if file_path.endswith(".zip"):
                with zipfile.ZipFile(file_path, "r") as zf:
                    _safe_extract_zip(zf, temp_dir)
            elif file_path.endswith((".tar.gz", ".tgz")):
                with tarfile.open(file_path, "r:gz") as tf:
                    _safe_extract_tar(tf, temp_dir)

            extracted_items = os.listdir(temp_dir)
            if len(extracted_items) == 1 and os.path.isdir(os.path.join(temp_dir, extracted_items[0])):
                project_root = os.path.join(temp_dir, extracted_items[0])
            else:
                project_root = temp_dir

            context = get_project_context(project_root)
        except Exception as e:
            shutil.rmtree(temp_dir, ignore_errors=True)
            raise HTTPException(status_code=500, detail=f"文件解析失败: {str(e)}")
        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)
        
    prompt = f"""
你是一个高级代码部署专家。以下是用户上传的源码包/部署包的结构与核心内容：
```
{context}
```
你需要分析这个项目，决定如何部署它，并找出需要被保护以免被覆盖的敏感/数据文件。

任务：
1. 识别它是基于 `docker` 部署还是 `source`（直接物理机运行）部署。如果存在 Dockerfile 或 docker-compose.yml 优先选 docker。
2. 推断出启动该项目的命令 (`start_command`)，如果是 docker 可能是 `docker-compose up -d` 或者 `docker run...`。
3. 推断在升级覆盖时，哪些文件是属于用户的“数据”、“配置”、“日志”或“数据库”，必须被绝对保护以免覆盖。列出 glob 格式的黑名单。

请输出合法的 JSON：
{{
    "install_mode": "docker",  // 或 "source"
    "start_command": "docker-compose up -d", 
    "protected_files": "*.db, *.sqlite3, config.yaml, data/, logs/, .env",
    "reasoning": "我看到根目录有 docker-compose.yml..."
}}
不要有 markdown 包装。
"""
    try:
        client, model = await _get_openai_client(db)
        resp = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2
        )
        content = resp.choices[0].message.content.strip()
        if content.startswith("```json"):
            content = content[7:-3]
        if content.startswith("```"):
            content = content[3:-3]
            
        return json.loads(content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI 分析失败: {str(e)}")

@router.post("/ai-uninstall-analyze/{service_id}")
async def ai_uninstall_analyze(
    service_id: int,
    db: Session = Depends(get_db)
):
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="服务不存在")
        
    prompt = f"""
你是一个高级 Linux 运维专家。用户想要彻底卸载一个运行在服务器上的服务。
【服务名称】: {service.name}
【部署路径】: {service.deploy_path}
【启动命令】: {service.start_command}

任务：
1. 推理出需要执行哪些清理命令来完全停止该服务并删除它的部署文件。
2. 如果是 docker 部署的，可能需要执行 `docker-compose down -v` 或 `docker rm -f` 等。
3. 如果是源码启动的，可能需要 `pm2 delete`，`systemctl stop`，或者通过 ps/kill 杀掉相关进程。
4. 最后提供删除部署路径 `{service.deploy_path}` 内所有文件的命令 (请尽量使用 `rm -rf {service.deploy_path}`，但是不要删除挂载卷等系统级别关键文件，绝不能 `rm -rf /`)。

请输出合法的 JSON，包含如下两项：
{{
    "stop_commands": "要停止进程的单行或多行命令（用 && 连接也可以）",
    "delete_commands": "要删除部署路径的命令",
    "reasoning": "你的推理过程简述"
}}
不要输出任何 markdown 包装，仅输出合法 JSON 文本。
"""
    try:
        client, model = await _get_openai_client(db)
        resp = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2
        )
        content = resp.choices[0].message.content.strip()
        if content.startswith("```json"):
            content = content[7:-3]
        if content.startswith("```"):
            content = content[3:-3]
            
        result = json.loads(content)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI 卸载分析失败: {str(e)}")


@router.post("/confirm")
def confirm_deploy(
    service_name: str = Form(...),
    file_path: str = Form(...),
    language: str = Form(...),
    deploy_path: str = Form(...),
    start_command: str = Form(...),
    version: str = Form(...),
    mode: str = Form(...),
    install_mode: str = Form("source"),
    port: Optional[int] = Form(None),
    auto_firewall: bool = Form(False),
    protected_files: str = Form(""),
    server_id: Optional[int] = Form(None),
    target: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    executor = _resolve_executor(server_id, db, target)
    pm = ProcessManager(executor=executor)

    executor.makedirs(deploy_path)

    service = db.query(Service).filter(Service.name == service_name).first()

    if mode == "upgrade":
        if not service:
            raise HTTPException(status_code=404, detail="升级失败：找不到已有服务记录")
        pm.stop_service(service.name, service.pid, systemd_unit=service.systemd_unit, deploy_path=service.deploy_path, install_mode=service.install_mode)
        service.pid = None
        service.status = "stopped"
        db.commit()

    if server_id or _parse_target(target):
        import shlex
        remote_file = file_path
        _ecmd = _get_extract_cmd(remote_file)
        if not _ecmd:
            raise HTTPException(status_code=500, detail="不支持的文件格式")
        q_deploy = shlex.quote(deploy_path)
        r = executor.exec_sync(f"mkdir -p {q_deploy} && cd {q_deploy} && {_ecmd}", timeout=120)
        if r["exit_code"] != 0:
            raise HTTPException(status_code=500, detail=f"远程解压失败: {r['stderr']}")
        items = executor.list_dir(deploy_path)
        if len(items) == 1 and executor.is_dir(os.path.join(deploy_path, items[0])):
            sub_dir = os.path.join(deploy_path, items[0])
            executor.exec_sync(f"shopt -s dotglob && mv {shlex.quote(sub_dir)}/* {q_deploy}/ 2>/dev/null; rmdir {shlex.quote(sub_dir)} 2>/dev/null", timeout=30)
    else:
        import tempfile as _tf
        import fnmatch as _fn
        protected_patterns = [p.strip() for p in protected_files.split(",") if p.strip()]
        temp_extract_dir = _tf.mkdtemp()
        try:
            if file_path.endswith(".zip"):
                with zipfile.ZipFile(file_path, "r") as zf:
                    _safe_extract_zip(zf, temp_extract_dir)
            elif file_path.endswith((".tar.gz", ".tgz")):
                with tarfile.open(file_path, "r:gz") as tf:
                    _safe_extract_tar(tf, temp_extract_dir)

            extracted_items = [i for i in os.listdir(temp_extract_dir) if i != "__MACOSX"]
            if len(extracted_items) == 1 and os.path.isdir(os.path.join(temp_extract_dir, extracted_items[0])):
                source_dir = os.path.join(temp_extract_dir, extracted_items[0])
            else:
                source_dir = temp_extract_dir

            def is_protected(rel_path):
                for pattern in protected_patterns:
                    if _fn.fnmatch(os.path.basename(rel_path), pattern) or _fn.fnmatch(rel_path, pattern):
                        return True
                return False

            if os.path.exists(deploy_path):
                for root, dirs, files in os.walk(deploy_path, topdown=False):
                    rel_root = os.path.relpath(root, deploy_path)
                    if rel_root == '.':
                        rel_root = ''
                    for f in files:
                        rel_file = os.path.join(rel_root, f).replace("\\", "/")
                        if is_protected(rel_file):
                            continue
                        if not os.path.exists(os.path.join(source_dir, rel_file)):
                            os.remove(os.path.join(root, f))
                    for d in dirs:
                        rel_dir = os.path.join(rel_root, d).replace("\\", "/")
                        if is_protected(rel_dir) or is_protected(rel_dir + "/"):
                            continue
                        if not os.path.exists(os.path.join(source_dir, rel_dir)):
                            try:
                                os.rmdir(os.path.join(root, d))
                            except OSError:
                                pass

            def ignore_protected_copy(src, names):
                ignored = []
                rel_src = os.path.relpath(src, source_dir)
                if rel_src == '.':
                    rel_src = ''
                for name in names:
                    rel_path = os.path.join(rel_src, name).replace("\\", "/")
                    if is_protected(rel_path):
                        ignored.append(name)
                return ignored

            shutil.copytree(source_dir, deploy_path, dirs_exist_ok=True, ignore=ignore_protected_copy)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"解压或文件合并失败: {e}")
        finally:
            shutil.rmtree(temp_extract_dir, ignore_errors=True)

    # 5. 创建或更新服务记录
    env_vars_dict = {}
    if port is not None:
        env_vars_dict["PORT"] = str(port)

    if mode == "new":
        if service:
            raise HTTPException(status_code=400, detail="该服务名已存在，请选择升级模式")
        service = Service(
            name=service_name,
            language=language,
            deploy_path=deploy_path,
            start_command=start_command,
            env_vars=env_vars_dict,
            current_version=version,
            status="stopped",
            install_mode=install_mode,
            server_id=server_id
        )
        db.add(service)
        db.commit()
        db.refresh(service)
        _apply_target(service, target)
        db.commit()
    else:
        service.deploy_path = deploy_path
        service.start_command = start_command
        service.current_version = version
        service.install_mode = install_mode
        service.server_id = server_id
        _apply_target(service, target)
        if port is not None:
            existing_env = service.env_vars or {}
            existing_env["PORT"] = str(port)
            service.env_vars = existing_env
        db.commit()

    # 6. 记录部署历史
    deployment = Deployment(
        service_id=service.id,
        version=version,
        package_path=file_path,
        status="success"
    )
    db.add(deployment)
    db.commit()

    pid, status = pm.start_service(
        service.name,
        service.start_command,
        service.deploy_path,
        service.env_vars,
        systemd_unit=service.systemd_unit,
        manage_unit_file=bool(service.manage_unit_file if service.manage_unit_file is not None else 1),
        install_mode=service.install_mode
    )
    service.pid = pid
    service.status = status
    db.commit()

    # 8. 自动放行防火墙
    if auto_firewall and port is not None:
        allow_port(port, executor=executor)

    action_zh = "全新部署" if mode == "new" else "升级"
    status_zh = "运行中" if status == "running" else "启动失败"
    return {
        "message": f"{action_zh}完成！服务当前状态: {status_zh}",
        "service_id": service.id,
        "status": status,
        "pid": pid,
    }


# ===== 保留原有接口（历史记录、回滚等） =====

@router.post("/upload")
async def upload_package(
    service_id: int = Form(...),
    version: str = Form(...),
    file: UploadFile = File(...),
    server_id: Optional[int] = Form(None),
    target: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="找不到该服务")

    service_pkg_dir = os.path.join(PACKAGES_DIR, service.name, version)
    os.makedirs(service_pkg_dir, exist_ok=True)

    file_path = os.path.join(service_pkg_dir, file.filename)

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    if server_id or _parse_target(target):
        executor = _resolve_executor(server_id, db, target)
        remote_dir = f"/tmp/upload_{service.name}_{version}"
        remote_path = f"{remote_dir}/{file.filename}"
        executor.exec_sync(f"mkdir -p {remote_dir}", timeout=10)
        executor.upload_file(file_path, remote_path)

    deployment = Deployment(
        service_id=service.id,
        version=version,
        package_path=file_path,
        status="uploaded"
    )
    db.add(deployment)
    db.commit()
    db.refresh(deployment)

    return {"message": "源码包上传成功", "deployment_id": deployment.id}


@router.api_route("/ai-execute", methods=["GET", "POST"])
async def ai_execute_deploy(
    request: Request,
    service_name: str = Form(""),
    file_path: str = Form(""),
    language: str = Form(""),
    deploy_path: str = Form(""),
    start_command: str = Form(""),
    version: str = Form(""),
    mode: str = Form(""),
    install_mode: str = Form("source"),
    port: Optional[int] = Form(None),
    auto_firewall: bool = Form(False),
    protected_files: str = Form(""),
    db_config: str = Form(""),
    server_id: Optional[int] = Form(None),
    target: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    if request.method == "GET":
        qp = dict(request.query_params)
        service_name = qp.get("service_name", "")
        file_path = qp.get("file_path", "")
        language = qp.get("language", "")
        deploy_path = qp.get("deploy_path", "")
        start_command = qp.get("start_command", "")
        version = qp.get("version", "v1.0.0")
        mode = qp.get("mode", "new")
        install_mode = qp.get("install_mode", "source")
        port = int(qp["port"]) if "port" in qp else None
        auto_firewall = qp.get("auto_firewall", "false").lower() == "true"
        protected_files = qp.get("protected_files", "")
        db_config = qp.get("db_config", "")
        server_id = int(qp["server_id"]) if "server_id" in qp else None
        target = qp.get("target")

    if request.method == "GET":
        qp = dict(request.query_params)
        existing_session_id = qp.get("session_id")
        if existing_session_id and existing_session_id in _deploy_sessions:
            session_id = existing_session_id
            session = _deploy_sessions[session_id]
            async def subscriber():
                for msg in session.get("stream_history", []):
                    yield msg
                if session["status"] != "running":
                    return
                q = asyncio.Queue()
                session.setdefault("queues", []).append(q)
                try:
                    while session["status"] == "running":
                        try:
                            msg = await asyncio.wait_for(q.get(), timeout=2.0)
                            yield msg
                            if "[DONE]" in msg:
                                break
                        except asyncio.TimeoutError:
                            yield ": keepalive\n\n"
                finally:
                    if q in session["queues"]:
                        session["queues"].remove(q)
            return StreamingResponse(subscriber(), media_type="text/event-stream")

    if not service_name or not file_path or not deploy_path:
        return StreamingResponse(
            iter([f"data: {json.dumps({'error': '缺少必要参数 (service_name, file_path, deploy_path)'})}\n\n"]),
            media_type="text/event-stream"
        )

    session_id = str(uuid.uuid4())[:8]
    _deploy_sessions[session_id] = {
        "messages": [],
        "pending_user_msgs": [],
        "status": "running",
        "stream_history": [],
        "queues": []
    }

    executor = _resolve_executor(server_id, db, target)
    pm = ProcessManager(executor=executor)

    async def event_generator():
        # 第一条消息：返回 session_id 给客户端
        yield f"data: {json.dumps({'session_id': session_id})}\n\n"
        yield f"data: {json.dumps({'content': f'🚀 [系统] AI 全权托管部署启动！会话 ID: {session_id}\\n\\n'})}\n\n"

        try:
            # 1. 停止旧服务（升级场景）
            service = db.query(Service).filter(Service.name == service_name).first()
            if mode == "upgrade":
                if not service:
                    yield f"data: {json.dumps({'error': '找不到已有服务记录'})}\n\n"
                    return
                pm.stop_service(service.name, service.pid, systemd_unit=service.systemd_unit, deploy_path=service.deploy_path, install_mode=service.install_mode)
                service.pid = None
                service.status = "stopped"
                db.commit()
                yield f"data: {json.dumps({'content': '✅ [系统] 已停止旧版服务。\\n\\n'})}\n\n"

            # 2. 创建/更新服务记录
            env_vars_dict = {}
            if port is not None:
                env_vars_dict["PORT"] = str(port)
            if mode == "new":
                service = Service(name=service_name, language=language, deploy_path=deploy_path, start_command=start_command, env_vars=env_vars_dict, current_version=version, status="stopped", install_mode=install_mode, server_id=server_id)
                db.add(service)
                db.commit()
                db.refresh(service)
                _apply_target(service, target)
                db.commit()
            else:
                service.deploy_path = deploy_path
                service.start_command = start_command
                service.current_version = version
                service.install_mode = install_mode
                service.server_id = server_id
                _apply_target(service, target)
                if port is not None:
                    existing_env = service.env_vars or {}
                    existing_env["PORT"] = str(port)
                    service.env_vars = existing_env
                db.commit()

            # 3. 收集项目上下文（目录结构+核心文件内容）
            yield f"data: {json.dumps({'content': '📂 [系统] 正在扫描项目结构，为 AI 提供上下文...\\n'})}\n\n"
            project_context = ""
            if executor.path_exists(deploy_path):
                try:
                    project_context = get_project_context(deploy_path, executor=executor)[:80000]
                except Exception:
                    project_context = "(扫描失败，AI 将在解压后自行探索)"
            else:
                project_context = "(部署目录尚不存在，AI 将在解压后自行探索)"

            # 4. 收集历史部署知识库
            knowledge_context = ""
            try:
                past_troubleshoots = db.query(AITroubleshootingSession).filter(
                    AITroubleshootingSession.service_id == service.id,
                    AITroubleshootingSession.status == "resolved"
                ).order_by(AITroubleshootingSession.id.desc()).limit(5).all()
                if past_troubleshoots:
                    knowledge_context = "【历史排障知识库：该服务曾遇到的问题与解决方案】\n"
                    for ps in past_troubleshoots:
                        if ps.summary:
                            knowledge_context += f"- {ps.summary}\n"
            except Exception:
                pass

            # 5. 交给大模型 —— AI 从此刻起全权接管
            yield f"data: {json.dumps({'content': '🤖 [AI] 正在接管全部部署任务（解压、依赖、环境、启动）...\\n\\n'})}\n\n"

            client, model_name = await _get_openai_client(db)

            db_config_data = None
            try:
                db_config_data = json.loads(db_config) if db_config else None
            except Exception:
                pass
            if not db_config_data:
                svc = db.query(Service).filter(Service.name == service_name).first()
                if svc and svc.db_config:
                    db_config_data = svc.db_config
            
            db_config_prompt = ""
            if not db_config_data:
                db_config_data = _detect_db_config(deploy_path, language)
            
            # 提取 GitHub 代理
            proxy_setting = db.query(SystemSetting).filter(SystemSetting.key == "github_proxies").first()
            github_proxies = proxy_setting.value if proxy_setting and proxy_setting.value else "https://gh-proxy.org, https://hk.gh-proxy.org, https://cdn.gh-proxy.org"

            if db_config_data:
                db_type = db_config_data.get("db_type", "")
                db_host = db_config_data.get("db_host", "")
                db_port = db_config_data.get("db_port", "")
                db_name = db_config_data.get("db_name", "")
                db_user = db_config_data.get("db_user", "")
                db_pass = db_config_data.get("db_password", "")
                db_url = db_config_data.get("db_url", "")
                preserve = db_config_data.get("preserve_db_config", False)
                if preserve:
                    db_config_prompt = f"""
【数据库连接配置 - ⚠️ 仅参考，严禁修改生产环境配置文件】
- 数据库类型: {db_type or '未指定'}
- 主机: {db_host or '未指定'}
- 端口: {db_port or '未指定'}
- 数据库名: {db_name or '未指定'}
- 用户名: {db_user or '未指定'}
- 密码: {'已配置' if db_pass else '未指定'}
- 连接URL: {db_url or '未指定'}

🔒 【严格约束 - 不可违反】
用户已明确要求 **不覆盖生产环境的数据库配置文件**。你**绝对不可**修改、覆盖或重写以下类型的文件：
- .env, .env.production, .env.local 等环境变量文件中的数据库相关行
- config.yaml, config.json, application.yml, settings.py 等配置文件中的数据库连接部分
- 任何包含数据库连接字符串、DB_HOST、DB_PORT、DB_NAME、DB_USER、DB_PASSWORD、DATABASE_URL 等变量的文件

你的职责仅限于：
1. 检查这些配置文件是否存在且格式正确
2. 确认应用能正常读取现有配置
3. 如果发现配置文件缺失或严重错误，向用户报告而非自行修改
4. 上述配置信息仅供参考，帮助你理解项目的数据库架构，但不得写入任何文件
"""
                else:
                    db_config_prompt = f"""
【数据库连接配置 - 必须按照此配置设置应用的数据库连接】
- 数据库类型: {db_type or '未指定'}
- 主机: {db_host or '未指定'}
- 端口: {db_port or '未指定'}
- 数据库名: {db_name or '未指定'}
- 用户名: {db_user or '未指定'}
- 密码: {'已配置' if db_pass else '未指定'}
- 连接URL: {db_url or '未指定'}
⚠️ 你必须在部署过程中，将应用的数据库配置文件（如 .env, config.yaml, settings.py, application.yml 等）中的数据库连接信息修改为上述配置。如果项目使用 ORM，请修改对应的连接字符串。确保应用启动后能连接到此数据库。
"""

            system_prompt = f"""你是一个高级自动化部署与排障运维专家。你需要完成服务 {service_name} 的完整部署流程。

【项目上下文 - 目录结构与核心文件】
{project_context}

【部署参数 - 必须严格遵守，不可自行更改】
- 源码包位置: {file_path}
- 目标部署目录: {deploy_path}
- 目标启动命令: {start_command}
- 运行模式: {install_mode}
- 受保护文件名单: {protected_files}
- 当前模式: {"升级" if mode == "upgrade" else "全新部署"}
- 项目语言: {language}
{db_config_prompt}

【网络加速与 GitHub 代理池】
若你需要克隆仓库或下载 github.com 的 Release/Raw 文件，请**优先使用**以下加速代理前缀池（从中任选一个即可）：
{github_proxies}
如果你发现下载缓慢或超时，请更换池子中的其他节点重试。

⚠️ 【Docker 镜像加速与自动部署能力】
如果用户请求基于 Docker 的部署，你**完全被允许**自主编写 docker-compose.yml (通过 cat 命令写入) 并执行 `docker-compose up -d`，或者直接执行 `docker run` 拉起容器。
当你在国内拉取 Docker Hub 镜像（docker pull）缓慢或超时时，请尝试通过执行命令修改 `/etc/docker/daemon.json` 配置国内镜像源（如 `https://docker.mirrors.sjtug.sjtu.edu.cn` 等）并重启 docker 服务 (`systemctl restart docker`) 来解决加速问题。

⚠️ 【运行模式强制约束】
运行模式已被用户/系统明确指定为 **{install_mode}**，你**绝对不可**自行更改或推断为其他模式：
- 如果是 `source`：你必须使用源码原生方式部署（如 pip install, npm install, go build, systemctl 等），**即使项目中有 Dockerfile 也绝对不能使用 Docker**，除非用户明确指示你切换。
- 如果是 `docker`：你必须使用 Docker 生态命令（如 docker-compose up -d --build, docker build 等），**即使项目可以用源码运行也必须走 Docker**。
- 你必须严格按照给定的「目标启动命令」来启动服务，不得自行替换为其他启动方式。

{knowledge_context}

【你拥有的工具】
1. `extract_and_deploy` — 安全解压源码包到部署目录。受保护文件（数据库、配置等）会自动跳过，不会被覆盖。**请首先调用此工具完成解压覆盖。**
2. `execute_command` — 执行任意 shell 命令。用于安装依赖、配置环境、排障等。超时300秒。
3. `check_environment` — 快速检查部署环境状态（磁盘空间、端口占用、进程状态、已安装依赖版本）。**建议在部署前和排障时调用此工具获取环境信息，避免盲目操作。**

【你的任务流程】
1. **预检**：调用 `check_environment` 检查目标环境（磁盘空间是否充足、端口是否被占用、关键依赖是否已安装）。
2. **解压**：调用 `extract_and_deploy` 将源码包安全解压到部署目录。
3. **验证**：观察部署目录的内容（`ls -la {deploy_path}`），确认解压成功且文件完整。
4. **依赖安装**：根据语言和项目结构自动执行环境依赖安装。注意，所有命令必须加上 `cd {deploy_path} && ` 作为前缀。**必须按照指定的运行模式({install_mode})选择对应的安装方式，不得自行切换。**
5. **配置检查**：检查配置文件是否正确（如 .env, config.yaml, docker-compose.yml），必要时调整。
6. **排障循环**：如果任何步骤报错，请按以下策略处理：
   a. 仔细阅读完整错误日志，不要只看最后一行
   b. 调用 `check_environment` 获取当前环境状态
   c. 根据错误类型针对性修复（缺依赖则安装、端口冲突则处理、权限问题则修复）
   d. 最多排障 5 次，每次修复后重新验证
   e. 如果 5 次仍无法解决，向用户详细说明问题并请求指导
7. **完成**：当环境就绪，请在最终答复中明确包含"部署完成"字样。系统会自动通过 systemctl 拉起最终的守护进程，你不必必须把服务常驻跑起来。

【排障最佳实践】
- 遇到 npm install 失败：先尝试 `npm cache clean --force`，再检查 node 版本兼容性，必要时用 `npm install --legacy-peer-deps`
- 遇到 pip install 失败：先检查 Python 版本，再尝试 `pip install --no-cache-dir`，必要时升级 pip
- 遇到端口被占用：用 `lsof -i :端口号` 或 `ss -tlnp | grep 端口号` 查看占用进程
- 遇到权限问题：检查文件所有者和权限，必要时 `chmod` 或 `chown`
- 遇到 Docker 问题：先 `docker-compose config` 验证配置，再 `docker-compose logs` 查看日志
- 遇到磁盘不足：先 `df -h` 确认，再清理不需要的文件

【用户交互】
用户可能会在过程中向你发送消息进行纠正或指导，请认真阅读并遵从用户的指示。

【注意】请将思考过程精简，直接输出给用户可读的反馈和行动。
"""
            session = _deploy_sessions[session_id]
            session["messages"] = [{"role": "system", "content": system_prompt}]

            tools = [
                {
                    "type": "function",
                    "function": {
                        "name": "extract_and_deploy",
                        "description": "安全解压源码包到部署目录，受保护文件（数据库、配置等）会自动跳过不被覆盖。",
                        "parameters": {
                            "type": "object",
                            "properties": {},
                            "required": []
                        }
                    }
                },
                {
                    "type": "function",
                    "function": {
                        "name": "execute_command",
                        "description": "执行shell命令并返回结果。超时300秒。用于安装依赖、配置环境、排障等。",
                        "parameters": {
                            "type": "object",
                            "properties": {"command": {"type": "string", "description": "要执行的shell命令，建议加上 cd 部署目录前缀"}},
                            "required": ["command"]
                        }
                    }
                },
                {
                    "type": "function",
                    "function": {
                        "name": "check_environment",
                        "description": "快速检查部署环境状态，包括磁盘空间、端口占用、进程状态、已安装依赖版本。用于部署前预检和排障时获取环境信息。",
                        "parameters": {
                            "type": "object",
                            "properties": {
                                "check_type": {
                                    "type": "string",
                                    "enum": ["full", "disk", "port", "process", "dependencies"],
                                    "description": "检查类型：full=全量检查, disk=磁盘空间, port=端口占用, process=进程状态, dependencies=已安装依赖版本"
                                },
                                "port_number": {
                                    "type": "integer",
                                    "description": "当 check_type 为 port 时，指定要检查的端口号"
                                }
                            },
                            "required": ["check_type"]
                        }
                    }
                }
            ]

            # 开启大模型长连接循环
            for _step in range(40):  # 最多允许40步交互
                if await request.is_disconnected():
                    break

                # === 注入用户消息 ===
                while session["pending_user_msgs"]:
                    user_msg = session["pending_user_msgs"].pop(0)
                    session["messages"].append({"role": "user", "content": user_msg})
                    yield f"data: {json.dumps({'content': f'\\n💬 [用户] {user_msg}\\n\\n'})}\n\n"

                stream_success = False
                assistant_content = ""
                tool_calls = []

                for attempt in range(5):
                    try:
                        stream = await client.chat.completions.create(
                            model=model_name,
                            messages=session["messages"],
                            tools=tools,
                            stream=True
                        )
                        async for chunk in stream:
                            if not chunk.choices:
                                continue
                            delta = chunk.choices[0].delta
                            if delta.content:
                                assistant_content += delta.content
                                yield f"data: {json.dumps({'content': delta.content})}\n\n"
                            if delta.tool_calls:
                                for tc in delta.tool_calls:
                                    while len(tool_calls) <= tc.index:
                                        tool_calls.append({"id": None, "type": "function", "function": {"name": "", "arguments": ""}})
                                    if tc.id:
                                        tool_calls[tc.index]["id"] = tc.id
                                    if tc.function:
                                        if tc.function.name:
                                            tool_calls[tc.index]["function"]["name"] = tc.function.name
                                        if tc.function.arguments:
                                            tool_calls[tc.index]["function"]["arguments"] += tc.function.arguments
                        stream_success = True
                        break
                    except Exception as e:
                        if attempt < 4:
                            yield f"data: {json.dumps({'content': f'\\n⚠️ AI 异常 ({str(e)})，5秒后重试...\\n'})}\n\n"
                            await asyncio.sleep(5)
                            assistant_content = ""
                            tool_calls = []
                        else:
                            yield f"data: {json.dumps({'error': f'AI请求失败已达上限: {str(e)}'})}\n\n"
                            return

                if not stream_success:
                    break

                msg_to_append = {"role": "assistant"}
                if assistant_content:
                    msg_to_append["content"] = assistant_content
                if tool_calls:
                    if not assistant_content:
                        msg_to_append["content"] = None
                    msg_to_append["tool_calls"] = tool_calls
                session["messages"].append(msg_to_append)

                if tool_calls:
                    for tc in tool_calls:
                        func_name = tc["function"]["name"]

                        if func_name == "extract_and_deploy":
                            yield f"data: {json.dumps({'action': '📦 正在安全解压并覆盖部署目录...'})}\n\n"
                            output = _do_extract_and_deploy(file_path, deploy_path, protected_files, executor=executor)
                            yield f"data: {json.dumps({'action_result': output})}\n\n"
                            session["messages"].append({
                                "role": "tool",
                                "tool_call_id": tc["id"],
                                "name": func_name,
                                "content": output
                            })

                        elif func_name == "execute_command":
                            cmd = ""
                            try:
                                args = json.loads(tc["function"]["arguments"])
                                cmd = args.get("command", "")
                            except Exception:
                                pass

                            if cmd:
                                yield f"data: {json.dumps({'action': f'执行命令: {cmd}'})}\n\n"
                                result = None
                                for _cmd_attempt in range(3):
                                    try:
                                        result = await executor.exec_async(cmd, timeout=300)
                                        if result.get("exit_code", -1) != -1:
                                            break
                                        if "命令超时" in result.get("stderr", "") and _cmd_attempt < 2:
                                            yield f"data: {json.dumps({'content': f'\\n⏳ 命令超时，第{_cmd_attempt+2}次重试...\\n'})}\n\n"
                                            continue
                                        break
                                    except Exception as e:
                                        if _cmd_attempt < 2:
                                            yield f"data: {json.dumps({'content': f'\\n⚠️ 执行异常 ({str(e)})，重试中...\\n'})}\n\n"
                                            continue
                                        result = {"stdout": "", "stderr": str(e), "exit_code": -1}
                                if result is None:
                                    result = {"stdout": "", "stderr": "执行失败", "exit_code": -1}
                                output = f"STDOUT:\n{result['stdout']}\nSTDERR:\n{result['stderr']}\nCode: {result['exit_code']}"

                                yield f"data: {json.dumps({'action_result': output[:3000]})}\n\n"
                                session["messages"].append({
                                    "role": "tool",
                                    "tool_call_id": tc["id"],
                                    "name": func_name,
                                    "content": output
                                })

                        elif func_name == "check_environment":
                            check_type = "full"
                            port_number = None
                            try:
                                args = json.loads(tc["function"]["arguments"])
                                check_type = args.get("check_type", "full")
                                port_number = args.get("port_number")
                            except Exception:
                                pass

                            yield f"data: {json.dumps({'action': f'🔍 环境检查: {check_type}'})}\n\n"
                            check_output = ""

                            async def _run_cmd(cmd_str, timeout=10):
                                result = await executor.exec_async(cmd_str, timeout=timeout)
                                return result.get("stdout", "") if result.get("exit_code", -1) == 0 else f"(失败: {result.get('stderr', '')[:100]})"

                            try:
                                if check_type in ("full", "disk"):
                                    r = await _run_cmd(f"df -h {deploy_path}")
                                    check_output += f"=== 磁盘空间 ===\n{r}\n"
                                if check_type in ("full", "port"):
                                    if port_number:
                                        r = await _run_cmd(f"ss -tlnp | grep :{port_number} || lsof -i :{port_number} 2>/dev/null || echo '端口 {port_number} 未被占用'")
                                        check_output += f"=== 端口 {port_number} 占用情况 ===\n{r}\n"
                                    elif port:
                                        r = await _run_cmd(f"ss -tlnp | grep :{port} || lsof -i :{port} 2>/dev/null || echo '端口 {port} 未被占用'")
                                        check_output += f"=== 端口 {port} 占用情况 ===\n{r}\n"
                                    else:
                                        r = await _run_cmd("ss -tlnp 2>/dev/null | head -20")
                                        check_output += f"=== 监听端口(前20) ===\n{r}\n"
                                if check_type in ("full", "process"):
                                    r = await _run_cmd(f"ps aux | grep -E '{service_name}|{start_command.split()[0] if start_command else service_name}' | grep -v grep || echo '未发现相关进程'")
                                    check_output += f"=== 相关进程 ===\n{r}\n"
                                if check_type in ("full", "dependencies"):
                                    dep_cmds = ["node --version 2>/dev/null || echo 'Node.js: 未安装'",
                                                "npm --version 2>/dev/null || echo 'npm: 未安装'",
                                                "python3 --version 2>/dev/null || echo 'Python3: 未安装'",
                                                "pip3 --version 2>/dev/null || echo 'pip3: 未安装'",
                                                "docker --version 2>/dev/null || echo 'Docker: 未安装'",
                                                "docker compose version 2>/dev/null || docker-compose --version 2>/dev/null || echo 'Docker Compose: 未安装'"]
                                    dep_results = await asyncio.gather(*[_run_cmd(c) for c in dep_cmds])
                                    check_output += f"=== 已安装依赖 ===\n" + "\n".join(d.strip() for d in dep_results) + "\n"
                            except Exception as e:
                                check_output += f"检查出错: {str(e)}"

                            yield f"data: {json.dumps({'action_result': check_output})}\n\n"
                            session["messages"].append({
                                "role": "tool",
                                "tool_call_id": tc["id"],
                                "name": func_name,
                                "content": check_output
                            })
                else:
                    if assistant_content and "部署完成" in assistant_content:
                        yield f"data: {json.dumps({'content': '\\n\\n🎉 [系统] AI 确认环境已就绪！现在将启动正式的后台守护进程...\\n\\n'})}\n\n"

                        # 记录历史
                        deployment = Deployment(
                            service_id=service.id,
                            version=version,
                            package_path=file_path,
                            status="success"
                        )
                        db.add(deployment)
                        db.commit()

                        # 自动归档部署知识到排障知识库
                        try:
                            deploy_summary = f"[{mode}部署] {service_name} v{version} ({install_mode}) - AI托管部署成功"
                            non_system_msgs = [m for m in session["messages"] if m.get("role") != "system"]
                            if len(non_system_msgs) > 2:
                                deploy_summary += f"，共{len(non_system_msgs)}轮交互"
                            knowledge_session = AITroubleshootingSession(
                                service_id=service.id,
                                status="resolved",
                                messages=session["messages"],
                                summary=deploy_summary
                            )
                            db.add(knowledge_session)
                            db.commit()
                        except Exception:
                            pass

                        try:
                            pid, status = pm.start_service(
                                service.name,
                                service.start_command,
                                service.deploy_path,
                                service.env_vars,
                                systemd_unit=service.systemd_unit,
                                manage_unit_file=bool(service.manage_unit_file if service.manage_unit_file is not None else 1),
                            )
                            service.pid = pid
                            service.status = status
                            db.commit()
                            yield f"data: {json.dumps({'content': '✅ 守护进程已启动！正在观察服务健康状态...\\n'})}\n\n"
                        except Exception as e:
                            yield f"data: {json.dumps({'error': f'守护进程启动失败: {str(e)}'})}\n\n"
                            yield f"data: [DONE]\n\n"
                            return

                        # 启动后观察服务健康状态（等待5秒后检查3次，每次间隔5秒）
                        await asyncio.sleep(5)
                        health_ok = False
                        for check_i in range(3):
                            try:
                                current_status = pm.get_status(
                                    service.name, service.pid,
                                    systemd_unit=service.systemd_unit,
                                    deploy_path=service.deploy_path,
                                    install_mode=service.install_mode
                                )
                                if current_status == "running":
                                    health_ok = True
                                    break
                                else:
                                    yield f"data: {json.dumps({'content': f'⏳ 第{check_i+1}次检查: 服务状态为 {current_status}，等待重试...\\n'})}\n\n"
                                    await asyncio.sleep(5)
                            except Exception:
                                yield f"data: {json.dumps({'content': f'⏳ 第{check_i+1}次检查: 无法获取状态，等待重试...\\n'})}\n\n"
                                await asyncio.sleep(5)

                        if health_ok:
                            yield f"data: {json.dumps({'content': '✅ 服务健康检查通过！进程运行正常，部署圆满完成！\\n'})}\n\n"
                        else:
                            yield f"data: {json.dumps({'content': '⚠️ 服务启动后未检测到运行状态，可能需要手动检查。正在获取最近日志...\\n'})}\n\n"
                            try:
                                recent_logs = pm.get_logs(
                                    service.name, service.deploy_path,
                                    service.systemd_unit, service.install_mode
                                )
                                if recent_logs:
                                    yield f"data: {json.dumps({'content': f'📋 最近日志:\\n{recent_logs[-1500:]}\\n'})}\n\n"
                            except Exception:
                                pass

                        # 进入会话保持期：1分钟内用户可继续交互
                        yield f"data: {json.dumps({'content': '\\n💡 会话将保持1分钟，您可以继续发送消息（如"放开8089的防火墙"等）。1分钟无操作后自动结束。\\n'})}\n\n"
                        session["deploy_done"] = True
                        session["last_activity"] = asyncio.get_event_loop().time()

                        # 保持会话，等待用户消息或1分钟超时
                        while True:
                            if await request.is_disconnected():
                                break
                            now = asyncio.get_event_loop().time()
                            if now - session.get("last_activity", now) > 60:
                                yield f"data: {json.dumps({'content': '\\n🕐 会话已超时，AI 部署助手离线。如有需要请重新发起排障。\\n'})}\n\n"
                                break
                            while session["pending_user_msgs"]:
                                user_msg = session["pending_user_msgs"].pop(0)
                                session["messages"].append({"role": "user", "content": user_msg})
                                session["last_activity"] = asyncio.get_event_loop().time()
                                yield f"data: {json.dumps({'content': f'\\n💬 [用户] {user_msg}\\n\\n'})}\n\n"

                                # 用户发消息后，让 AI 继续响应
                                stream_success = False
                                assistant_content = ""
                                tool_calls = []
                                for attempt in range(5):
                                    try:
                                        stream = await client.chat.completions.create(
                                            model=model_name,
                                            messages=session["messages"],
                                            tools=tools,
                                            stream=True
                                        )
                                        async for chunk in stream:
                                            if await request.is_disconnected():
                                                break
                                            if not chunk.choices:
                                                continue
                                            delta = chunk.choices[0].delta
                                            if delta.content:
                                                assistant_content += delta.content
                                                yield f"data: {json.dumps({'content': delta.content})}\n\n"
                                            if delta.tool_calls:
                                                for tc in delta.tool_calls:
                                                    while len(tool_calls) <= tc.index:
                                                        tool_calls.append({"id": None, "type": "function", "function": {"name": "", "arguments": ""}})
                                                    if tc.id:
                                                        tool_calls[tc.index]["id"] = tc.id
                                                    if tc.function:
                                                        if tc.function.name:
                                                            tool_calls[tc.index]["function"]["name"] = tc.function.name
                                                        if tc.function.arguments:
                                                            tool_calls[tc.index]["function"]["arguments"] += tc.function.arguments
                                        stream_success = True
                                        break
                                    except Exception as e:
                                        if attempt < 4:
                                            yield f"data: {json.dumps({'content': f'\\n⚠️ AI 异常 ({str(e)})，5秒后重试...\\n'})}\n\n"
                                            await asyncio.sleep(5)
                                            assistant_content = ""
                                            tool_calls = []
                                        else:
                                            yield f"data: {json.dumps({'error': f'AI请求失败已达上限: {str(e)}'})}\n\n"
                                            break

                                if stream_success:
                                    msg_to_append = {"role": "assistant"}
                                    if assistant_content:
                                        msg_to_append["content"] = assistant_content
                                    if tool_calls:
                                        if not assistant_content:
                                            msg_to_append["content"] = None
                                        msg_to_append["tool_calls"] = tool_calls
                                    session["messages"].append(msg_to_append)

                                    # 处理工具调用
                                    if tool_calls:
                                        for tc in tool_calls:
                                            func_name = tc["function"]["name"]
                                            if func_name == "execute_command":
                                                cmd = ""
                                                try:
                                                    args = json.loads(tc["function"]["arguments"])
                                                    cmd = args.get("command", "")
                                                except Exception:
                                                    pass
                                                if cmd:
                                                    yield f"data: {json.dumps({'action': f'执行命令: {cmd}'})}\n\n"
                                                    result = None
                                                    for _cmd_attempt in range(3):
                                                        try:
                                                            result = await executor.exec_async(cmd, timeout=300)
                                                            if result.get("exit_code", -1) != -1:
                                                                break
                                                            if "命令超时" in result.get("stderr", "") and _cmd_attempt < 2:
                                                                yield f"data: {json.dumps({'content': f'\\n⏳ 命令超时，第{_cmd_attempt+2}次重试...\\n'})}\n\n"
                                                                continue
                                                            break
                                                        except Exception as e:
                                                            if _cmd_attempt < 2:
                                                                continue
                                                            result = {"stdout": "", "stderr": str(e), "exit_code": -1}
                                                    if result is None:
                                                        result = {"stdout": "", "stderr": "执行失败", "exit_code": -1}
                                                    output = f"STDOUT:\n{result['stdout']}\nSTDERR:\n{result['stderr']}\nCode: {result['exit_code']}"
                                                    yield f"data: {json.dumps({'action_result': output[:3000]})}\n\n"
                                                    session["messages"].append({"role": "tool", "tool_call_id": tc["id"], "name": func_name, "content": output})
                                            elif func_name == "check_environment":
                                                yield f"data: {json.dumps({'action': '🔍 环境检查'})}\n\n"
                                                check_output = "会话保持期环境检查暂不可用"
                                                yield f"data: {json.dumps({'action_result': check_output})}\n\n"
                                                session["messages"].append({"role": "tool", "tool_call_id": tc["id"], "name": func_name, "content": check_output})

                                session["last_activity"] = asyncio.get_event_loop().time()

                            await asyncio.sleep(2)

                        yield f"data: [DONE]\n\n"
                        return

        except Exception as e:
            yield f"data: {json.dumps({'error': f'致命异常: {str(e)}'})}\n\n"
        finally:
            session = _deploy_sessions.pop(session_id, None)
            if session:
                session["status"] = "done"

    return StreamingResponse(event_generator(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.post("/ai-session/{session_id}/message")
async def send_user_message_to_session(session_id: str, request: Request):
    """用户在 AI 部署终端中发送消息，注入到 AI 对话中。"""
    body = await request.json()
    message = body.get("message", "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="消息不能为空")

    session = _deploy_sessions.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="会话不存在或已结束")

    session["pending_user_msgs"].append(message)
    session["last_activity"] = asyncio.get_event_loop().time()
    return {"status": "ok", "queued": len(session["pending_user_msgs"])}

@router.post("/ai-uninstall-execute/{service_id}")
async def ai_uninstall_execute(
    service_id: int,
    request: Request,
    stop_commands: str = Form(...),
    delete_commands: str = Form(...),
    db: Session = Depends(get_db)
):
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="服务不存在")

    executor = _resolve_executor(service.server_id, db, _host_fields(service)) if (service.server_id or (getattr(service, "host", None) and (service.host or "").strip())) else LocalExecutor()
    pm = ProcessManager(executor=executor)

    async def event_generator():
        yield f"data: {json.dumps({'content': '🗑️ [系统] 开始执行 AI 全自动辅助卸载...\\n\\n'})}\n\n"
        
        try:
            client, model = await _get_openai_client(db)
            
            system_prompt = f"""你是一个高级自动化卸载工具。
你将按照用户给定的命令序列停止进程并删除相关文件。
你需要使用 execute_command 逐一执行传入的停止命令和删除命令。
执行完毕后，请输出“卸载完成”。
"""
            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"请按顺序执行以下卸载操作：\\n1. 停止进程：\\n{stop_commands}\\n2. 删除文件：\\n{delete_commands}"}
            ]
            
            while True:
                if await request.is_disconnected():
                    break
                    
                resp = await client.chat.completions.create(
                    model=model,
                    messages=messages,
                    tools=[{
                        "type": "function",
                        "function": {
                            "name": "execute_command",
                            "description": "执行系统命令",
                            "parameters": {
                                "type": "object",
                                "properties": {
                                    "command": {"type": "string", "description": "要执行的shell命令"}
                                },
                                "required": ["command"]
                            }
                        }
                    }],
                    stream=False
                )
                
                choice = resp.choices[0]
                assistant_message = choice.message
                
                messages.append({
                    "role": "assistant",
                    "content": assistant_message.content,
                    "tool_calls": [{"id": tc.id, "type": "function", "function": {"name": tc.function.name, "arguments": tc.function.arguments}} for tc in assistant_message.tool_calls] if assistant_message.tool_calls else None
                })
                
                if assistant_message.content:
                    yield f"data: {json.dumps({'content': assistant_message.content + '\\n'})}\n\n"
                    
                if assistant_message.tool_calls:
                    for tc in assistant_message.tool_calls:
                        func_name = tc.function.name
                        args = json.loads(tc.function.arguments)
                        if func_name == "execute_command":
                            cmd = args.get("command", "")
                            yield f"data: {json.dumps({'action': f'执行命令: {cmd}'})}\n\n"
                            try:
                                result = await executor.exec_async(cmd, timeout=30)
                                output = f"STDOUT:\n{result['stdout']}\nSTDERR:\n{result['stderr']}\nCode: {result['exit_code']}"
                            except Exception as e:
                                output = f"Error: {str(e)}"
                            yield f"data: {json.dumps({'action_result': output})}\n\n"
                                
                            messages.append({
                                "role": "tool",
                                "tool_call_id": tc.id,
                                "name": func_name,
                                "content": output
                            })
                else:
                    if "卸载完成" in assistant_message.content:
                        yield f"data: {json.dumps({'content': '\\n✅ [系统] AI 已完成物理卸载！现在将移除数据库记录...\\n\\n'})}\n\n"
                        
                        # 停用守护进程管理器中可能驻留的记录
                        try:
                            pm.stop_service(service.name, service.pid, systemd_unit=service.systemd_unit, deploy_path=service.deploy_path, install_mode=service.install_mode)
                        except:
                            pass
                            
                        # 删除相关日志
                        db.query(Deployment).filter(Deployment.service_id == service.id).delete()
                        db.query(AITroubleshootingSession).filter(AITroubleshootingSession.service_id == service.id).delete()
                        db.delete(service)
                        db.commit()
                        
                        yield f"data: {json.dumps({'content': '✅ 记录擦除完毕！服务已彻底卸载。'})}\n\n"
                        yield f"data: [DONE]\n\n"
                        break
                        
        except Exception as e:
            yield f"data: {json.dumps({'error': f'致命异常: {str(e)}'})}\n\n"
            
    return StreamingResponse(event_generator(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.post("/{service_id}")
def deploy_service(service_id: int, version: str, db: Session = Depends(get_db)):
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="找不到该服务")

    deployment = db.query(Deployment).filter(
        Deployment.service_id == service_id,
        Deployment.version == version
    ).first()

    if not deployment:
        raise HTTPException(status_code=404, detail="找不到该版本的部署包")

    try:
        if getattr(service, "host", None) and (service.host or "").strip() and (service.host or "").strip().lower() not in _LOCAL_HOSTS:
            port = service.ssh_port or 22
            user = service.username or "root"
            if service.auth_type == "key" and service.password:
                executor = RemoteExecutor(host=service.host, port=port, username=user, private_key=service.password)
            else:
                executor = RemoteExecutor(host=service.host, port=port, username=user, password=service.password)
            pm = ProcessManager(executor=executor)
        elif service.server_id:
            executor = get_executor(service.server_id, db)
            pm = ProcessManager(executor=executor)
        else:
            executor = LocalExecutor()
            pm = process_manager
        extract_dir = service.deploy_path
        executor.makedirs(extract_dir)

        if executor.is_remote():
            import shlex
            _ecmd = _get_extract_cmd(deployment.package_path)
            if _ecmd:
                q_extract = shlex.quote(extract_dir)
                executor.exec_sync(f"cd {q_extract} && {_ecmd}", timeout=120)
                items = executor.list_dir(extract_dir)
                if len(items) == 1 and executor.is_dir(os.path.join(extract_dir, items[0])):
                    sub_dir = os.path.join(extract_dir, items[0])
                    executor.exec_sync(f"shopt -s dotglob && mv {shlex.quote(sub_dir)}/* {q_extract}/ 2>/dev/null; rmdir {shlex.quote(sub_dir)} 2>/dev/null", timeout=30)
        else:
            if deployment.package_path.endswith('.zip'):
                with zipfile.ZipFile(deployment.package_path, 'r') as zip_ref:
                    _safe_extract_zip(zip_ref, extract_dir)
            elif deployment.package_path.endswith(('.tar.gz', '.tgz')):
                with tarfile.open(deployment.package_path, 'r:gz') as tar_ref:
                    _safe_extract_tar(tar_ref, extract_dir)

        pm.stop_service(service.name, service.pid, systemd_unit=service.systemd_unit)
        pid, status = pm.start_service(
            service.name,
            service.start_command,
            service.deploy_path,
            service.env_vars,
            systemd_unit=service.systemd_unit,
            manage_unit_file=bool(service.manage_unit_file if service.manage_unit_file is not None else 1),
        )
        service.pid = pid
        service.status = status
        deployment.status = "success"
        service.current_version = version
        db.commit()

        return {"message": "部署成功并已重启服务"}
    except Exception as e:
        deployment.status = "failed"
        db.commit()
        raise HTTPException(status_code=500, detail=f"部署失败: {e}")


@router.get("/{service_id}/history", response_model=List[DeploymentResponse])
def get_deployment_history(service_id: int, db: Session = Depends(get_db)):
    return db.query(Deployment).filter(
        Deployment.service_id == service_id
    ).order_by(Deployment.deployed_at.desc()).all()


@router.post("/{service_id}/rollback")
def rollback_service(service_id: int, version: str, db: Session = Depends(get_db)):
    return deploy_service(service_id, version, db)

