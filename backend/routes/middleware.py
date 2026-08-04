"""中间件原生部署模块 API（薄路由层）。

前缀：/api/middleware
统一响应信封：{code, data, message}。
生命周期方法均委托 MiddlewareService，领域错误(MiddlewareError)在此转换为 HTTPException。

注意：/resources、/types、/preflight 必须定义在 /{instance_id} 之前，
避免被路径参数 {instance_id} 捕获（即便 Starlette 对静态段有优先级，显式前置更稳妥）。
"""

from typing import Optional, List

from fastapi import APIRouter, Depends, HTTPException, Query, Request, UploadFile, File, Form
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import MiddlewareCreate
from ..constants.middleware_meta import (
    MIDDLEWARE_META,
    software_path_default,
    data_dir_default,
)
from ..services.middleware_service import (
    middleware_service,
    MiddlewareError,
)

router = APIRouter(prefix="/api/middleware", tags=["middleware"])

# middleware 路由前缀：异常处理器据此判断是否对响应包裹统一信封，
# 非 middleware 前缀的请求原样返回 FastAPI 默认格式，不破坏其他路由既有错误结构。
MIDDLEWARE_PREFIX = "/api/middleware"


async def _mw_error_handler(request: Request, exc: MiddlewareError):
    """领域错误统一信封（BUG#3）：MiddlewareError 直接抛出时亦包裹为 {code,data,message}。"""
    return JSONResponse(
        status_code=exc.status_code,
        content=_envelope(data=None, message=str(exc), code=1),
    )


async def _mw_validation_handler(request: Request, exc: RequestValidationError):
    """请求体校验失败（如非法 type）：middleware 前缀下返回信封；其他路由保持默认 422。"""
    if not request.url.path.startswith(MIDDLEWARE_PREFIX):
        return JSONResponse(
            status_code=422,
            content={"detail": exc.errors(), "body": getattr(exc, "body", None)},
        )
    return JSONResponse(
        status_code=422,
        content=_envelope(data=None, message="请求参数校验失败", code=1),
    )


async def _mw_http_handler(request: Request, exc: HTTPException):
    """HTTPException（含 _call 转换后的 MiddlewareError）：middleware 前缀下返回信封，
    其他路由原样返回 {'detail': ...}，不破坏既有错误格式。"""
    if not request.url.path.startswith(MIDDLEWARE_PREFIX):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
        )
    return JSONResponse(
        status_code=exc.status_code,
        content=_envelope(data=None, message=str(exc.detail), code=1),
    )


def _envelope(data=None, message: str = "ok", code: int = 0) -> dict:
    return {"code": code, "data": data, "message": message}


def _call(fn, *args, **kwargs):
    """统一捕获领域错误并转为 HTTPException。"""
    try:
        return fn(*args, **kwargs)
    except MiddlewareError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))


# ===========================================================================
# 资源上传 / 查询（定义在 /{instance_id} 之前）
# ===========================================================================


