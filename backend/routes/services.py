import os
import logging
import shlex  # P0-5：line 634 处 shlex.quote(unit) 依赖此导入，缺失会导致接管自启时 NameError
import time
import concurrent.futures
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel, Field
import yaml

from ..utils.host_scan import scan_host

logger = logging.getLogger(__name__)

from ..database import get_db
from ..models import Service, ServiceLog
from ..schemas import (
    ServiceCreate,
    ServiceResponse,
    ServiceImportPath,
    ServiceImportSystemd,
    ServiceImportManual,
    DeployTarget,
)
from ..utils.process_manager import (
    process_manager,
    ProcessManager,
    detect_project_language,
    guess_start_command,
    normalize_unit_name,
)
from ..utils.executor import LocalExecutor, RemoteExecutor, get_executor

router = APIRouter(prefix="/api/services", tags=["services"])

_LOCAL_HOSTS = {"", "localhost", "127.0.0.1", "::1"}


def _service_executor(service):
    """根据服务记录中保存的目标主机连接信息构建执行器（取代预登记 server_id）。"""
    host = (getattr(service, "host", None) or "").strip()
    if not host or host.lower() in _LOCAL_HOSTS:
        return LocalExecutor()
    port = getattr(service, "ssh_port", None) or 22
    username = getattr(service, "username", None) or "root"
    if getattr(service, "auth_type", None) == "key" and getattr(service, "password", None):
        return RemoteExecutor(host=host, port=port, username=username, private_key=service.password)
    return RemoteExecutor(host=host, port=port, username=username, password=getattr(service, "password", None))


def _host_from_target(target):
    """从 DeployTarget 提取落库字段（None 表示本机）。"""
    if not target:
        return {}
    auth = target.auth_type or "password"
    return {
        "host": (target.host or "").strip() or None,
        "ssh_port": target.ssh_port or 22,
        "username": target.username,
        "auth_type": auth,
        "password": target.private_key if auth == "key" else target.password,
    }


def _resolve_request_executor(server_id, db):
    """按 server_id 解析执行器；非法 server_id 转 400（避免未捕获 ValueError 导致 500）。"""
    if not server_id:
        return LocalExecutor()
    try:
        return get_executor(server_id, db)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

with open(os.path.join(os.path.dirname(__file__), "..", "..", "config.yaml"), "r", encoding="utf-8") as f:
    _config = yaml.safe_load(f)

DEPLOY_ROOT = _config.get("storage", {}).get("deploy_root", "/opt/services")
WORKSPACE_DIR = _config.get("storage", {}).get("workspace_dir", "/opt/workspace")

_status_cache = {}
_STATUS_CACHE_TTL = 15

# 状态探测线程池：单服务接口按需刷新时，在独立线程里建 SSH 探测，
# 以便加硬性超时（避免不可达远程主机阻塞接口）。
_status_executor = concurrent.futures.ThreadPoolExecutor(
    max_workers=4, thread_name_prefix="svc-status-probe"
)
_STATUS_PROBE_TIMEOUT = 5  # 单服务状态探测硬超时（秒）


def _get_pm(service: Service, db: Session = None) -> ProcessManager:
    if getattr(service, "host", None) and (service.host or "").strip():
        return ProcessManager(executor=_service_executor(service))
    if service.server_id and db:
        executor = get_executor(service.server_id, db)
        return ProcessManager(executor=executor)
    return process_manager


def _unit_of(service: Service) -> str:
    return process_manager.resolve_unit(service.name, service.systemd_unit)


def _manage_unit(service: Service) -> bool:
    return bool(service.manage_unit_file if service.manage_unit_file is not None else 1)


def _probe_remote_status(pm, service):
    """在独立线程中执行远程状态探测（可能被不可达主机的 SSH 连接阻塞）。

    返回值与 ProcessManager.get_status 一致：(pid, status)。
    """
    return pm.get_status(
        service.name, service.pid, systemd_unit=service.systemd_unit,
        deploy_path=service.deploy_path, install_mode=service.install_mode, source=service.source
    )


