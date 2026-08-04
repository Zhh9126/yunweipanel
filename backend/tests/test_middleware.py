"""中间件模块后端测试（pytest）—— 原生部署（host-native，无 docker）。

覆盖：
- T-A: build_install_script 对 8 类生成合规 bash（含关键标记）
- T-B: GET /api/middleware 响应信封 {code,data,message}
- T-E: GET /api 根路径 UTF-8 无乱码
- T-C: POST /api/middleware/deploy 参数校验（缺必填 422；非法 type 边界层 422）
- T-D: deploy 传入不存在的 server_id -> 404
- 缺陷#1（BUG#3）: 失败响应统一信封 {code,data:null,message}
- 缺陷#3: 非法 type 在边界层（Pydantic Enum）即被 422 拒绝
- 缺陷#4: GET /api/middleware/types 返回 8 种类型 + 默认版本/端口/分类
- mock executor 跑通 deploy（需先 monkeypatch 资源解析）/ start/stop/restart/logs/status/delete
- runtime 型部署后状态走版本探测
"""

import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy.orm import sessionmaker

from backend.models import MiddlewareInstance
from backend.services.middleware_templates import build_install_script, build_systemd_unit
from backend.constants.middleware_meta import MIDDLEWARE_META, SUPPORTED_TYPES


# --------------------------------------------------------------------------- #
# 工具
# --------------------------------------------------------------------------- #
def _make_instance(db_engine, **kwargs):
    """在测试库插入一条 MiddlewareInstance，返回其 id。"""
    s = sessionmaker(bind=db_engine, expire_on_commit=False)()
    inst = MiddlewareInstance(
        server_id=kwargs.get("server_id"),
        type=kwargs.get("type", "nginx"),
        name=kwargs.get("name", f"qa-{uuid.uuid4().hex[:10]}"),
        version=kwargs.get("version", "1.22.0"),
        category=kwargs.get("category", "service"),
        port=kwargs.get("port", 80),
        console_port=kwargs.get("console_port"),
        data_dir=kwargs.get("data_dir", "/opt/service-panel/middleware/qa"),
        status=kwargs.get("status", "running"),
        install_prefix=kwargs.get("install_prefix", "/opt/service-panel/middleware/qa"),
        unit_file_path=kwargs.get("unit_file_path"),
        resource_path=kwargs.get("resource_path"),
        extra_config=kwargs.get("extra_config", {}),
    )
    s.add(inst)
    s.commit()
    s.refresh(inst)
    iid = inst.id
    s.close()
    return iid


def _fake_inst(type_, name=None, port=None, console_port=None):
    meta = MIDDLEWARE_META[type_]
    return SimpleNamespace(
        name=name or f"qa-{type_}",
        version=meta["default_version"],
        port=port if port is not None else meta.get("default_port"),
        console_port=console_port if console_port is not None else meta.get("console_port"),
        extra_config={},
    )


# --------------------------------------------------------------------------- #
# T-A: 安装脚本生成（8 类）
# --------------------------------------------------------------------------- #
@pytest.mark.parametrize("mtype", list(SUPPORTED_TYPES))
def test_build_install_script(mtype):
    inst = _fake_inst(mtype)
    prefix = f"/opt/service-panel/middleware/{mtype}-qa"
    script = build_install_script(
        mtype, inst, f"/tmp/{mtype}-res", prefix, f"{prefix}/_build", f"{prefix}/data"
    )
    assert isinstance(script, str) and script.strip(), f"{mtype} 脚本为空"
    assert "set -e" in script
    # 类型专属标记
    if mtype == "nginx":
        assert "./configure" in script and "--with-http_ssl_module" in script
    elif mtype == "redis":
        assert "make MALLOC=libc" in script and "requirepass" in script
    elif mtype == "mongo":
        assert "mongodb-linux-x86_64-" in script and "mongod" in script
    elif mtype == "minio":
        assert "install -m 0755" in script and "minio" in script
    elif mtype == "tomcat":
        assert "apache-tomcat-" in script
    elif mtype == "jdk":
        assert "java" in script
    elif mtype == "nodejs":
        assert "node-" in script and "npm" in script
    elif mtype == "python":
        assert "./configure" in script and "make install" in script