@router.post("/resources")
async def upload_resource(
    type: str = Form(..., description="中间件类型（8 类之一）"),
    version: Optional[str] = Form(None, description="版本（可空，留空则按文件名自动识别，见 R2）"),
    file: UploadFile = File(..., description="安装包 tarball/二进制"),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    info = _call(middleware_service.upload_resource, type, version, file.filename or "resource", raw)
    return _envelope(info)


@router.get("/resources")
def list_resources(
    type: Optional[str] = Query(None, description="按类型过滤"),
    version: Optional[str] = Query(None, description="按版本过滤"),
    db: Session = Depends(get_db),
):
    data = _call(middleware_service.list_resources, type, version)
    return _envelope(data)


# ===========================================================================
# 部署 / 列表 / 类型 / 预检
# ===========================================================================


@router.post("/deploy")
def deploy(payload: MiddlewareCreate, db: Session = Depends(get_db)):
    insts = _call(middleware_service.deploy, db, payload)
    # 单机（server_id 模式或单目标）返回单条 dict；多目标批量返回 list，兼容旧调用契约
    if len(insts) == 1:
        return _envelope(insts[0].to_dict())
    return _envelope([i.to_dict() for i in insts])


def _list_instances(
    server_id: Optional[int] = Query(None, description="远程服务器 ID，为空则本机"),
    db: Session = Depends(get_db),
):
    insts = _call(middleware_service.list, db, server_id)
    return _envelope([i.to_dict() for i in insts])


@router.get("/")
def list_instances(
    server_id: Optional[int] = Query(None, description="远程服务器 ID，为空则本机"),
    db: Session = Depends(get_db),
):
    return _list_instances(server_id, db)


@router.get("")
def list_instances_root(
    server_id: Optional[int] = Query(None, description="远程服务器 ID，为空则本机"),
    db: Session = Depends(get_db),
):
    """兼容前端请求 /api/middleware（不带尾部斜杠）。"""
    return _list_instances(server_id, db)


@router.get("/types")
def supported_types():
    """受支持的 8 类中间件及脚本家园默认版本/端口/分类（供前端部署表单下拉）。"""
    data: List[dict] = []
    for k, v in MIDDLEWARE_META.items():
        data.append({
            "type": k,
            "label": v.get("label", k),
            "category": v["category"],
            "version": v["default_version"],
            "port": v.get("default_port"),
            "console_port": v.get("console_port"),
            "tomcat_versions": v.get("tomcat_versions"),
        })
    return _envelope(data)


@router.get("/preflight")
def preflight(
    server_id: Optional[int] = Query(None, description="远程服务器 ID，为空则本机"),
    type: Optional[str] = Query(None, description="可选：同时检查该类型资源是否已上传，并回报默认安装路径"),
    name: Optional[str] = Query(None, description="可选：实例名（用于计算多实例隔离的安装前缀/数据目录默认值）"),
    version: Optional[str] = Query(None, description="可选：资源版本"),
    port: Optional[int] = Query(None, description="可选：检查目标机该端口是否被占用"),
    db: Session = Depends(get_db),
):
    """预检目标机 systemd / 端口 / 依赖 / 资源完整性（best-effort，不阻断部署）。

    返回统一信封 {code:0, data:{systemd_available, resource_available, resource_path,
    software_path_default, data_dir_default, checks, message}}，HTTP 始终 200。
    """
    # P1-4：回报默认路径（多实例隔离前缀 / 数据目录）
    path_defaults = None
    if type and type in MIDDLEWARE_META:
        inst_name = name or "<name>"
        path_defaults = {
            "software_path_default": software_path_default(type, inst_name),
            "data_dir_default": data_dir_default(type, inst_name),
        }

    checks = []

    try:
        executor = middleware_service._resolve_executor(server_id, db)
    except MiddlewareError as e:
        return _envelope(
            data={
                "systemd_available": False,
                "resource_available": False,
                "resource_path": None,
                "software_path_default": path_defaults["software_path_default"] if path_defaults else None,
                "data_dir_default": path_defaults["data_dir_default"] if path_defaults else None,
                "checks": checks,
                "message": str(e),
            },
            message="ok",
        )

    # 1) systemd 可用性
    systemd_ok = executor.exec_sync("systemctl --version", timeout=15).get("exit_code") == 0
    checks.append({
        "name": "systemd_available",
        "ok": systemd_ok,
        "message": "systemd 可用" if systemd_ok else "目标机未检测到 systemd（systemctl 不可用）",
    })

    # 2) 端口占用
    port_ok = middleware_service._check_port_free(executor, port)
    if port is not None:
        checks.append({
            "name": "port_free",
            "ok": port_ok,
            "message": (
                f"端口 {port} 可用" if port_ok is True else
                f"端口 {port} 已被占用" if port_ok is False else
                "无法检测端口占用（目标机无 ss/netstat）"
            ),
        })

    # 3) 依赖检查
    dep_ok, dep_msg = middleware_service._check_dependency(db, type, server_id, host=None)
    if type:
        checks.append({
            "name": "dependency_ok",
            "ok": dep_ok,
            "message": dep_msg,
        })

    # 4) 资源完整性
    resource_path = None
    resource_available = False
    if type and version:
        resource_available, resource_msg = middleware_service._check_resource_integrity(type, version)
        # 局部 import，确保测试 monkeypatch backend.services.middleware_resources 模块生效
        from ..services.middleware_resources import resolve_resource_path
        resource_path = resolve_resource_path(type, version)
        checks.append({
            "name": "resource_ok",
            "ok": resource_available,
            "message": resource_msg,
        })
    elif type:
        checks.append({
            "name": "resource_ok",
            "ok": False,
            "message": "未指定版本，无法检查资源",
        })

    message = "systemd 可用" if systemd_ok else "目标机未检测到 systemd"
    if type and version:
        message += f"；资源{'已上传且完整' if resource_available else '未上传或损坏'}"

    return _envelope(
        data={
            "systemd_available": systemd_ok,
            "resource_available": resource_available,
            "resource_path": resource_path,
            "software_path_default": path_defaults["software_path_default"] if path_defaults else None,
            "data_dir_default": path_defaults["data_dir_default"] if path_defaults else None,
            "checks": checks,
            "message": message,
        },
        message="ok",
    )


# ===========================================================================
# 实例级端点（/ {instance_id} ...）
# ===========================================================================


@router.get("/{instance_id}")
def get_instance(instance_id: int, db: Session = Depends(get_db)):
    inst = _call(middleware_service.get, db, instance_id)
    return _envelope(inst.to_dict())


@router.post("/{instance_id}/start")
def start_instance(instance_id: int, db: Session = Depends(get_db)):
    inst = _call(middleware_service.start, db, instance_id)
    return _envelope(inst.to_dict())


@router.post("/{instance_id}/stop")
def stop_instance(instance_id: int, db: Session = Depends(get_db)):
    inst = _call(middleware_service.stop, db, instance_id)
    return _envelope(inst.to_dict())


@router.post("/{instance_id}/restart")
def restart_instance(instance_id: int, db: Session = Depends(get_db)):
    inst = _call(middleware_service.restart, db, instance_id)
    return _envelope(inst.to_dict())


@router.get("/{instance_id}/status")
def status_instance(instance_id: int, db: Session = Depends(get_db)):
    inst = _call(middleware_service.refresh_status, db, instance_id)
    return _envelope(inst.to_dict())


@router.get("/{instance_id}/logs")
def logs_instance(
    instance_id: int,
    tail: int = Query(200, description="日志行数"),
    db: Session = Depends(get_db),
):
    text = _call(middleware_service.get_logs, db, instance_id, tail)
    return _envelope({"logs": text})


@router.delete("/{instance_id}")
def remove_instance(instance_id: int, db: Session = Depends(get_db)):
    _call(middleware_service.remove, db, instance_id)
    return _envelope(message="已删除")