def _sync_status(service: Service, db: Session) -> Service:
    cache_key = f"{service.id}:{service.server_id or 0}"
    now = time.time()
    cached = _status_cache.get(cache_key)
    if cached and now - cached["ts"] < _STATUS_CACHE_TTL:
        service.status = cached["status"]
        service.pid = cached["pid"]
        return service

    # service 当前 status/pid 即库中已落库值（下面探测失败/超时即沿用，不抛不挂）。
    last_status = getattr(service, "status", None)
    last_pid = getattr(service, "pid", None)

    pm = _get_pm(service, db)
    try:
        # 硬性超时保护：远程探测（建 SSH 连接等）放到独立线程，
        # 超时即放弃本次刷新，直接返回上次落库状态，绝不阻塞调用方。
        future = _status_executor.submit(_probe_remote_status, pm, service)
        pid, status = future.result(timeout=_STATUS_PROBE_TIMEOUT)
    except concurrent.futures.TimeoutError:
        logger.warning(
            "服务[id=%s name=%s]状态探测超时（%ss），沿用上次落库状态 status=%s pid=%s",
            getattr(service, "id", "?"), getattr(service, "name", "?"),
            _STATUS_PROBE_TIMEOUT, last_status, last_pid,
        )
        return service
    except Exception as e:  # noqa: BLE001 - 远程探测异常只告警，保留上次状态
        logger.warning(
            "服务[id=%s name=%s]状态探测异常，沿用上次落库状态: %s",
            getattr(service, "id", "?"), getattr(service, "name", "?"), e,
        )
        return service

    changed = False
    if service.status != status or service.pid != pid:
        service.status = status
        service.pid = pid
        changed = True

    if service.status == "running" and service.pid and service.install_mode != "docker" and not service.ports:
        try:
            from .ports import get_port_info
            pinfo = get_port_info(service.server_id, db)
            discovered = [p["port"] for p in pinfo if p.get("pid") == service.pid]
            if discovered:
                service.ports = discovered
                changed = True
        except Exception:
            pass

    if changed:
        db.commit()
        db.refresh(service)

    _status_cache[cache_key] = {"status": service.status, "pid": service.pid, "ts": now}
    return service


# ---------- 发现 / 探测（必须在 /{service_id} 之前注册） ----------

@router.get("/discover/paths")
def discover_paths(
    root: Optional[str] = Query(None, description="扫描根目录，默认 deploy_root + workspace"),
    max_depth: int = Query(1, ge=0, le=3),
    server_id: Optional[int] = Query(None, description="远程服务器 ID"),
    db: Session = Depends(get_db),
):
    executor = get_executor(server_id, db) if server_id else LocalExecutor()
    roots = []
    if root:
        roots = [root]
    else:
        for p in (DEPLOY_ROOT, WORKSPACE_DIR):
            if p and p not in roots:
                roots.append(p)

    results = []
    seen = set()

    def _join_path(base: str, name: str) -> str:
        if server_id:
            sep = "/"
            return base.rstrip(sep) + sep + name
        return os.path.join(base, name)

    def _basename(p: str) -> str:
        return p.rstrip("/\\").rsplit("/", 1)[-1] if "/" in p else os.path.basename(p.rstrip("/\\"))

    def scan_dir(base: str, depth: int):
        if not executor.is_dir(base):
            return
        try:
            entries = sorted(executor.list_dir(base))
        except Exception:
            return
        for name in entries:
            if name.startswith("."):
                continue
            path = _join_path(base, name)
            if not executor.is_dir(path):
                continue
            if path in seen:
                continue
            lang, indicators = detect_project_language(path, executor=executor)
            if lang != "未知" or depth == 0:
                seen.add(path)
                cmd, reason = guess_start_command(lang, path, executor=executor) if lang != "未知" else ("", "")
                pm = ProcessManager(executor=executor)
                results.append({
                    "name": name,
                    "path": path,
                    "language": lang,
                    "indicators": indicators,
                    "start_command": cmd,
                    "command_reason": reason,
                    "has_systemd": pm.unit_exists(name),
                })
            if depth < max_depth:
                if lang == "未知":
                    scan_dir(path, depth + 1)

    for r in roots:
        if executor.is_dir(r):
            scan_dir(r, 0)
        else:
            results.append({
                "name": _basename(r) or r,
                "path": r,
                "language": "未知",
                "indicators": [],
                "start_command": "",
                "command_reason": f"目录不存在: {r}",
                "has_systemd": False,
                "missing": True,
            })

    return {
        "roots": roots,
        "count": len([x for x in results if not x.get("missing")]),
        "projects": [x for x in results if not x.get("missing")],
    }


