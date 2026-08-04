import os
import sys

# P0-6：启动守卫。若目标端口已被其他进程占用，则拒绝重复启动，避免多个 uvicorn
# 实例竞争同一端口导致请求随机路由到旧代码/崩溃实例。
import psutil
import socket


def _check_port_not_in_use(port: int) -> bool:
    """检查本机 port 是否已被非当前进程占用。"""
    current_pid = os.getpid()
    for conn in psutil.net_connections(kind="inet"):
        if conn.status == "LISTEN" and conn.laddr and conn.laddr.port == port:
            owner_pid = conn.pid
            if owner_pid and owner_pid != current_pid:
                try:
                    proc = psutil.Process(owner_pid)
                    cmd = " ".join(proc.cmdline() or [])
                except Exception:
                    cmd = "unknown"
                print(
                    f"[FATAL] 端口 {port} 已被进程 {owner_pid} ({cmd}) 占用，"
                    f"请停止已有实例后再启动。",
                    file=sys.stderr,
                )
                return False
    return True


_PORT = int(os.environ.get("PORT", "8000"))
if not _check_port_not_in_use(_PORT):
    sys.exit(1)

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.exceptions import RequestValidationError
from starlette.middleware.gzip import GZipMiddleware
from .database import engine, Base, migrate_db
from .routes import backup, services, deployments, ports, packaging, system, ai, scripts, patrol, servers, proxy, auth, security, middleware, rules
from .auth import auth_middleware
from .routes.middleware import (
    MiddlewareError,
    _mw_error_handler,
    _mw_validation_handler,
    _mw_http_handler,
)

# 中间件安装包资源根目录（前端上传落盘处；可经 env MIDDLEWARE_RESOURCE_ROOT 覆盖）
from .services.middleware_resources import RESOURCE_ROOT
os.makedirs(RESOURCE_ROOT, exist_ok=True)

# Create database tables and light migrations
Base.metadata.create_all(bind=engine)
migrate_db()

app = FastAPI(title="智能运维管理系统 API", version="2.0.0")

app.add_middleware(GZipMiddleware, minimum_size=500)

# CORS：当前为内部运维工具，临时全开以便前端联调。
# BUG #5：生产环境应收敛为具体前端源（allow_origins 限定域名），
# 并保持 allow_credentials 与 allow_origins 不冲突。
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.middleware("http")(auth_middleware)

app.include_router(auth.router)
app.include_router(services.router)
app.include_router(deployments.router)
app.include_router(ports.router)
app.include_router(packaging.router)
app.include_router(system.router)
app.include_router(ai.router)
app.include_router(rules.router)
app.include_router(scripts.router)
app.include_router(patrol.router)
app.include_router(servers.router)
app.include_router(proxy.router)
app.include_router(security.router)
app.include_router(backup.router)
app.include_router(middleware.router)

# BUG#3：middleware 路由的失败响应统一信封 {code,data,message}。
# 注册为全局异常处理器，但仅在请求路径以 /api/middleware 开头时才包裹信封，
# 其余路由仍原样返回 FastAPI 默认 {"detail": ...}，不破坏既有错误格式。
app.add_exception_handler(MiddlewareError, _mw_error_handler)
app.add_exception_handler(RequestValidationError, _mw_validation_handler)
app.add_exception_handler(HTTPException, _mw_http_handler)


@app.on_event("startup")
async def startup_event():
    from .routes.patrol import start_patrol_scheduler
    from .routes.backup import start_backup_scheduler
    start_backup_scheduler()
    start_patrol_scheduler()
    from .routes.proxy import init_proxy
    init_proxy()
    from .routes.servers import start_monitor_loop
    start_monitor_loop()
    import asyncio
    async def _cleanup_loop():
        while True:
            await asyncio.sleep(120)
            try:
                from .utils.executor import cleanup_executors
                cleanup_executors(300)
            except Exception:
                pass
    asyncio.create_task(_cleanup_loop())


@app.on_event("shutdown")
async def shutdown_event():
    from .routes.proxy import shutdown_proxy
    await shutdown_proxy()
    from .utils.security import _flush_audit_buffer
    _flush_audit_buffer()

# Serve the static files from the built React app
dist_path = os.path.join(os.path.dirname(__file__), "..", "web-ui", "dist")

@app.get("/api")
def read_root():
    return {"message": "智能运维管理系统 API"}

if os.path.exists(dist_path):
    from starlette.staticfiles import StaticFiles as _SM
    from starlette.types import Receive, Scope, Send

    class CachedStaticFiles(_SM):
        async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
            async def _send(message):
                if message["type"] == "http.response.start":
                    headers = list(message.get("headers", []))
                    headers.append((b"cache-control", b"public, max-age=86400"))
                    message["headers"] = headers
                await send(message)
            await super().__call__(scope, receive, _send)

    app.mount("/assets", CachedStaticFiles(directory=os.path.join(dist_path, "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API route not found")
        from starlette.responses import FileResponse as _FR
        resp = _FR(os.path.join(dist_path, "index.html"))
        resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        resp.headers["Pragma"] = "no-cache"
        resp.headers["Expires"] = "0"
        return resp