@pytest.mark.parametrize("mtype", list(SUPPORTED_TYPES))
def test_build_systemd_or_probe(mtype):
    inst = _fake_inst(mtype)
    prefix = f"/opt/service-panel/middleware/{mtype}-qa"
    if MIDDLEWARE_META[mtype]["category"] == "service":
        unit = build_systemd_unit(mtype, inst, prefix, f"{prefix}/data")
        assert unit and "ExecStart=" in unit and "[Install]" in unit
        # 特定类型关键 ExecStart
        if mtype == "minio":
            assert "MINIO_ROOT_USER" in unit
        if mtype == "tomcat":
            assert "JAVA_HOME" in unit
    else:
        from backend.services.middleware_templates import build_runtime_probe
        probe = build_runtime_probe(mtype, prefix)
        assert probe


# --------------------------------------------------------------------------- #
# T-B: 响应信封
# --------------------------------------------------------------------------- #
def test_list_envelope(client):
    resp = client.get("/api/middleware")
    assert resp.status_code == 200
    body = resp.json()
    assert {"code", "data", "message"}.issubset(body.keys())
    assert body["code"] == 0
    assert isinstance(body["data"], list)


# --------------------------------------------------------------------------- #
# T-E: 根路径 UTF-8 无乱码（BUG#1 修复）
# --------------------------------------------------------------------------- #
def test_root_utf8(client):
    resp = client.get("/api")
    assert resp.status_code == 200
    body = resp.json()
    assert "智能运维管理系统" in body["message"]


# --------------------------------------------------------------------------- #
# T-C: 参数校验
# --------------------------------------------------------------------------- #
def test_deploy_missing_fields_returns_422(client):
    r1 = client.post("/api/middleware/deploy", json={"type": "nginx"})
    assert r1.status_code == 422
    r2 = client.post("/api/middleware/deploy", json={"name": "qa-x"})
    assert r2.status_code == 422


def test_deploy_invalid_type_returns_422(client):
    """缺陷#3 修复：非法 type 在边界层（Pydantic Enum MiddlewareType）即被 422 拒绝。"""
    r = client.post(
        "/api/middleware/deploy",
        json={"type": "mysql", "name": f"qa-{uuid.uuid4().hex[:8]}"},
    )
    assert r.status_code == 422
    body = r.json()
    assert "code" in body and body["code"] != 0
    assert "message" in body


# --------------------------------------------------------------------------- #
# T-D: server_id 校验
# --------------------------------------------------------------------------- #
def test_deploy_nonexistent_server_id_returns_404(client):
    r = client.post(
        "/api/middleware/deploy",
        json={"type": "nginx", "name": f"qa-{uuid.uuid4().hex[:8]}", "server_id": 99999},
    )
    assert r.status_code == 404


# --------------------------------------------------------------------------- #
# 缺陷#1（BUG#3）: 失败响应统一信封
# --------------------------------------------------------------------------- #
def test_error_response_uses_envelope(client):
    r = client.post(
        "/api/middleware/deploy",
        json={"type": "nginx", "name": f"qa-{uuid.uuid4().hex[:8]}", "server_id": 99999},
    )
    assert r.status_code == 404
    body = r.json()
    assert {"code", "message", "data"}.issubset(body.keys())
    assert body["code"] != 0
    assert body["data"] is None


# --------------------------------------------------------------------------- #
# 部署成功（mock executor，需 monkeypatch 资源解析）
# --------------------------------------------------------------------------- #
def test_deploy_success_mock(client, fake_executor_ok, db_engine, monkeypatch):
    import backend.services.middleware_service as svc_mod
    monkeypatch.setattr(
        svc_mod, "resolve_resource_path",
        lambda type_, version: f"/tmp/fake-{type_}-{version}.tar.gz",
    )
    name = f"qa-{uuid.uuid4().hex[:8]}"
    r = client.post("/api/middleware/deploy", json={"type": "nginx", "name": name, "server_id": None})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["code"] == 0
    assert body["data"]["type"] == "nginx"
    assert body["data"]["name"] == name
    assert body["data"]["status"] == "running"
    assert body["data"]["category"] == "service"


def test_deploy_without_resource_returns_400(client, fake_executor_ok, monkeypatch):
    """未上传安装包时，deploy 应返回 400 提示先上传。"""
    import backend.services.middleware_service as svc_mod
    monkeypatch.setattr(svc_mod, "resolve_resource_path", lambda type_, version: None)
    name = f"qa-{uuid.uuid4().hex[:8]}"
    r = client.post("/api/middleware/deploy", json={"type": "redis", "name": name})
    assert r.status_code == 400
    assert "上传" in r.json()["message"]