@router.get("/discover/systemd")
def discover_systemd(server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    executor = get_executor(server_id, db) if server_id else LocalExecutor()
    pm = ProcessManager(executor=executor)
    units = pm.list_systemd_units()
    return {"count": len(units), "units": units}


@router.get("/discover/docker")
def discover_docker_containers(server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    executor = get_executor(server_id, db) if server_id else LocalExecutor()
    r = executor.exec_sync("docker ps -a --format '{{json .}}'")
    if r["exit_code"] != 0:
        # docker 未安装或不可用：不再抛 500（避免面板弹错误框），返回空列表，
        # 前端据此展示「未发现容器」并提示在目标机安装 Docker。
        logger.info("docker 不可用（exit_code=%s）: %s", r.get("exit_code"), (r.get("stderr") or "").strip())
        return []

    import json
    containers = []
    lines = r["stdout"].strip().splitlines()
    for line in lines:
        if not line.strip():
            continue
        try:
            info = json.loads(line)
            containers.append({
                "id": info.get("ID"),
                "name": info.get("Names"),
                "image": info.get("Image"),
                "state": info.get("State"),
                "status": info.get("Status"),
                "ports": info.get("Ports")
            })
        except Exception:
            pass
    return containers


@router.get("/probe")
def probe_path(path: str = Query(..., description="已部署项目绝对路径"), server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    executor = get_executor(server_id, db) if server_id else LocalExecutor()
    pm = ProcessManager(executor=executor)
    if not executor.is_dir(path):
        raise HTTPException(status_code=404, detail=f"目录不存在: {path}")

    language, indicators = detect_project_language(path, executor=executor)
    start_command, command_reason = guess_start_command(language, path, executor=executor)
    base_name = path.rstrip("/\\").rsplit("/", 1)[-1] if "/" in path else os.path.basename(path.rstrip("/\\"))
    unit_exists = pm.unit_exists(base_name)
    unit_info = pm.parse_systemd_unit(base_name) if unit_exists else None

    return {
        "path": path,
        "suggested_name": base_name,
        "language": language,
        "indicators": indicators,
        "start_command": start_command,
        "command_reason": command_reason,
        "has_systemd_unit": unit_exists,
        "systemd_unit": unit_info,
    }


@router.get("/probe-systemd")
def probe_systemd(unit_name: str = Query(...), server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    executor = get_executor(server_id, db) if server_id else LocalExecutor()
    pm = ProcessManager(executor=executor)
    unit = normalize_unit_name(unit_name)
    info = pm.parse_systemd_unit(unit)
    if not info:
        raise HTTPException(status_code=404, detail=f"找不到 systemd 单元: {unit}.service")

    language = "未知"
    indicators = []
    if info.get("deploy_path") and executor.is_dir(info["deploy_path"]):
        language, indicators = detect_project_language(info["deploy_path"], executor=executor)

    return {**info, "language": language, "indicators": indicators}


# ---------- 导入 / 接管 ----------

@router.post("/import/path", response_model=ServiceResponse)
def import_from_path(body: ServiceImportPath, db: Session = Depends(get_db)):
    server_id = body.server_id
    executor = _resolve_request_executor(server_id, db)
    pm = ProcessManager(executor=executor)

    deploy_path = body.deploy_path.strip()
    if server_id:
        if not executor.is_dir(deploy_path):
            raise HTTPException(status_code=400, detail=f"远程服务器上目录不存在: {deploy_path}")
    else:
        deploy_path = os.path.abspath(deploy_path)
        if not os.path.isdir(deploy_path):
            raise HTTPException(status_code=400, detail=f"部署目录不存在: {deploy_path}")

    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="服务名不能为空")

    if db.query(Service).filter(Service.name == name).first():
        raise HTTPException(status_code=400, detail=f"服务名已存在: {name}")

    unit = normalize_unit_name(body.systemd_unit or name)
    unit_exists = pm.unit_exists(unit)

    language = body.language
    start_command = body.start_command
    if not language or language == "未知":
        language, _ = detect_project_language(deploy_path, executor=executor)
    if not start_command:
        if unit_exists:
            parsed = pm.parse_systemd_unit(unit)
            if parsed and parsed.get("start_command"):
                start_command = parsed["start_command"]
                if parsed.get("deploy_path") and not body.deploy_path:
                    deploy_path = parsed["deploy_path"]
        if not start_command:
            start_command, _ = guess_start_command(language, deploy_path, executor=executor)

    if unit_exists:
        manage = 0
        source = "import_systemd" if body.systemd_unit else "import_path"
    else:
        if not body.create_unit_if_missing:
            raise HTTPException(
                status_code=400,
                detail=f"未找到 systemd 单元 {unit}.service，且未允许自动创建。"
                       f"请设置 create_unit_if_missing=true，或先手动配置 unit。",
            )
        manage = 1
        source = "import_path"

    if unit_exists:
        parsed = pm.parse_systemd_unit(unit)
        if parsed:
            if parsed.get("deploy_path") and executor.is_dir(parsed["deploy_path"]):
                if body.deploy_path == deploy_path and parsed["deploy_path"] != deploy_path:
                    pass
            if not body.start_command and parsed.get("start_command"):
                start_command = parsed["start_command"]

    service = Service(
        name=name,
        language=language or "未知",
        deploy_path=deploy_path,
        start_command=start_command or "",
        env_vars=body.env_vars or {},
        ports=body.ports or [],
        current_version=body.version or "imported",
        status="stopped",
        source=source,
        systemd_unit=unit if unit != name else unit,
        manage_unit_file=manage,
        server_id=server_id,
        **_host_from_target(body.target),
    )
    db.add(service)
    db.commit()
    db.refresh(service)

    _sync_status(service, db)

    if body.start_now and service.status != "running":
        pid, status = pm.start_service(
            service.name,
            service.start_command,
            service.deploy_path,
            service.env_vars,
            systemd_unit=service.systemd_unit,
            manage_unit_file=_manage_unit(service),
        )
        service.pid = pid
        service.status = status
        db.commit()
        db.refresh(service)

    return service


def _resolve_unit_alias(query: str, candidates: List[dict]) -> Optional[str]:
    """P0-5：在目标机已登记 systemd 单元列表中模糊/别名解析单元名。

    处理用户手填单元名与真实单元不一致的常见场景（如 ``postgres`` →
    ``postgresql``、``pg`` → ``postgresql``）。解析顺序：已知别名映射 →
    精确（去 .service）匹配 → 名称互含子串 → 前缀匹配。未命中返回 None。
    """
    q = (query or "").lower().strip()
    if not q:
        return None
    aliases = {
        "postgres": "postgresql", "pg": "postgresql", "pgsql": "postgresql",
        "mysql": "mysql", "mariadb": "mariadb",
        "mongo": "mongod", "mongodb": "mongod", "mongod": "mongod",
        "redis": "redis-server", "redis-server": "redis-server",
        "nginx": "nginx", "apache": "httpd", "httpd": "httpd",
    }
    target = aliases.get(q, q)
    names = [c.get("unit_name", "") for c in (candidates or [])]
    for n in names:
        if n.lower() == target:
            return n
    for n in names:
        nl = n.lower()
        if target in nl or nl in target:
            return n
    for n in names:
        nl = n.lower()
        if nl.startswith(target) or nl.startswith(target + "-") or nl.startswith(target + "@"):
            return n
    return None


@router.post("/import/systemd", response_model=ServiceResponse)
def import_from_systemd(body: ServiceImportSystemd, db: Session = Depends(get_db)):
    server_id = body.server_id
    executor = _resolve_request_executor(server_id, db)
    # 显式要求 systemd mode：从 Windows 面板接管远程 Linux 的 systemd 单元时，
    # 避免 ProcessManager 因 is_windows() 而降级为 subprocess 导致误判为进程类。
    pm = ProcessManager(mode="systemd", executor=executor)

    unit = normalize_unit_name(body.unit_name)
    info = pm.parse_systemd_unit(unit)
    candidates: List[dict] = []
    if not info:
        # P0-5：精确解析失败，先尝试在目标机已登记单元中做模糊/别名解析
        #       （如 postgres → postgresql），避免用户手填名称与真实单元不一致时直接 404。
        try:
            candidates = pm.list_systemd_units()
        except Exception:  # noqa: BLE001
            candidates = []
        resolved = _resolve_unit_alias(unit, candidates)
        if resolved and resolved != unit:
            unit = resolved
            info = pm.parse_systemd_unit(unit)
    if not info:
        # 仍未找到：给出可读的相似单元建议，便于用户核对真实单元名
        sugg = [u.get("unit_name") for u in candidates if u.get("unit_name")][:5]
        hint = f"；相似单元: {', '.join(sugg)}" if sugg else ""
        raise HTTPException(status_code=404, detail=f"找不到 systemd 单元: {unit}.service{hint}")

    name = (body.name or unit).strip()
    if db.query(Service).filter(Service.name == name).first():
        raise HTTPException(status_code=400, detail=f"服务名已存在: {name}")

    existing_unit = db.query(Service).filter(Service.systemd_unit == unit).first()
    if existing_unit:
        raise HTTPException(status_code=400, detail=f"该单元已被服务「{existing_unit.name}」接管")
    existing_by_name = db.query(Service).filter(Service.name == unit).first()
    if existing_by_name and existing_by_name.name != name:
        pass

    deploy_path = body.deploy_path or info.get("deploy_path") or ""
    start_command = body.start_command or info.get("start_command") or ""
    language = body.language
    if not language or language == "未知":
        if deploy_path and executor.is_dir(deploy_path):
            language, _ = detect_project_language(deploy_path, executor=executor)
        else:
            language = "未知"

    if not deploy_path:
        deploy_path = f"/opt/services/{name}"

    service = Service(
        name=name,
        language=language or "未知",
        deploy_path=deploy_path,
        start_command=start_command,
        env_vars={},
        ports=body.ports or [],
        current_version=body.version or "imported",
        pid=info.get("pid"),
        status=info.get("status") or "stopped",
        source="import_systemd",
        systemd_unit=unit,
        manage_unit_file=0,
        server_id=server_id,
        **_host_from_target(body.target),
    )
    db.add(service)
    db.commit()
    db.refresh(service)
    _sync_status(service, db)
    return service


@router.post("/import/manual", response_model=ServiceResponse)
def import_from_manual(body: ServiceImportManual, db: Session = Depends(get_db)):
    """手动接管：用户直接填写进程名 / 命令 / 端口，强制纳管，不依赖自动识别。

    与 systemd / 部署目录接管不同，本接口不做任何 systemd 单元校验，
    也不强制要求目标机具备 systemd；仅把用户提供的信息登记为一条服务记录，
    来源标记为 ``manual``，便于后续在面板中查看 / 启停 / 状态探测。
    """
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="服务名不能为空")
    if db.query(Service).filter(Service.name == name).first():
        raise HTTPException(status_code=400, detail=f"服务名已存在: {name}")

    ports = [body.port] if body.port else []
    deploy_path = body.deploy_path or f"/opt/services/{name}"

    service = Service(
        name=name,
        language=body.language or "未知",
        deploy_path=deploy_path,
        start_command=body.command or "",
        env_vars={},
        ports=ports,
        current_version="manual",
        status="stopped",
        source="manual",
        systemd_unit="",
        manage_unit_file=0,
        server_id=body.server_id,
        **_host_from_target(body.target),
    )
    db.add(service)
    db.commit()
    db.refresh(service)
    _sync_status(service, db)
    return service


# ---------- CRUD / 控制 ----------

class HostScanRequest(BaseModel):
    """扫描目标主机上的服务（只读、无副作用），用于接管发现。"""
    server_id: Optional[int] = Field(None, description="已登记服务器 ID（优先于下方明文凭据）")
    host: str = Field("", description="目标主机 IP / 域名；本机/127.0.0.1/localhost 视作服务端本机")
    ssh_port: int = Field(22, description="SSH 端口")
    username: str = Field("root", description="SSH 账号")
    auth_type: str = Field("password", description="password | key")
    password: Optional[str] = None
    private_key: Optional[str] = None
    scan_types: List[str] = Field(
        default_factory=lambda: ["systemd", "process", "ports", "dirs"],
        description="扫描类型：systemd / docker / process / ports / dirs，可任意组合",
    )


@router.post("/scan-host")
def scan_host_endpoint(body: HostScanRequest, db: Session = Depends(get_db)):
    """只读扫描目标主机上的服务（systemd / docker / 进程 / 端口），供接管发现。

    - 不可达主机 / 认证失败：硬性超时保护，返回 reachable=false + 可读错误，不抛 500。
    - 返回 discovered: { systemd: [...], docker: [...], process: [...] }
    """
    host = (body.host or "").strip()
    is_local = body.server_id is None and (not host or host.lower() in _LOCAL_HOSTS)

    def _build_executor():
        if body.server_id:
            return get_executor(body.server_id, db)
        if is_local:
            return LocalExecutor()
        if body.auth_type == "key" and body.private_key:
            return RemoteExecutor(host=host, port=body.ssh_port, username=body.username, private_key=body.private_key)
        return RemoteExecutor(host=host, port=body.ssh_port, username=body.username, password=body.password)

    def _do_scan():
        executor = _build_executor()
        systemd_available = executor.has_systemd() if not is_local else LocalExecutor().has_systemd()
        discovered = scan_host(executor, body.scan_types, timeout=5)
        return systemd_available, discovered

    try:
        # 丢到独立线程，加硬性超时，避免不可达主机的 SSH 连接阻塞接口
        future = _status_executor.submit(_do_scan)
        systemd_available, discovered = future.result(timeout=12)
        return {
            "host": host or "本机",
            "is_local": is_local,
            "reachable": True,
            "systemd_available": systemd_available,
            "discovered": discovered,
            "message": "扫描完成",
        }
    except Exception as e:  # noqa: BLE001
        logger.warning("扫描主机(%s)失败: %s", host, e)
        return {
            "host": host or "本机",
            "is_local": is_local,
            "reachable": False,
            "systemd_available": False,
            "discovered": {"systemd": [], "docker": [], "process": [], "dirs": []},
            "message": f"无法连接目标主机（{host}）：{str(e)[:200]}",
        }


@router.post("/{service_id}/autostart")
def enable_autostart(service_id: int, db: Session = Depends(get_db)):
    """为目标已接管服务配置 systemd 开机自启（systemctl enable <unit>）。

    无 systemd 的主机（Windows / 容器）返回可读提示，不报错。
    """
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")
    if not s.systemd_unit:
        raise HTTPException(status_code=400, detail="该服务未绑定 systemd 单元，无法配置开机自启")

    pm = _get_pm(s, db)
    executor = pm.executor if hasattr(pm, "executor") else LocalExecutor()
    unit = process_manager.resolve_unit(s.name, s.systemd_unit)
    if not executor.has_systemd():
        return {"ok": False, "message": "目标主机无 systemd，无法使用 systemctl enable，请手动配置开机自启。"}
    try:
        r = executor.exec_sync(f"systemctl enable {shlex.quote(unit)}.service", timeout=30)
        if r.get("exit_code") == 0:
            return {"ok": True, "message": f"已配置开机自启：systemctl enable {unit}.service"}
        return {"ok": False, "message": f"配置失败:\n{r.get('stderr') or r.get('stdout')}"}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "message": f"配置失败: {str(e)[:200]}"}


@router.get("", response_model=List[ServiceResponse])
def get_services(db: Session = Depends(get_db)):
    """列出全部服务（直接返回库内已持久化的状态，毫秒级）。

    聚焦修复（回归 Bug / P0-1 收敛）：列表接口**不再**在循环中逐条同步调用
    _sync_status 做远程探测。原因：_sync_status 会对远程 host 建 SSH
    （create_ssh_client(timeout=10)），当库中存在不可达远程主机（如指向
    192.168.1.20）时，整条列表会被阻塞 10s+，导致前端看板永久「加载中」。
    去掉同步探测后，列表直接返回 Service 模型已落库的 status/pid，无论库里
    是否有不可达远程主机都应在 1 秒内返回 200 + 列表。
    单服务的按需刷新见 get_service（保留 _sync_status，但已加 5s 硬超时保护）。
    """
    services = db.query(Service).all()
    return services


@router.post("", response_model=ServiceResponse)
def create_service(service: ServiceCreate, db: Session = Depends(get_db)):
    db_service = db.query(Service).filter(Service.name == service.name).first()
    if db_service:
        raise HTTPException(status_code=400, detail="该服务已注册")

    data = service.dict(exclude={"target"})
    new_service = Service(
        **data,
        source="panel",
        systemd_unit=service.name,
        manage_unit_file=1,
        current_version="none",
        **_host_from_target(service.target),
    )
    db.add(new_service)
    db.commit()
    db.refresh(new_service)
    return new_service


@router.get("/{service_id}", response_model=ServiceResponse)
def get_service(service_id: int, db: Session = Depends(get_db)):
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")
    return _sync_status(s, db)


@router.delete("/{service_id}")
def delete_service(
    service_id: int,
    stop: bool = Query(False, description="删除前是否停止服务"),
    db: Session = Depends(get_db),
):
    """
    取消接管 / 删除服务记录。
    - 默认 stop=false：仅从面板移除，不停止进程（适合已接管的生产服务）
    - stop=true：先停止再删除记录（不删除 systemd unit 文件）
    """
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")

    if stop:
        pm = _get_pm(s, db)
        pm.stop_service(s.name, s.pid, systemd_unit=s.systemd_unit)

    db.delete(s)
    db.commit()
    return {
        "message": "已从面板移除" + ("并已停止服务" if stop else "（服务进程未停止）"),
        "stopped": stop,
    }


@router.post("/{service_id}/start")
def start_service(service_id: int, db: Session = Depends(get_db)):
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")

    pm = _get_pm(s, db)
    pid, status = pm.start_service(
        s.name,
        s.start_command,
        s.deploy_path,
        s.env_vars,
        systemd_unit=s.systemd_unit,
        manage_unit_file=_manage_unit(s),
        install_mode=s.install_mode, source=s.source
    )
    s.status = status
    db.add(ServiceLog(service_id=s.id, action="start", reason="用户手动启动"))
    db.commit()
    return {"message": "服务已启动", "status": status, "pid": pid}


@router.post("/{service_id}/stop")
def stop_service(service_id: int, db: Session = Depends(get_db)):
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")

    pm = _get_pm(s, db)
    success = pm.stop_service(s.name, s.pid, systemd_unit=s.systemd_unit, deploy_path=s.deploy_path, install_mode=s.install_mode, source=s.source)
    if success:
        s.status = "stopped"
        s.pid = None
        db.add(ServiceLog(service_id=s.id, action="stop", reason="用户手动停止"))
        db.commit()
        return {"message": "服务已停止"}
    db.add(ServiceLog(service_id=s.id, action="error", reason="停止服务失败"))
    db.commit()
    raise HTTPException(status_code=500, detail="停止服务失败")


@router.post("/{service_id}/restart")
def restart_service(service_id: int, db: Session = Depends(get_db)):
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")

    pm = _get_pm(s, db)
    pm.stop_service(s.name, s.pid, systemd_unit=s.systemd_unit, deploy_path=s.deploy_path, install_mode=s.install_mode, source=s.source)
    pid, status = pm.start_service(
        s.name,
        s.start_command,
        s.deploy_path,
        s.env_vars,
        systemd_unit=s.systemd_unit,
        manage_unit_file=_manage_unit(s),
        install_mode=s.install_mode, source=s.source
    )
    s.pid = pid
    s.status = status
    db.add(ServiceLog(service_id=s.id, action="restart", reason="用户手动重启"))
    db.commit()
    return {"message": "服务已重启", "status": status, "pid": pid}


@router.get("/{service_id}/status")
def service_status(service_id: int, db: Session = Depends(get_db)):
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")

    # 复用 _sync_status：已带线程池 + 5s 硬超时 + 缓存，不可达远程主机不会阻塞，
    # 超时/异常均降级返回上次落库状态（不抛、不挂），与主接口行为一致。
    s = _sync_status(s, db)
    pid = s.pid
    status = s.status

    cpu = 0.0
    memory = 0.0
    if pid and status == "running":
        import psutil
        try:
            p = psutil.Process(pid)
            children = p.children(recursive=True)
            processes = [p] + children
            
            # 第一次调用非阻塞，初始化 cpu_percent 计算
            for proc in processes:
                try: proc.cpu_percent(interval=None)
                except: pass
            
            # 短暂等待以采集真实数据
            import time
            time.sleep(0.1)
            
            cpu_total = 0.0
            mem_total = 0.0
            for proc in processes:
                try:
                    cpu_total += proc.cpu_percent(interval=None)
                    mem_total += proc.memory_info().rss / (1024 * 1024)
                except psutil.NoSuchProcess:
                    pass
            
            cpu = cpu_total
            memory = mem_total
        except Exception:
            pass

    return {
        "status": status,
        "pid": pid,
        "cpu": cpu,
        "memory": memory,
        "unit": _unit_of(s),
        "source": s.source,
    }


@router.get("/{service_id}/logs")
def get_service_logs(service_id: int, db: Session = Depends(get_db)):
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")
    
    logs = db.query(ServiceLog).filter(ServiceLog.service_id == service_id).order_by(ServiceLog.timestamp.desc()).limit(50).all()
    pm = _get_pm(s, db)
    output_log = pm.get_logs(s.name, s.deploy_path, s.systemd_unit, install_mode=s.install_mode, source=s.source)

    return {
        "action_logs": logs,
        "output_log": output_log
    }

@router.post("/{service_id}/upgrade")
def upgrade_service(service_id: int, db: Session = Depends(get_db)):
    s = db.query(Service).filter(Service.id == service_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="找不到该服务")
    
    pm = _get_pm(s, db)
    cmd = s.upgrade_command
    if not cmd:
        pm.stop_service(s.name, s.pid, systemd_unit=s.systemd_unit, deploy_path=s.deploy_path, install_mode=s.install_mode, source=s.source)
        pid, status = pm.start_service(
            s.name, s.start_command, s.deploy_path, s.env_vars,
            systemd_unit=s.systemd_unit, manage_unit_file=_manage_unit(s),
            install_mode=s.install_mode, source=s.source
        )
        s.pid = pid
        s.status = status
        db.add(ServiceLog(service_id=s.id, action="upgrade", reason="执行默认重启升级"))
        db.commit()
        return {"message": "已执行默认重启升级", "status": status, "pid": pid}
        
    db.add(ServiceLog(service_id=s.id, action="upgrade", reason=f"执行自定义升级命令: {cmd}"))
    db.commit()
    
    try:
        executor = _service_executor(s)
        r = executor.exec_sync(cmd, cwd=s.deploy_path)
        if r["exit_code"] != 0:
            raise Exception(r.get("stderr", "命令执行失败"))
    except Exception as e:
        db.add(ServiceLog(service_id=s.id, action="error", reason=f"升级失败: {str(e)}"))
        db.commit()
        raise HTTPException(status_code=500, detail=f"升级命令执行失败: {str(e)}")
        
    pm.stop_service(s.name, s.pid, systemd_unit=s.systemd_unit, deploy_path=s.deploy_path, install_mode=s.install_mode, source=s.source)
    pid, status = pm.start_service(
        s.name, s.start_command, s.deploy_path, s.env_vars,
        systemd_unit=s.systemd_unit, manage_unit_file=_manage_unit(s),
        install_mode=s.install_mode, source=s.source
    )
    s.pid = pid
    s.status = status
    db.add(ServiceLog(service_id=s.id, action="restart", reason="升级后自动重启"))
    db.commit()
    
    return {"message": "升级命令执行成功并已重启", "status": status, "pid": pid}


# ---------- Docker 容器纳管 ----------

from pydantic import BaseModel
class DockerImportRequest(BaseModel):
    container_id: str
    name: str
    server_id: Optional[int] = None
    target: Optional[DeployTarget] = None
    ports: list = []

@router.post("/import/docker", response_model=ServiceResponse)
def import_docker_container(body: DockerImportRequest, db: Session = Depends(get_db)):
    # 检查重名
    if db.query(Service).filter(Service.name == body.name).first():
        raise HTTPException(status_code=400, detail=f"服务名 {body.name} 已存在")
    
    new_svc = Service(
        name=body.name,
        language="docker",
        deploy_path="",
        start_command=f"docker start {body.container_id}",
        source="docker_import",
        install_mode="docker",
        systemd_unit=body.container_id,  # 用 systemd_unit 字段存 container ID
        manage_unit_file=0,
        server_id=body.server_id,
        status="stopped",
        ports=body.ports,
        **_host_from_target(body.target),
    )
    db.add(new_svc)
    db.commit()
    db.refresh(new_svc)
    return new_svc
