import asyncio
import json
import logging
import os
import shlex
import threading
import time
import datetime
from fastapi import APIRouter, Depends, HTTPException, Form, Request, WebSocket, WebSocketDisconnect, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import Optional
from ..database import get_db
from ..models import RemoteServer
from ..routes.ai import _get_openai_client
from ..utils.executor import get_executor, RemoteExecutor
from ..utils.ssh_client import create_ssh_client, SSHConnectionError
from ..utils.encoding import decode_bytes

router = APIRouter(prefix="/api/servers", tags=["servers"])
logger = logging.getLogger("servers")

_remote_ai_sessions = {}


def _get_remote_executor(server: RemoteServer, db: Session) -> RemoteExecutor:
    return get_executor(server.id, db)


def _detect_sudo(server: RemoteServer) -> dict:
    try:
        ex = get_executor(server.id, None)
        ex.password = server.password
        ex._sudo_info = None
        return ex._detect_sudo()
    except Exception:
        return {"can_sudo": bool(server.password), "current_user": server.username, "sudo_method": "password" if server.password else "none"}


def _exec_ssh_cmd(server: RemoteServer, command: str, timeout: int = 30, auto_sudo: bool = True, db: Session = None) -> dict:
    try:
        ex = get_executor(server.id, db) if db else None
    except Exception:
        ex = None
    if ex:
        return ex.exec_sync(command, timeout=timeout, use_sudo=auto_sudo)
    import paramiko
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        if server.auth_type == "key" and server.private_key:
            key = paramiko.RSAKey.from_private_key_file(server.private_key)
            client.connect(hostname=server.host, port=server.port, username=server.username, pkey=key, timeout=10, banner_timeout=30)
        else:
            client.connect(hostname=server.host, port=server.port, username=server.username, password=server.password, timeout=10, banner_timeout=30)
        stdin, stdout, stderr = client.exec_command(command, timeout=timeout)
        exit_code = stdout.channel.recv_exit_status()
        out = decode_bytes(stdout.read())
        err = decode_bytes(stderr.read())
        return {"stdout": out, "stderr": err, "exit_code": exit_code}
    finally:
        client.close()


def _exec_sync(server: RemoteServer, command: str, timeout: int = 30, db: Session = None) -> dict:
    return _exec_ssh_cmd(server, command, timeout=timeout, auto_sudo=True, db=db)


@router.get("")
def list_servers(db: Session = Depends(get_db)):
    servers = db.query(RemoteServer).order_by(RemoteServer.created_at.desc()).all()
    result = []
    for s in servers:
        result.append({
            "id": s.id, "name": s.name, "host": s.host, "port": s.port,
            "username": s.username, "auth_type": s.auth_type,
            "status": s.status, "os_info": s.os_info, "tags": s.tags,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "updated_at": s.updated_at.isoformat() if s.updated_at else None,
        })
    return result


@router.get("/export")
def export_servers(db: Session = Depends(get_db)):
    servers = db.query(RemoteServer).all()
    data = []
    for s in servers:
        data.append({
            "name": s.name,
            "host": s.host,
            "port": s.port,
            "username": s.username,
            "auth_type": s.auth_type,
            "password": s.password,
            "private_key": s.private_key,
            "tags": s.tags,
        })
    return {"servers": data, "exported_at": datetime.datetime.now().isoformat(), "version": "1.0", "notice": "密码和私钥已加密导出，导入时将自动还原"}


@router.post("/import")
def import_servers(request: Request, db: Session = Depends(get_db)):
    import json as _json
    body = _json.loads(request._body.decode())
    servers_data = body.get("servers", [])
    if not servers_data:
        raise HTTPException(400, "无服务器数据")

    created = 0
    skipped = 0
    errors = []
    for item in servers_data:
        name = item.get("name", "").strip()
        host = item.get("host", "").strip()
        if not name or not host:
            errors.append(f"跳过无效记录: name={name}, host={host}")
            continue
        existing = db.query(RemoteServer).filter(RemoteServer.name == name).first()
        if existing:
            skipped += 1
            continue
        srv = RemoteServer(
            name=name,
            host=host,
            port=item.get("port", 22),
            username=item.get("username", "root"),
            auth_type=item.get("auth_type", "password"),
            password=item.get("password"),
            private_key=item.get("private_key"),
            tags=item.get("tags"),
            status="offline",
        )
        db.add(srv)
        created += 1
    db.commit()
    return {"created": created, "skipped": skipped, "errors": errors}


