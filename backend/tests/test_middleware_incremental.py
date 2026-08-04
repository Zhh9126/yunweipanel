"""增量深入回归（第二轮）：覆盖本轮工程师原生部署改动。

- B1: 安装脚本类型专属标记（minio 控制台端口 / tomcat 端口替换 / mongo auth）
- B2: preflight 端点（统一信封，systemd 可用/不可用均 HTTP 200；server_id 查询不 500）
- B3: 资源上传 / 查询端点（POST /resources 落盘，GET /resources 过滤）
- B4: tomcat 无 JDK 时部署应 400
- B5: verify_middleware_deploy.py --dry 对 8 类均 EXIT 0

复用 conftest 的 client / db_engine / fake_executor_ok / fake_executor_fail 夹具。
"""

import uuid

import pytest
from sqlalchemy.orm import sessionmaker

from backend.models import MiddlewareInstance
from backend.services.middleware_templates import (
    build_install_script,
    build_systemd_unit,
)
from backend.constants.middleware_meta import SUPPORTED_TYPES, MIDDLEWARE_META


# --------------------------------------------------------------------------- #
# 工具
# --------------------------------------------------------------------------- #
def _make_instance(db_engine, **kwargs):
    Session = sessionmaker(bind=db_engine, expire_on_commit=False)
    s = Session()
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


# --------------------------------------------------------------------------- #
# B1: 安装脚本类型专属标记
# --------------------------------------------------------------------------- #
def _script(mtype, **kw):
    from types import SimpleNamespace
    meta = MIDDLEWARE_META[mtype]
    inst = SimpleNamespace(
        name=kw.get("name", "qa"),
        version=meta["default_version"],
        port=kw.get("port", meta.get("default_port")),
        console_port=kw.get("console_port", meta.get("console_port")),
        extra_config=kw.get("extra_config", {}),
    )
    prefix = f"/opt/service-panel/middleware/{mtype}-qa"
    return build_install_script(mtype, inst, f"/tmp/{mtype}-res", prefix, f"{prefix}/_build", f"{prefix}/data")


def test_b1_minio_console_port():
    s = _script("minio")
    assert "--console-address \":9001\"" in s
    assert "MINIO_ROOT_USER" in build_systemd_unit(
        "minio",
        _minio_inst(),
        "/opt/service-panel/middleware/minio-qa",
        "/opt/service-panel/middleware/minio-qa/data",
    )


def _minio_inst():
    from types import SimpleNamespace
    return SimpleNamespace(name="qa", port=9000, console_port=9001, extra_config={})


def test_b1_tomcat_port_replace():
    s = _script("tomcat", port=9090)
    assert 'Connector port="9090"' in s


def test_b1_mongo_auth_optional():
    # 无账号时不开启 auth
    s_no = _script("mongo")
    assert "auth=true" not in s_no
    # 提供账号时开启 auth
    s_yes = _script("mongo", extra_config={"mongo_username": "root", "mongo_password": "secret"})
    assert "auth=true" in s_yes


def test_b1_nginx_ssl_module():
    s = _script("nginx")
    assert "--with-http_ssl_module" in s
    assert "--with-http_stub_status_module" in s


# --------------------------------------------------------------------------- #
# B2: preflight 端点（统一信封，systemd 可用/不可用均 HTTP 200）
# --------------------------------------------------------------------------- #
def test_b2_preflight_systemd_available(client, fake_executor_ok):
    r = client.get("/api/middleware/preflight")
    assert r.status_code == 200
    body = r.json()
    assert body["code"] == 0
    data = body["data"]
    assert data["systemd_available"] is True
    assert "message" in data


def test_b2_preflight_systemd_unavailable(client, fake_executor_fail):
    r = client.get("/api/middleware/preflight")
    assert r.status_code == 200
    body = r.json()
    assert body["code"] == 0
    assert body["data"]["systemd_available"] is False


def test_b2_preflight_with_server_id_query(client, fake_executor_ok):
    """preflight 支持可选 server_id query（本沙箱无真实远程服务器，仅验证不 500）。"""
    r = client.get("/api/middleware/preflight?server_id=1")
    assert r.status_code == 200
    assert r.json()["code"] == 0


def test_b2_preflight_with_resource_check(client, fake_executor_ok, monkeypatch):
    # 路由 preflight 直接 import backend.services.middleware_resources.resolve_resource_path，
    # 因此必须 patch 该模块而非 middleware_service 模块的属性。
    import backend.services.middleware_resources as res_mod
    monkeypatch.setattr(
        res_mod, "resolve_resource_path",
        lambda type_, version: f"/tmp/fake-{type_}-{version}.tar.gz" if type_ == "redis" else None,
    )
    r = client.get("/api/middleware/preflight?type=redis&version=6.2.6")
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["systemd_available"] is True
    assert data["resource_available"] is True
    assert data["resource_path"]


# --------------------------------------------------------------------------- #
# B3: 资源上传 / 查询端点
# --------------------------------------------------------------------------- #
def test_b3_resource_upload_and_list(client):
    files = {"file": ("nginx-1.22.0.tar.gz", b"fake-tarball-bytes", "application/gzip")}
    r = client.post(
        "/api/middleware/resources",
        files=files,
        data={"type": "nginx", "version": "1.22.0"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["code"] == 0
    assert body["data"]["filename"] == "nginx-1.22.0.tar.gz"
    assert body["data"]["size"] == len(b"fake-tarball-bytes")

    # 列表查询（按类型+版本过滤）
    r2 = client.get("/api/middleware/resources?type=nginx&version=1.22.0")
    assert r2.status_code == 200
    data = r2.json()["data"]
    assert any(d["filename"] == "nginx-1.22.0.tar.gz" for d in data)


# --------------------------------------------------------------------------- #
# B4: tomcat 无 JDK 时部署应 400
# --------------------------------------------------------------------------- #
def test_b4_tomcat_requires_jdk(client, fake_executor_ok, monkeypatch):
    import backend.services.middleware_service as svc_mod
    monkeypatch.setattr(
        svc_mod, "resolve_resource_path",
        lambda type_, version: f"/tmp/fake-{type_}-{version}.tar.gz",
    )
    name = f"qa-{uuid.uuid4().hex[:8]}"
    r = client.post(
        "/api/middleware/deploy",
        json={"type": "tomcat", "name": name, "server_id": None},
    )
    assert r.status_code == 400
    assert "JDK" in r.json()["message"]


# --------------------------------------------------------------------------- #
# B5: verify_middleware_deploy.py --dry 对 8 类均 EXIT 0
# --------------------------------------------------------------------------- #
def test_b5_verify_dry_all_types():
    from backend.scripts.verify_middleware_deploy import _run_dry
    for t in SUPPORTED_TYPES:
        code = _run_dry(t, MIDDLEWARE_META[t]["default_version"])
        assert code == 0, f"verify --dry {t} 应返回 0，实际 {code}"
