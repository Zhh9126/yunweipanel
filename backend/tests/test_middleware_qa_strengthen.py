"""QA 独立补强测试（第三轮回归）—— 严把关。

仅在既有 43 例基础上，针对本轮「宿主机原生部署」重构的关键行为做*更严格*断言：
- A. 8 类 build_install_script 真实生成关键命令（编译/解压/移动/安装）
- B. service 型 build_systemd_unit 的 ExecStart 命中正确二进制；runtime 型返回 None
- C. build_runtime_probe 对 jdk/nodejs/python 返回正确探测命令（带 prefix）
- D. resolve_resource_path 缺资源返回 None；save_resource 后 glob 命中
- E. preflight 真正检测 systemctl --version（而非 docker）；resource 走正确的模块引用
- F. executor.put_file 在 LocalExecutor 下真实拷贝成功
- G. tomcat 无 JDK -> 400；extra_config.jdk_home 指定 -> 部署成功（jdk_home 分支）

注意：安装脚本与 systemd unit 各自承担不同命令（如 redis-server / mongod --config /
minio server / catalina.sh run 在 unit 内，不在 install 脚本内），断言据此分别校验。
"""

import os
import uuid
from types import SimpleNamespace

import pytest

from backend.constants.middleware_meta import (
    MIDDLEWARE_META,
    SUPPORTED_TYPES,
    is_service_type,
)
from backend.services.middleware_templates import (
    build_install_script,
    build_systemd_unit,
    build_runtime_probe,
    install_prefix,
)
from backend.models import MiddlewareInstance


PREFIX = "/opt/service-panel/middleware"


def _inst(mtype, name="qa", extra=None):
    meta = MIDDLEWARE_META[mtype]
    return SimpleNamespace(
        name=f"{mtype}-{name}",
        version=meta["default_version"],
        port=meta.get("default_port"),
        console_port=meta.get("console_port"),
        extra_config=extra or {},
    )


def _script(mtype, extra=None):
    inst = _inst(mtype, extra=extra)
    prefix = install_prefix(mtype, inst.name)
    return build_install_script(
        mtype, inst, f"/tmp/{mtype}-res", prefix, f"{prefix}/_build", f"{prefix}/data"
    )


def _unit(mtype, extra=None, jdk_home=None):
    inst = _inst(mtype, extra=extra)
    prefix = install_prefix(mtype, inst.name)
    return build_systemd_unit(mtype, inst, prefix, f"{prefix}/data", jdk_home=jdk_home)


# --------------------------------------------------------------------------- #
# A. 8 类安装脚本关键命令
# --------------------------------------------------------------------------- #
def test_a_nginx_install_script():
    s = _script("nginx")
    assert "./configure --prefix=" in s, "nginx 缺少 ./configure --prefix="
    assert "make install" in s, "nginx 缺少 make install"


def test_a_redis_install_script():
    s = _script("redis")
    assert "make MALLOC=libc" in s, "redis 缺少 make MALLOC=libc"
    assert "requirepass" in s, "redis 缺少 requirepass"


def test_a_mongo_install_script():
    s = _script("mongo")
    assert "mongodb-linux-x86_64-" in s, "mongo 缺少 mongodb 目录查找"
    assert "tar -zxf" in s, "mongo 缺少解压"


def test_a_minio_install_script():
    s = _script("minio")
    assert "install -m 0755" in s, "minio 缺少 install 二进制"
    assert 'bin/minio' in s, "minio 未安装到 bin/minio"


def test_a_tomcat_install_script():
    s = _script("tomcat")
    assert "apache-tomcat-" in s, "tomcat 缺少 apache-tomcat 目录查找"
    assert "tar -zxf" in s, "tomcat 缺少解压"


def test_a_jdk_install_script():
    s = _script("jdk")
    assert "tar -zxf" in s, "jdk 缺少解压"
    assert 'mv "$D"' in s, "jdk 缺少移动到 home"


def test_a_nodejs_install_script():
    s = _script("nodejs")
    assert "tar -xvf" in s, "nodejs 缺少 tar -xvf"
    assert 'mv "$D"' in s, "nodejs 缺少移动到 home"


def test_a_python_install_script():
    s = _script("python")
    assert "./configure" in s, "python 缺少 ./configure"
    assert "--enable-optimizations" in s, "python 缺少 --enable-optimizations"
    assert "make install" in s, "python 缺少 make install"


# --------------------------------------------------------------------------- #
# B. systemd 单元 ExecStart 命中正确二进制；runtime 返回 None
# --------------------------------------------------------------------------- #
def test_b_service_unit_structure():
    for mtype in SUPPORTED_TYPES:
        if not is_service_type(mtype):
            continue
        u = _unit(mtype)
        assert u is not None, f"{mtype} 未生成单元"
        assert "[Unit]" in u and "[Service]" in u and "[Install]" in u
        assert "ExecStart=" in u
        assert "Type=simple" in u
        assert "Restart=on-failure" in u


def test_b_nginx_unit_execstart():
    u = _unit("nginx")
    assert "sbin/nginx" in u and "daemon off" in u


def test_b_redis_unit_execstart():
    u = _unit("redis")
    assert "redis-server" in u and "redis.conf" in u


def test_b_mongo_unit_execstart():
    u = _unit("mongo")
    assert "mongod --config" in u


def test_b_minio_unit_execstart():
    u = _unit("minio")
    assert "minio server" in u
    assert "MINIO_ROOT_USER" in u and "MINIO_ROOT_PASSWORD" in u