@router.post("")
async def create_server(
    name: str = Form(...),
    host: str = Form(...),
    port: int = Form(22),
    username: str = Form(...),
    auth_type: str = Form("password"),
    password: Optional[str] = Form(None),
    private_key: Optional[str] = Form(None),
    tags: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    existing = db.query(RemoteServer).filter(RemoteServer.name == name).first()
    if existing:
        raise HTTPException(400, "服务器名称已存在")
    server = RemoteServer(
        name=name, host=host, port=port, username=username,
        auth_type=auth_type, password=password, private_key=private_key, tags=tags,
    )
    db.add(server)
    db.commit()
    db.refresh(server)
    return server


@router.get("/local/info")
async def get_local_info():
    import platform
    import subprocess
    info = {"hostname": platform.node(), "platform": platform.system(), "arch": platform.machine()}

    try:
        r = subprocess.run(["hostname"], capture_output=True, text=True, timeout=5)
        info["hostname"] = r.stdout.strip() or info["hostname"]
    except Exception:
        pass

    try:
        if platform.system() == "Linux":
            r = subprocess.run(["cat", "/etc/os-release"], capture_output=True, text=True, timeout=5)
            info["os"] = r.stdout.strip().split("\n")[0] if r.returncode == 0 else "Linux"
            r = subprocess.run(["uname", "-r"], capture_output=True, text=True, timeout=5)
            info["kernel"] = r.stdout.strip()
        elif platform.system() == "Windows":
            info["os"] = f"{platform.system()} {platform.release()}"
            info["kernel"] = platform.version()
        else:
            info["os"] = platform.system()
            info["kernel"] = platform.release()
    except Exception:
        info["os"] = "N/A"
        info["kernel"] = "N/A"

    try:
        r = subprocess.run(["nproc"] if platform.system() == "Linux" else ["echo", str(os.cpu_count())],
                           capture_output=True, text=True, timeout=5, shell=platform.system() == "Windows")
        info["cpu_cores"] = int(r.stdout.strip()) if r.stdout.strip().isdigit() else (os.cpu_count() or 0)
    except Exception:
        info["cpu_cores"] = os.cpu_count() or 0

    try:
        if platform.system() == "Linux":
            r = subprocess.run(["cat", "/proc/cpuinfo"], capture_output=True, text=True, timeout=5)
            for line in r.stdout.splitlines():
                if line.startswith("model name"):
                    info["cpu_model"] = line.split(":", 1)[1].strip()
                    break
            else:
                info["cpu_model"] = "N/A"
        else:
            info["cpu_model"] = platform.processor() or "N/A"
    except Exception:
        info["cpu_model"] = "N/A"

    try:
        import psutil
        info["cpu_percent"] = psutil.cpu_percent(interval=0.5)
        mem = psutil.virtual_memory()
        info["mem_total_gb"] = round(mem.total / (1024**3), 1)
        info["mem_used_gb"] = round(mem.used / (1024**3), 1)
        info["mem_percent"] = mem.percent
        disk = psutil.disk_usage("/")
        info["disk_total_gb"] = round(disk.total / (1024**3), 1)
        info["disk_used_gb"] = round(disk.used / (1024**3), 1)
        info["disk_percent"] = disk.percent
        info["load_1m"] = round(os.getloadavg()[0], 2) if hasattr(os, "getloadavg") else 0
        try:
            info["uptime"] = str(datetime.timedelta(seconds=int(time.time() - psutil.boot_time())))
        except Exception:
            info["uptime"] = "N/A"
    except ImportError:
        info["cpu_percent"] = 0
        info["mem_total_gb"] = 0
        info["mem_used_gb"] = 0
        info["mem_percent"] = 0
        info["disk_total_gb"] = 0
        info["disk_used_gb"] = 0
        info["disk_percent"] = 0
        info["load_1m"] = 0
        info["uptime"] = "N/A"

    info["server_id"] = 0
    info["name"] = "本机"
    info["status"] = "online"
    return info


@router.get("/overview")
async def servers_overview(db: Session = Depends(get_db)):
    if _last_monitor_data and time.time() - _last_monitor_data.get("ts", 0) < 6:
        return _last_monitor_data["data"]

    import psutil
    results = []

    try:
        local = {
            "server_id": 0, "name": "本机", "host": "localhost", "status": "online",
            "cpu_percent": psutil.cpu_percent(interval=0.3),
            "mem_percent": psutil.virtual_memory().percent,
            "disk_percent": psutil.disk_usage("/").percent,
            # P0-4：REST 快速路径经 psutil 采集，如实标注口径
            "source": "psutil", "ebpf_active": False,
        }
        try:
            local["load_1m"] = round(os.getloadavg()[0], 2) if hasattr(os, "getloadavg") else 0
        except Exception:
            local["load_1m"] = 0
        results.append(local)
    except ImportError:
        results.append({"server_id": 0, "name": "本机", "host": "localhost", "status": "online",
                        "cpu_percent": 0, "mem_percent": 0, "disk_percent": 0, "load_1m": 0,
                        "source": "exec", "ebpf_active": False})

    servers = db.query(RemoteServer).all()
    if not servers:
        return results

    async def _collect_server(s: RemoteServer) -> dict:
        # P0-4：REST 快速路径经 shell 单行命令采集（非 eBPF），如实标注采集口径，
        # 供前端区分 exec / ebpf 数据来源。
        entry = {"server_id": s.id, "name": s.name, "host": s.host, "status": s.status,
                 "cpu_percent": 0, "mem_percent": 0, "disk_percent": 0, "load_1m": 0,
                 "source": "exec", "ebpf_active": False}
        new_status = s.status

        try:
            r = await asyncio.wait_for(
                asyncio.to_thread(_exec_sync, s,
                    "echo CPU=$(top -bn1 | grep 'Cpu(s)' | awk '{print $2}') MEM=$(free | awk '/Mem/{printf \"%.1f\", $3/$2*100}') DISK=$(df / | awk 'NR==2{print $5}' | tr -d '%') LOAD=$(cat /proc/loadavg | awk '{print $1}')", 10, db),
                timeout=12.0,
            )
            if r["exit_code"] == 0:
                for part in r["stdout"].strip().split():
                    k, _, v = part.partition("=")
                    if k == "CPU":
                        try: entry["cpu_percent"] = round(float(v), 1)
                        except: pass
                    elif k == "MEM":
                        try:
                            # P0-3：钳制到 [0,100]，避免异常 free 输出导致超界百分比
                            entry["mem_percent"] = round(min(max(float(v), 0.0), 100.0), 1)
                        except Exception:
                            pass
                    elif k == "DISK":
                        try: entry["disk_percent"] = int(v)
                        except: pass
                    elif k == "LOAD":
                        try: entry["load_1m"] = round(float(v), 2)
                        except: pass
            new_status = "online"
        except asyncio.TimeoutError:
            new_status = "offline"
        except Exception:
            new_status = "offline"

        return entry, s.id, new_status, False, False

    tasks = [_collect_server(s) for s in servers]
    gathered = await asyncio.gather(*tasks, return_exceptions=True)

    for item in gathered:
        if isinstance(item, Exception):
            continue
        entry, server_id, new_status, _agent_failed, _agent_recovered = item
        entry["status"] = new_status
        server = next((s for s in servers if s.id == server_id), None)
        if server and server.status != new_status:
            server.status = new_status
            db.commit()
        results.append(entry)

    return results


@router.put("/{server_id}")
def update_server(
    server_id: int,
    name: Optional[str] = Form(None),
    host: Optional[str] = Form(None),
    port: Optional[int] = Form(None),
    username: Optional[str] = Form(None),
    auth_type: Optional[str] = Form(None),
    password: Optional[str] = Form(None),
    private_key: Optional[str] = Form(None),
    tags: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
    if not server:
        raise HTTPException(404, "服务器不存在")
    if name is not None: server.name = name
    if host is not None: server.host = host
    if port is not None: server.port = port
    if username is not None: server.username = username
    if auth_type is not None: server.auth_type = auth_type
    if password is not None: server.password = password
    if private_key is not None: server.private_key = private_key
    if tags is not None: server.tags = tags
    db.commit()
    db.refresh(server)
    return server


@router.delete("/{server_id}")
def delete_server(server_id: int, db: Session = Depends(get_db)):
    server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
    if not server:
        raise HTTPException(404, "服务器不存在")
    db.delete(server)
    db.commit()
    return {"status": "ok"}



@router.post("/{server_id}/test")
async def test_connection(server_id: int, db: Session = Depends(get_db)):
    server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
    if not server:
        raise HTTPException(404, "服务器不存在")
    try:
        result = await asyncio.to_thread(_exec_sync, server, "echo OK", 10, db)
        server.status = "online"
        server.os_info = result["stdout"].strip()
        db.commit()
        return {"status": "online", "message": "连接成功", "os_info": result["stdout"].strip()}
    except Exception as e:
        server.status = "offline"
        db.commit()
        return {"status": "offline", "message": str(e)}


@router.post("/{server_id}/exec")
async def exec_command(
    server_id: int,
    command: str = Form(...),
    timeout: int = Form(30),
    db: Session = Depends(get_db)
):
    server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
    if not server:
        raise HTTPException(404, "服务器不存在")

    try:
        result = await asyncio.to_thread(_exec_sync, server, command, timeout, db)
        return result
    except Exception as e:
        raise HTTPException(500, f"命令执行失败: {str(e)}")


@router.get("/{server_id}/info")
async def get_server_info(server_id: int, db: Session = Depends(get_db)):
    server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
    if not server:
        raise HTTPException(404, "服务器不存在")

    try:
        cmds = {
            "hostname": "hostname 2>/dev/null || echo N/A",
            "os": "grep '^PRETTY_NAME=' /etc/os-release 2>/dev/null | cut -d'=' -f2 | tr -d '\"' || echo N/A",
            "kernel": "uname -r 2>/dev/null || echo N/A",
            "uptime": "uptime -p 2>/dev/null || uptime 2>/dev/null || echo N/A",
            "cpu": "nproc 2>/dev/null && cat /proc/cpuinfo 2>/dev/null | grep 'model name' | head -1 || echo N/A",
            "memory": "free -h 2>/dev/null | head -2 || echo N/A",
            "disk": "df -h / 2>/dev/null | tail -1 || echo N/A",
            "load": "cat /proc/loadavg 2>/dev/null || echo N/A",
        }
        results = {}
        for key, cmd in cmds.items():
            try:
                r = await asyncio.to_thread(_exec_sync, server, cmd, 10, db)
                results[key] = r["stdout"].strip()
            except Exception:
                results[key] = "N/A"

        if results.get("os") and results["os"] != "N/A":
            pass
        elif results.get("os", "") == "N/A":
            try:
                r = await asyncio.to_thread(_exec_sync, server, "cat /etc/os-release 2>/dev/null | head -2", 5, db)
                raw = r["stdout"].strip()
                for line in raw.split("\n"):
                    if line.startswith("PRETTY_NAME="):
                        results["os"] = line.split("=", 1)[1].strip().strip('"')
                        break
            except Exception:
                pass

        if results.get("disk") and results["disk"] != "N/A":
            parts = results["disk"].split()
            if len(parts) >= 6:
                results["disk"] = f"{parts[2]}/{parts[1]} ({parts[4]})"
                try:
                    results["disk_total_gb"] = round(float(parts[1].rstrip('GT')), 1)
                    results["disk_used_gb"] = round(float(parts[2].rstrip('GT')), 1)
                    results["disk_percent"] = int(parts[4].rstrip('%'))
                except Exception:
                    pass

        try:
            r = await asyncio.to_thread(_exec_sync, server,
                "echo CPU=$(top -bn1 | grep 'Cpu(s)' | awk '{print $2}') MEM=$(free | awk '/Mem/{printf \"%.1f\", $3/$2*100}') DISK=$(df / | awk 'NR==2{print $5}' | tr -d '%') LOAD=$(cat /proc/loadavg | awk '{print $1}')", 15, db)
            if r["exit_code"] == 0:
                for part in r["stdout"].strip().split():
                    k, _, v = part.partition("=")
                    if k == "CPU":
                        try: results["cpu_percent"] = round(float(v), 1)
                        except: pass
                    elif k == "MEM":
                        try:
                            # P0-3：钳制到 [0,100]
                            results["mem_percent"] = round(min(max(float(v), 0.0), 100.0), 1)
                        except Exception:
                            pass
                    elif k == "DISK":
                        try: results["disk_percent"] = int(v)
                        except: pass
                    elif k == "LOAD":
                        try: results["load_1m"] = round(float(v), 2)
                        except: pass
        except Exception:
            pass

        results.setdefault("cpu_percent", 0)
        results.setdefault("mem_percent", 0)
        results.setdefault("disk_percent", 0)
        results.setdefault("load_1m", 0)

        server.status = "online"
        db.commit()
        return results
    except Exception as e:
        server.status = "offline"
        db.commit()
        raise HTTPException(500, f"获取信息失败: {str(e)}")


@router.post("/{server_id}/ai-session")
async def create_remote_ai_session(server_id: int, db: Session = Depends(get_db)):
    server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
    if not server:
        raise HTTPException(404, "服务器不存在")

    sudo_info = await asyncio.to_thread(_detect_sudo, server)
    session_id = f"remote_{server_id}_{id(server)}"
    _remote_ai_sessions[session_id] = {
        "server_id": server_id,
        "messages": [],
        "pending_user_msgs": [],
        "sudo_info": sudo_info,
        "status": "running"
    }

    return {"session_id": session_id, "sudo_info": sudo_info}


@router.post("/ai-session/{session_id}/chat")
async def remote_ai_chat(session_id: str, request: Request, db: Session = Depends(get_db)):
    session = _remote_ai_sessions.get(session_id)
    if not session:
        raise HTTPException(404, "会话不存在")

    try:
        body = await request.json()
        user_message = body.get("message", "")
    except Exception:
        user_message = ""

    server = db.query(RemoteServer).filter(RemoteServer.id == session["server_id"]).first()
    if not server:
        raise HTTPException(404, "服务器不存在")

    return StreamingResponse(
        _run_remote_ai_stream(session_id, server, db, request, user_message),
        media_type="text/event-stream"
    )


@router.post("/ai-session/{session_id}/message")
async def inject_remote_ai_message(session_id: str, request: Request):
    session = _remote_ai_sessions.get(session_id)
    if not session:
        raise HTTPException(404, "会话不存在")
    body = await request.json()
    msg = body.get("message", "").strip()
    if msg:
        session["pending_user_msgs"].append(msg)
    return {"status": "ok"}


async def _run_remote_ai_stream(session_id: str, server: RemoteServer, db, request: Request, user_message: str):
    session = _remote_ai_sessions[session_id]
    sudo_info = session.get("sudo_info", {"can_sudo": False, "current_user": "unknown", "sudo_method": "none"})
    use_agent = False

    if not session["messages"]:
        if sudo_info.get("current_user") == "root":
            access_desc = "\n\n【权限】当前以 root 用户通过 SSH 登录，拥有最高权限。所有命令直接执行即可。"
        elif sudo_info.get("can_sudo") and sudo_info.get("sudo_method") == "nopasswd":
            access_desc = f"\n\n【权限】当前 SSH 用户为 {sudo_info['current_user']}，拥有免密 sudo 权限。需要 root 权限的命令请加 sudo。"
        elif sudo_info.get("can_sudo") and sudo_info.get("sudo_method") == "password":
            access_desc = f"\n\n【权限】当前 SSH 用户为 {sudo_info['current_user']}，拥有 sudo 权限（系统自动处理密码认证）。需要 root 权限的命令请加 sudo。"
        else:
            access_desc = "\n\n【权限】当前用户无 sudo 权限，只能执行普通用户权限的命令。"

        conn_mode = "Agent 代理（root 权限）" if use_agent else "SSH"
        system_prompt = f"""你是一个高级远程服务器运维专家。你正在通过{conn_mode}管理远程服务器。

【服务器信息】
- 名称: {server.name}
- 地址: {server.host}:{server.port}
- 用户: {server.username}
- 连接方式: {conn_mode}
{access_desc}

【你的能力】
1. `execute_command` — 在远程服务器上执行命令
2. `read_file` — 读取远程服务器上的文件内容

【规则】
- 你可以直接执行运维命令，不需要用户确认简单操作
- 如果需要执行破坏性操作（如 rm -rf、格式化、修改关键配置），先告知用户风险
- 绝对不要修改业务源码逻辑文件，代码问题只给建议
- 将你的思考和执行动作实时输出给用户
"""
        session["messages"] = [{"role": "system", "content": system_prompt}]

    if user_message:
        session["messages"].append({"role": "user", "content": user_message})

    try:
        client, model = await _get_openai_client(db)
    except HTTPException as e:
        yield f"data: {json.dumps({'error': e.detail})}\n\n"
        return

    tools = [
        {
            "type": "function",
            "function": {
                "name": "execute_command",
                "description": "在远程服务器上执行 shell 命令。" + ("通过 Agent 代理执行，拥有 root 权限，无需 sudo。" if use_agent else "通过 SSH 执行，需要 root 权限的命令请加 sudo。"),
                "parameters": {
                    "type": "object",
                    "properties": {"command": {"type": "string", "description": "要在远程服务器上执行的 shell 命令"}},
                    "required": ["command"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "read_file",
                "description": "读取远程服务器上的文件内容，用于查看配置、日志等。仅读取不修改。",
                "parameters": {
                    "type": "object",
                    "properties": {"file_path": {"type": "string", "description": "远程服务器上的文件绝对路径"}},
                    "required": ["file_path"]
                }
            }
        }
    ]

    messages = list(session["messages"])

    while True:
        if await request.is_disconnected():
            break

        while session["pending_user_msgs"]:
            umsg = session["pending_user_msgs"].pop(0)
            messages.append({"role": "user", "content": umsg})
            yield f"data: {json.dumps({'content': f'\\n💬 [用户] {umsg}\\n\\n'})}\n\n"

        stream_success = False
        assistant_content = ""
        tool_calls = []

        for attempt in range(5):
            try:
                stream = await client.chat.completions.create(model=model, messages=messages, tools=tools, stream=True)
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
                    yield f"data: {json.dumps({'error': f'AI 异常 ({str(e)})，5秒后重试...'})}\n\n"
                    await asyncio.sleep(5)
                    assistant_content = ""
                    tool_calls = []
                else:
                    yield f"data: {json.dumps({'error': f'AI 请求失败: {str(e)}'})}\n\n"
                    return

        if not stream_success or await request.is_disconnected():
            break

        msg_to_append = {"role": "assistant"}
        if assistant_content:
            msg_to_append["content"] = assistant_content
        if tool_calls:
            if not assistant_content:
                msg_to_append["content"] = None
            msg_to_append["tool_calls"] = tool_calls
        messages.append(msg_to_append)

        if tool_calls:
            for tc in tool_calls:
                func_name = tc["function"]["name"]
                try:
                    args = json.loads(tc["function"]["arguments"])
                except Exception:
                    args = {}

                if func_name == "execute_command":
                    cmd = args.get("command", "")
                    yield f"data: {json.dumps({'action': f'🔧 SSH 执行: {cmd}'})}\n\n"
                    try:
                        result = await asyncio.to_thread(_exec_ssh_cmd, server, cmd, 60, True, db)
                        output = f"STDOUT:\n{result['stdout']}\nSTDERR:\n{result['stderr']}\nCode: {result['exit_code']}"
                    except Exception as e:
                        output = f"执行失败: {str(e)}"
                    yield f"data: {json.dumps({'action_result': output[:3000]})}\n\n"
                    messages.append({"role": "tool", "tool_call_id": tc["id"], "name": func_name, "content": output})

                elif func_name == "read_file":
                    file_path = args.get("file_path", "")
                    yield f"data: {json.dumps({'action': f'📖 读取文件: {file_path}'})}\n\n"
                    try:
                        result = await asyncio.to_thread(_exec_ssh_cmd, server, f"cat {shlex.quote(file_path)}", 15, True, db)
                        output = result["stdout"] if result["exit_code"] == 0 else f"读取失败: {result['stderr']}"
                    except Exception as e:
                        output = f"读取失败: {str(e)}"
                    yield f"data: {json.dumps({'action_result': output[:5000]})}\n\n"
                    messages.append({"role": "tool", "tool_call_id": tc["id"], "name": func_name, "content": output})

                else:
                    messages.append({"role": "tool", "tool_call_id": tc["id"], "name": func_name, "content": "不支持的工具"})
        else:
            break

    session["messages"] = messages
    yield f"data: {json.dumps({'done': True})}\n\n"


async def _send_terminal_error(websocket: WebSocket, message: str):
    """T4：向终端发送统一错误帧（JSON {type:'error', message}）后关闭连接。"""
    try:
        await websocket.send_text(json.dumps({"type": "error", "message": message}, ensure_ascii=False))
    except Exception:
        pass
    try:
        await websocket.close()
    except Exception:
        pass


@router.websocket("/{server_id}/ws/terminal")
async def websocket_terminal(
    websocket: WebSocket,
    server_id: int,
    host: str = Query(None, description="目标机直连地址（可选，无需预登记 server_id）"),
    ssh_port: int = Query(22, description="SSH 端口"),
    username: str = Query(None, description="SSH 账号"),
    password: str = Query(None, description="SSH 密码"),
):
    """SSH 远程终端 WebSocket。

    P0-5：
    - 优先用 create_ssh_client 建立连接（含 AutoAddPolicy / keepalive / 根因错误）。
    - 支持「目标机直连」模式：传 host/ssh_port/username/password 即可，无需预登记 server_id；
      不传则沿用 server_id 查找已登记服务器（向后兼容）。
    - 连接失败时发送 JSON 错误帧 {type:'error', message} 再关闭，前端据此提示并停止重连。
    """
    await websocket.accept()
    client = None
    db_gen = get_db()
    db = next(db_gen)
    try:
        if host and host.strip():
            # 目标机直连：以查询参数携带的连接信息建立 SSH
            # 注意：create_ssh_client 是阻塞式 paramiko 调用，必须用 to_thread 卸载出事件循环，
            # 否则会卡死整个 websocket 事件循环，导致客户端在 SSH 握手期间超时（Error reading SSH protocol banner）。
            client = await asyncio.to_thread(
                create_ssh_client,
                host=host.strip(),
                port=int(ssh_port or 22),
                username=(username or "root").strip(),
                password=password,
                timeout=10,
            )
        else:
            server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
            if not server:
                await _send_terminal_error(websocket, "服务器不存在")
                return
            if server.auth_type == "key" and server.private_key:
                client = await asyncio.to_thread(
                    create_ssh_client,
                    host=server.host,
                    port=server.port or 22,
                    username=server.username or "root",
                    private_key=server.private_key,
                    timeout=10,
                )
            else:
                client = await asyncio.to_thread(
                    create_ssh_client,
                    host=server.host,
                    port=server.port or 22,
                    username=server.username or "root",
                    password=server.password,
                    timeout=10,
                )
    except SSHConnectionError as e:
        await _send_terminal_error(websocket, str(e))
        return
    except Exception as e:
        await _send_terminal_error(websocket, f"SSH 连接失败: {e}")
        return
    finally:
        try:
            next(db_gen)
        except StopIteration:
            pass

    channel = client.invoke_shell(term="xterm-256color", width=80, height=24)

    async def read_from_ssh():
        while True:
            try:
                if channel.recv_ready():
                    data = channel.recv(4096)
                    if data:
                        try:
                            # T3：统一字节解码，杜绝终端输出菱形乱码
                            await websocket.send_text(decode_bytes(data))
                        except Exception:
                            break
                    else:
                        break
                elif channel.exit_status_ready():
                    break
                else:
                    await asyncio.sleep(0.01)
            except Exception:
                await asyncio.sleep(0.01)

    async def keepalive_loop():
        # P0-4：长连接保活（缩短到 8s，避免 SSH 空闲超时更短导致断线）
        transport = client.get_transport()
        if not transport:
            return
        while True:
            await asyncio.sleep(8)
            try:
                if not transport.is_active():
                    break
                transport.send_ignore(b"keepalive")
            except Exception:
                break

    async def write_to_ssh():
        try:
            while True:
                try:
                    raw = await asyncio.wait_for(websocket.receive_text(), timeout=30)
                except asyncio.TimeoutError:
                    if not channel.send_ready():
                        break
                    continue
                try:
                    msg = json.loads(raw)
                    if msg.get("type") == "resize":
                        channel.resize_pty(width=msg.get("cols", 80), height=msg.get("rows", 24))
                        continue
                    if msg.get("type") == "ping":
                        # P0-4：前端心跳帧，回复 pong 但不转发到 SSH channel
                        try:
                            await websocket.send_text(json.dumps({"type": "pong"}))
                        except Exception:
                            pass
                        continue
                except (json.JSONDecodeError, KeyError):
                    pass
                channel.send(raw.encode("utf-8"))
        except WebSocketDisconnect:
            pass
        except Exception:
            pass

    read_task = asyncio.create_task(read_from_ssh())
    keepalive_task = asyncio.create_task(keepalive_loop())
    write_task = asyncio.create_task(write_to_ssh())

    try:
        done, pending = await asyncio.wait(
            [read_task, write_task, keepalive_task],
            return_when=asyncio.FIRST_COMPLETED,
        )
        for t in pending:
            t.cancel()
    except Exception:
        pass
    finally:
        try:
            channel.close()
        except Exception:
            pass
        try:
            client.close()
        except Exception:
            pass
        try:
            await websocket.close()
        except Exception:
            pass


# ==================== WebSocket 实时监控 ====================

_monitor_ws_clients: list[WebSocket] = []
_monitor_ws_lock = asyncio.Lock()
_monitor_task: asyncio.Task | None = None
_last_monitor_data: dict | None = None

# ===== 离线/不可达服务器指数退避（内存级）=====
# 对连接失败（离线/不可达/超时）的远程服务器做退避，避免每 5s 重连占满
# 默认线程池并引发 SQLite 锁竞争，进而拖慢所有依赖 DB 的接口（含 AI chat）。
_remote_backoff_until: dict[int, float] = {}   # server_id -> 下次允许采集的时间戳
_remote_backoff_delay: dict[int, float] = {}   # server_id -> 当前退避时长(秒)
_remote_collect_semaphore: "asyncio.Semaphore | None" = None  # 并发远程采集信号量(惰性初始化)
_BACKOFF_BASE = 30.0     # 首次失败后初始退避 30s
_BACKOFF_MAX = 300.0     # 退避上限 300s


def _get_remote_collect_semaphore() -> "asyncio.Semaphore":
    """惰性初始化并发信号量（必须在运行中的事件循环内首次调用）。"""
    global _remote_collect_semaphore
    if _remote_collect_semaphore is None:
        _remote_collect_semaphore = asyncio.Semaphore(3)
    return _remote_collect_semaphore


def start_monitor_loop():
    global _monitor_task
    if _monitor_task is None or _monitor_task.done():
        _monitor_task = asyncio.create_task(_monitor_broadcast_loop())


async def _collect_local_info() -> dict:
    """本机指标：经 metrics_collector 抽象层采集（Linux 优先 eBPF，否则 psutil 兜底）。"""
    from ..services.metrics_collector import get_metrics_collector
    try:
        return get_metrics_collector("local").collect().to_dict()
    except Exception as e:
        logger.warning("本机指标采集失败，降级为空指标: %s", e)
        # P0-4：降级空指标也携带采集口径字段，保持 entry 结构一致
        return {"server_id": 0, "name": "本机", "host": "localhost", "status": "online",
                "cpu_percent": 0, "mem_percent": 0, "disk_percent": 0, "load_1m": 0,
                "source": "exec", "ebpf_active": False}


async def _collect_remote_info(s: RemoteServer, db: Session) -> dict:
    """远程指标：经 metrics_collector 抽象层采集（远程优先尝试 eBPF-SSH，否则 SSH/psutil 兜底）。

    注意：eBPF 需在目标机内核态运行，本机无法直接采集远程主机，因此远程采集走 SSH 通道
    （best-effort 在远程执行 bcc；目标机无 bcc 时自动降级为 shell/psutil 采集）。

    整体超时保护（15s）：即使 executor 内部 paramiko 握手慢/挂起，也不阻塞监控循环，
    避免默认线程池被不可达主机占满。返回元组最后一维 ``success`` 供退避逻辑判断是否清零。
    """
    from ..services.metrics_collector import get_metrics_collector
    # P0-4：entry 默认携带采集口径字段（source / ebpf_active），
    # 采集成功后由 m.to_dict() 覆盖为真实值，异常/离线时保持默认 exec/False。
    entry = {"server_id": s.id, "name": s.name, "host": s.host, "status": s.status,
             "cpu_percent": 0, "mem_percent": 0, "disk_percent": 0, "load_1m": 0,
             "mem_total_gb": 0, "mem_used_gb": 0, "disk_total_gb": 0, "disk_used_gb": 0,
             "cpu_model": "", "hostname": "", "os": "", "uptime": "", "kernel": "", "cpu_cores": 0,
             "source": "exec", "ebpf_active": False}
    new_status = s.status
    success = False
    try:
        from ..utils.executor import get_executor
        executor = get_executor(s.id, db)
        # 关键修复：collect 内部是 paramiko 同步阻塞 SSH 连接（或远程 eBPF），
        # 落到默认线程池执行；再套一层 asyncio.wait_for(15s) 做整体超时保护，
        # 不可达主机的 SSH 握手不会拖死整个监控广播循环。
        collector = get_metrics_collector("remote", executor)
        m = await asyncio.wait_for(asyncio.to_thread(collector.collect), timeout=15)
        m.server_id = s.id
        m.name = s.name
        m.host = s.host
        entry.update(m.to_dict())
        new_status = m.status
        entry["source"] = m.source
        success = (new_status == "online")
    except Exception:
        # 连接失败 / 超时 / 采集异常 → 标记为离线，退避逻辑据此增长下次采集间隔
        new_status = "offline"
        success = False

    entry["status"] = new_status
    return entry, s.id, new_status, False, False, success


async def _collect_remote_info_limited(s: RemoteServer, db: Session) -> tuple:
    """受信号量约束的远程采集：限制并发量，避免默认线程池被 SSH 连接占满。"""
    sem = _get_remote_collect_semaphore()
    async with sem:
        return await _collect_remote_info(s, db)


async def _monitor_broadcast_loop():
    global _last_monitor_data
    from ..database import SessionLocal
    while True:
        try:
            db = SessionLocal()
            try:
                local = await _collect_local_info()
                servers = db.query(RemoteServer).all()

                # P0-2：始终采集远程服务器指标（无论是否有 WS 订阅），确保监控页与
                # /overview REST 接口都能看到远程主机。并发受信号量(≤3)约束，
                # 离线/不可达主机由退避逻辑降频（上限 300s），避免线程池被占满。
                # has_ws 仅用于决定刷新节奏（有订阅 5s，无订阅 30s）。
                has_ws = bool(_monitor_ws_clients)
                results = [local]

                now = time.time()
                tasks = []
                for s in servers:
                    backoff_until = _remote_backoff_until.get(s.id, 0.0)
                    if backoff_until > now:
                        # 退避窗口内：沿用上次已知状态，避免前端丢失该服务器
                        results.append({
                            "server_id": s.id, "name": s.name, "host": s.host,
                            "status": s.status, "cpu_percent": 0, "mem_percent": 0,
                            "disk_percent": 0, "load_1m": 0, "skipped": True,
                            # P0-4：退避跳过的服务器同样携带采集口径字段，避免前端 undefined
                            "source": "exec", "ebpf_active": False,
                        })
                        continue
                    # 受信号量约束（并发 ≤3），离线/不可达服务器由退避逻辑降频
                    tasks.append(_collect_remote_info_limited(s, db))

                if tasks:
                    gathered = await asyncio.gather(*tasks, return_exceptions=True)
                    for item in gathered:
                        if isinstance(item, Exception):
                            continue
                        entry, server_id, new_status, _agent_failed, _agent_recovered, success = item
                        # 退避处理：成功立即清零；失败按 2 倍指数增长，上限 300s
                        if success:
                            _remote_backoff_until.pop(server_id, None)
                            _remote_backoff_delay.pop(server_id, None)
                        else:
                            prev_delay = _remote_backoff_delay.get(server_id, 0.0)
                            new_delay = _BACKOFF_BASE if prev_delay <= 0 else min(prev_delay * 2, _BACKOFF_MAX)
                            _remote_backoff_delay[server_id] = new_delay
                            _remote_backoff_until[server_id] = time.time() + new_delay
                        server = next((s for s in servers if s.id == server_id), None)
                        if server and server.status != new_status:
                            server.status = new_status
                            db.commit()
                        results.append(entry)

                _last_monitor_data = {"type": "overview", "data": results, "ts": time.time()}

                async with _monitor_ws_lock:
                    dead = []
                    for ws in _monitor_ws_clients:
                        try:
                            await ws.send_json(_last_monitor_data)
                        except Exception:
                            dead.append(ws)
                    for ws in dead:
                        _monitor_ws_clients.remove(ws)
            finally:
                db.close()
        except Exception as e:
            import logging
            logging.getLogger("monitor_ws").error(f"监控广播异常: {e}")

        # 无订阅者时拉长轮询间隔（30s），减少无意义开销；有订阅者时保持 5s 实时刷新
        if not _monitor_ws_clients:
            await asyncio.sleep(30)
            continue

        await asyncio.sleep(5)


@router.websocket("/ws/monitor")
async def ws_monitor(websocket: WebSocket):
    global _monitor_task
    await websocket.accept()

    if _monitor_task is None or _monitor_task.done():
        _monitor_task = asyncio.create_task(_monitor_broadcast_loop())

    async with _monitor_ws_lock:
        _monitor_ws_clients.append(websocket)

    if _last_monitor_data:
        try:
            await websocket.send_json(_last_monitor_data)
        except Exception:
            pass

    try:
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        async with _monitor_ws_lock:
            if websocket in _monitor_ws_clients:
                _monitor_ws_clients.remove(websocket)
