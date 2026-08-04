"""pytest 公共夹具：隔离测试环境，避免依赖全局 config / 真实数据库。

说明：
- 必须在导入 `backend` 之前设置 OPS_ENCRYPTION_KEY（encrypted_columns 强制要求）。
- 将项目根目录加入 sys.path，使 `backend` 包可被导入（backend 为包，含 __init__.py）。
- 路由测试使用内存 SQLite（StaticPool）并通过 dependency_overrides 替换 get_db，
  与真实 config.yaml 指向的数据库完全隔离。
- 需要 docker / executor 的端点用 FakeExecutor（monkeypatch 掉 get_executor）跑通路由与
  exit_code 校验，不依赖真实 docker。
"""

import os
import sys

# 必须在导入 backend 之前设置
os.environ["OPS_ENCRYPTION_KEY"] = os.environ.get(
    "OPS_ENCRYPTION_KEY", "test-key-please-change-32bytes!!"
)
os.environ["AUTH_SECRET_KEY"] = os.environ.get(
    "AUTH_SECRET_KEY", "test-secret-change-me-32bytes-long-keys!!"
)

# 项目根目录（backend 的上级目录）加入 sys.path，使 `import backend...` 可用
_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

import pytest  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from backend.database import Base, get_db  # noqa: E402


@pytest.fixture
def db_engine():
    """隔离的内存 SQLite 引擎（每次测试函数独立）。"""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    engine.dispose()


@pytest.fixture
def client(db_engine):
    """构造仅含 middleware 路由的 FastAPI 测试应用，并注册与 main.py 一致的
    统一信封异常处理器（BUG#3 修复）：仅 /api/middleware 前缀的错误响应包裹
    {code,data,message}，其余路由保持原样不破坏既有错误结构。
    """
    from fastapi import FastAPI, HTTPException
    from fastapi.exceptions import RequestValidationError
    from fastapi.testclient import TestClient
    from backend.routes.middleware import (
        router,
        MiddlewareError,
        _mw_error_handler,
        _mw_validation_handler,
        _mw_http_handler,
    )

    app = FastAPI()
    app.include_router(router)

    # 注册统一信封异常处理器（作用域与 backend/main.py 一致）
    app.add_exception_handler(MiddlewareError, _mw_error_handler)
    app.add_exception_handler(RequestValidationError, _mw_validation_handler)
    app.add_exception_handler(HTTPException, _mw_http_handler)

    @app.get("/api")
    def read_root():
        return {"message": "智能运维管理系统 API"}

    TestSession = sessionmaker(bind=db_engine, expire_on_commit=False)

    def _override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db

    with TestClient(app) as c:
        yield c


class FakeExecutor:
    """mock executor：exec_sync 默认 exit_code=0；写文件/删除均空操作成功。"""

    def __init__(self, exit_code=0, stdout="", stderr=""):
        self._exit = exit_code
        self._stdout = stdout
        self._stderr = stderr

    def exec_sync(self, cmd, timeout=30, cwd=None, use_sudo=True, retries=1):
        # 容器状态轮询：返回 running，避免 deploy 长时间阻塞
        if "ps" in cmd:
            return {
                "stdout": '[{"State":"running","ID":"container-abc-123"}]',
                "stderr": "",
                "exit_code": 0,
            }
        return {"stdout": self._stdout, "stderr": self._stderr, "exit_code": self._exit}

    def write_file(self, path, content):
        return True

    def remove(self, path):
        return True

    def is_remote(self):
        return False


@pytest.fixture
def fake_executor_ok(monkeypatch):
    """monkeypatch get_executor -> 返回 exit_code=0 的伪 executor。"""

    def _factory(server_id=None, db=None):
        return FakeExecutor(exit_code=0)

    monkeypatch.setattr("backend.services.middleware_service.get_executor", _factory)


@pytest.fixture
def fake_executor_fail(monkeypatch):
    """monkeypatch get_executor -> 返回 exit_code=1 的伪 executor（验证 BUG#7）。"""

    def _factory(server_id=None, db=None):
        return FakeExecutor(exit_code=1, stderr="command failed: simulated")

    monkeypatch.setattr("backend.services.middleware_service.get_executor", _factory)