# --------------------------------------------------------------------------- #
# runtime 型部署 + 版本探测
# --------------------------------------------------------------------------- #
def test_deploy_runtime_probe(client, fake_executor_ok, db_engine, monkeypatch):
    import backend.services.middleware_service as svc_mod
    monkeypatch.setattr(
        svc_mod, "resolve_resource_path",
        lambda type_, version: f"/tmp/fake-{type_}-{version}.tar.gz",
    )
    name = f"qa-{uuid.uuid4().hex[:8]}"
    r = client.post("/api/middleware/deploy", json={"type": "jdk", "name": name, "server_id": None})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["code"] == 0
    assert body["data"]["category"] == "runtime"
    # runtime 型无 unit_file_path
    assert body["data"]["unit_file_path"] is None
    # FakeExecutor 探针 exit 0 -> running
    assert body["data"]["status"] == "running"


# --------------------------------------------------------------------------- #
# 生命周期 start/stop/restart（mock executor）
# --------------------------------------------------------------------------- #
def test_lifecycle_start_stop_restart_ok(client, fake_executor_ok, db_engine):
    iid = _make_instance(db_engine, type="nginx", name=f"qa-{uuid.uuid4().hex[:8]}", status="running")
    for action in ("start", "stop", "restart"):
        r = client.post(f"/api/middleware/{iid}/{action}")
        assert r.status_code == 200, action
        assert r.json()["code"] == 0, action


def test_lifecycle_runtime_unsupported(client, fake_executor_ok, db_engine):
    """runtime 型调用启停应 400（无守护进程）。"""
    iid = _make_instance(
        db_engine, type="jdk", category="runtime", name=f"qa-{uuid.uuid4().hex[:8]}",
        port=None, status="running",
    )
    for action in ("start", "stop", "restart"):
        r = client.post(f"/api/middleware/{iid}/{action}")
        assert r.status_code == 400, f"{action} 应返回 400"


def test_lifecycle_exit_code_nonzero_returns_400(client, fake_executor_fail, db_engine):
    """BUG#7 修复：executor 返回非零 exit_code 必须返回错误，而非静默成功。"""
    iid = _make_instance(db_engine, type="nginx", name=f"qa-{uuid.uuid4().hex[:8]}", status="running")
    for action in ("start", "stop", "restart"):
        r = client.post(f"/api/middleware/{iid}/{action}")
        assert r.status_code == 400, f"{action} 应返回 400（exit_code 非零），实际 {r.status_code}"


# --------------------------------------------------------------------------- #
# 日志 / 状态 / 删除
# --------------------------------------------------------------------------- #
def test_logs_ok(client, fake_executor_ok, db_engine):
    iid = _make_instance(db_engine, type="nginx", name=f"qa-{uuid.uuid4().hex[:8]}")
    r = client.get(f"/api/middleware/{iid}/logs?tail=200")
    assert r.status_code == 200
    body = r.json()
    assert body["code"] == 0
    assert "logs" in body["data"]


def test_status_get_ok(client, fake_executor_ok, db_engine):
    """缺陷#2 验证（后端侧）：状态端点仅支持 GET，返回 200（非 405）。"""
    iid = _make_instance(db_engine, type="nginx", name=f"qa-{uuid.uuid4().hex[:8]}", status="running")
    r = client.get(f"/api/middleware/{iid}/status")
    assert r.status_code == 200
    assert r.json()["code"] == 0


def test_delete_ok(client, fake_executor_ok, db_engine):
    iid = _make_instance(db_engine, type="nginx", name=f"qa-{uuid.uuid4().hex[:8]}", status="running")
    r = client.delete(f"/api/middleware/{iid}")
    assert r.status_code == 200
    assert r.json()["code"] == 0
    r2 = client.get(f"/api/middleware/{iid}")
    assert r2.status_code == 404


# --------------------------------------------------------------------------- #
# 缺陷#4: GET /api/middleware/types 返回 8 类 + 默认版本/端口/分类
# --------------------------------------------------------------------------- #
def test_types_endpoint(client):
    r = client.get("/api/middleware/types")
    assert r.status_code == 200
    body = r.json()
    assert body["code"] == 0
    data = body["data"]
    assert isinstance(data, list)
    assert len(data) == 8
    types = {item["type"] for item in data}
    assert types == set(SUPPORTED_TYPES)
    for item in data:
        assert "version" in item and item["version"]
        assert "category" in item and item["category"] in ("service", "runtime")