def test_b_tomcat_unit_execstart_and_java_home():
    u = _unit("tomcat", jdk_home="/opt/service-panel/middleware/jdk-qa/home")
    assert "catalina.sh run" in u
    assert 'Environment="JAVA_HOME=/opt/service-panel/middleware/jdk-qa/home"' in u


def test_b_runtime_unit_is_none():
    for mtype in ("jdk", "nodejs", "python"):
        assert build_systemd_unit(mtype, _inst(mtype), PREFIX, f"{PREFIX}/data") is None, \
            f"{mtype} runtime 型应返回 None 单元"


# --------------------------------------------------------------------------- #
# C. runtime 探测命令
# --------------------------------------------------------------------------- #
def test_c_runtime_probes():
    prefix = f"{PREFIX}/jdk-qa"
    assert build_runtime_probe("jdk", prefix) == f"{prefix}/bin/java -version"
    assert build_runtime_probe("nodejs", prefix) == f"{prefix}/bin/node -v"
    assert build_runtime_probe("python", prefix) == f"{prefix}/bin/python3 --version"


# --------------------------------------------------------------------------- #
# D. 资源解析：缺资源 -> None；save 后 glob 命中
# --------------------------------------------------------------------------- #
def test_d_resource_missing_then_resolved(tmp_path, monkeypatch):
    import backend.services.middleware_resources as res_mod
    monkeypatch.setattr(res_mod, "RESOURCE_ROOT", str(tmp_path))
    from backend.services.middleware_resources import save_resource, resolve_resource_path

    # 未上传 -> None
    assert resolve_resource_path("nginx", "1.22.0") is None

    # 上传后 -> 命中（路径 = <root>/<type>/<version>/<filename>）
    saved = save_resource("nginx", "1.22.0", "nginx-1.22.0.tar.gz", b"fake-tar")
    assert saved == os.path.join(str(tmp_path), "nginx", "1.22.0", "nginx-1.22.0.tar.gz")
    assert os.path.exists(saved)
    assert resolve_resource_path("nginx", "1.22.0") == saved


# --------------------------------------------------------------------------- #
# E. preflight：检测 systemctl --version（非 docker）；resource 走正确模块引用
# --------------------------------------------------------------------------- #
class _RecordingExecutor:
    def __init__(self):
        self.calls = []

    def exec_sync(self, cmd, timeout=30, cwd=None, use_sudo=True, retries=1):
        self.calls.append(cmd)
        return {"stdout": "", "stderr": "", "exit_code": 0}

    def write_file(self, path, content):
        return True

    def remove(self, path):
        return True

    def is_remote(self):
        return False


def test_e_preflight_checks_systemctl_not_docker(client, db_engine, monkeypatch):
    rec = _RecordingExecutor()
    monkeypatch.setattr(
        "backend.services.middleware_service.get_executor", lambda *a, **k: rec
    )
    r = client.get("/api/middleware/preflight")
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["systemd_available"] is True
    # 必须检测 systemctl --version
    assert any("systemctl --version" in c for c in rec.calls), rec.calls
    # 绝不能检测 docker
    assert not any("docker" in c.lower() for c in rec.calls), rec.calls


def test_e_preflight_resource_uses_correct_module(client, fake_executor_ok, monkeypatch):
    # 路由 preflight 内为 `from ..services.middleware_resources import resolve_resource_path`，
    # 因此必须 patch backend.services.middleware_resources 模块（而非 middleware_service 的属性）。
    import backend.services.middleware_resources as res_mod
    monkeypatch.setattr(
        res_mod, "resolve_resource_path",
        lambda t, v: f"/tmp/fake-{t}-{v}.tar.gz" if t == "redis" else None,
    )
    r = client.get("/api/middleware/preflight?type=redis&version=6.2.6")
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["systemd_available"] is True
    assert data["resource_available"] is True
    assert data["resource_path"] == "/tmp/fake-redis-6.2.6.tar.gz"


# --------------------------------------------------------------------------- #
# F. executor.put_file（LocalExecutor 真实拷贝）
# --------------------------------------------------------------------------- #
def test_f_local_executor_put_file_copies(tmp_path):
    from backend.utils.executor import LocalExecutor
    ex = LocalExecutor()
    local = os.path.join(str(tmp_path), "src.bin")
    with open(local, "wb") as f:
        f.write(b"hello-sp-qa")
    remote = os.path.join(str(tmp_path), "nested", "dst.bin")
    ok = ex.put_file(remote, local)
    assert ok is True
    assert os.path.exists(remote)
    with open(remote, "rb") as f:
        assert f.read() == b"hello-sp-qa"


# --------------------------------------------------------------------------- #
# G. tomcat JDK 解析分支
# --------------------------------------------------------------------------- #
def _make_instance(db_engine, **kwargs):
    from sqlalchemy.orm import sessionmaker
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


def test_g_tomcat_requires_jdk_returns_400(client, fake_executor_ok, monkeypatch):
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


def test_g_tomcat_with_jdk_home_deploys_ok(client, fake_executor_ok, db_engine, monkeypatch):
    import backend.services.middleware_service as svc_mod
    monkeypatch.setattr(
        svc_mod, "resolve_resource_path",
        lambda type_, version: f"/tmp/fake-{type_}-{version}.tar.gz",
    )
    name = f"qa-{uuid.uuid4().hex[:8]}"
    r = client.post(
        "/api/middleware/deploy",
        json={
            "type": "tomcat",
            "name": name,
            "server_id": None,
            "extra_config": {"jdk_home": "/opt/service-panel/middleware/jdk-qa/home"},
        },
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["code"] == 0
    assert body["data"]["category"] == "service"
    # service 型应生成单元文件并落库 unit_file_path
    assert body["data"]["unit_file_path"] is not None
