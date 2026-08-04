"""service-panel 续作修复（T01-T05）回归测试 —— QA 严过关。

覆盖 PRD/架构文档中 7 类修复的核心点（6/7 浅色 UI 前端已 npm build 通过，不在后端测试范围）：
  - scan-host 优雅降级：扫描抛异常/返回空时 POST /api/services/scan-host 不返回 500。
  - backup_entries 校验：空列表触发「请先选择要备份的文件/目录」；非空不触发。
  - middleware 编码：decode_bytes 正确解码 UTF-8，无效字节不抛异常。
  - patrol 守卫：patrol 模块可导入；_patrol_service 已定义且签名正确；
    AI 不可用时不再因未定义 service 变量而 500。
  - llm_client 工厂：按 ai_mode 返回本地/远程客户端且 endpoint 正确；未启用抛 403。

测试策略（务必 mock 网络/SSH，不真连主机）：
  - scan-host 走 FastAPI TestClient 真实 HTTP 路径，monkeypatch backend 内部 scan_host 抛异常/返空，
    断言端点返回 200（reachable=False / 正常结构），而非未捕获 500。
  - backup / patrol / llm_client 走函数级单元测试，fake db 与 mock 远程调用，零真实副作用。
  - encoding 为纯函数单测。

运行：.\.venv\Scripts\python.exe -m pytest tests/test_service_panel_continued.py -v
"""

import os
import asyncio
import inspect

# 必须在导入任何 backend 模块前设置 JWT 密钥（auth 模块在 import 时校验该环境变量）。
os.environ.setdefault("AUTH_SECRET_KEY", "qa-regression-secret-key-not-for-prod-123456")

import pytest
from fastapi import HTTPException


# --------------------------------------------------------------------------- #
# 轻量 fake 基础设施（不触碰真实数据库 / 网络）
# --------------------------------------------------------------------------- #
class _FakeRow:
    """模拟 SystemSetting 行（.key / .value）。"""

    def __init__(self, key, value):
        self.key = key
        self.value = value


class _FakeQuery:
    def __init__(self, rows):
        self._rows = list(rows)

    def all(self):
        return self._rows

    def filter(self, *a, **k):
        return self

    def first(self):
        return None


class _FakeLLMDB:
    """仅支持 get_config 所需的 db.query(SystemSetting).all()。"""

    def __init__(self, rows):
        self._rows = list(rows)

    def query(self, model=None):
        return _FakeQuery(self._rows)


class _FakePatrolDB:
    """支持 _patrol_service 早返回路径所需的 add/commit/refresh。"""

    def add(self, obj):
        self._last = obj

    def commit(self):
        pass

    def refresh(self, obj):
        pass

    def query(self, model=None):
        return _FakeQuery([])


class _FakeService:
    """最小 Service 替身，提供 _patrol_service 早返回路径用到的属性。"""

    id = 42
    server_id = None
    name = "qa-svc"
    deploy_path = "/opt/qa"
    start_command = "python app.py"
    install_mode = "source"


def _llm_rows(**overrides) -> list:
    """构造一组 LLM 设置行（可被覆盖）。"""
    defaults = {
        "ai_enabled": "True",
        "ai_mode": "local",
        "local_endpoint": "http://localhost:11434/v1",
        "local_model": "qwen2.5",
        "local_key": "ollama",
        "local_timeout": "120",
        "remote_endpoint": "https://api.openai.com/v1",
        "remote_key": "",
        "remote_model": "gpt-4o-mini",
        "fallback": "none",
    }
    defaults.update(overrides)
    return [_FakeRow(k, v) for k, v in defaults.items()]


# --------------------------------------------------------------------------- #
# 修复点 1：scan-host 优雅降级（HTTP 级，mock scan_host）
# --------------------------------------------------------------------------- #
def _scan_host_client_and_token():
    """构造 TestClient 并完成 admin 登录，返回 (client, token)。"""
    from fastapi.testclient import TestClient
    from backend.main import app

    client = TestClient(app)  # 不使用上下文管理器 -> 不触发后台调度器副作用
    r = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
    assert r.status_code == 200, "登录失败（admin/admin123）：%s" % r.text
    token = r.json()["token"]
    return client, token


def test_scan_host_graceful_degradation_on_scan_error(monkeypatch):
    """scan_host 抛异常时，端点必须返回 200 + reachable=False，绝不 500。"""
    import backend.routes.services as svc

    client, token = _scan_host_client_and_token()
    monkeypatch.setattr(
        svc, "scan_host",
        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("模拟 SSH/扫描失败（不可达主机）")),
    )

    resp = client.post(
        "/api/services/scan-host",
        json={"host": ""},  # 本机 -> is_local=True，不真连
        headers={"Authorization": "Bearer " + token},
    )

    assert resp.status_code == 200, \
        "scan-host 在扫描失败时应优雅降级返回 200，而非 500：%s %s" % (resp.status_code, resp.text)
    body = resp.json()
    assert body.get("reachable") is False, "降级响应 reachable 应为 False：%s" % body
    assert "discovered" in body, "响应缺少 discovered 字段：%s" % body
    assert isinstance(body["discovered"], dict)


def test_scan_host_graceful_degradation_on_empty_result(monkeypatch):
    """scan_host 返回空结构时，端点同样返回 200 + 合理 discovered 结构。"""
    import backend.routes.services as svc

    client, token = _scan_host_client_and_token()
    empty = {"systemd": [], "docker": [], "process": []}
    monkeypatch.setattr(svc, "scan_host", lambda *a, **k: empty)

    resp = client.post(
        "/api/services/scan-host",
        json={"host": ""},
        headers={"Authorization": "Bearer " + token},
    )

    assert resp.status_code == 200, "scan-host 空结果应返回 200：%s %s" % (resp.status_code, resp.text)
    body = resp.json()
    assert body.get("reachable") is True
    assert body["discovered"] == empty


# --------------------------------------------------------------------------- #
# 修复点 3：backup_entries 校验（函数级，mock 读取/执行）
# --------------------------------------------------------------------------- #
def test_backup_settings_req_schema_accepts_entries():
    """BackupSettingsReq 正确接收 backup_entries=[] 与 ["/etc/nginx"]（schema 不报错）。"""
    from backend.routes.backup import BackupSettingsReq

    # schema 的必填字段：local_enabled/local_path/network_enabled/network_type/
    # network_path/interval_hours/backup_entries。构造时补全合理默认值，
    # 本意仅验证 backup_entries 可被空列表/非空列表正常接收，不抛 ValidationError。
    _base = dict(
        local_enabled=True,
        local_path="/tmp/bak",
        network_enabled=False,
        network_type="sftp",
        network_path="",
        interval_hours=24,
    )

    empty = BackupSettingsReq(backup_entries=[], **_base)
    assert empty.backup_entries == []

    non_empty = BackupSettingsReq(backup_entries=["/etc/nginx"], **_base)
    assert non_empty.backup_entries == ["/etc/nginx"]


def test_backup_run_empty_entries_triggers_400(monkeypatch):
    """backup_entries 为空 -> POST /api/backup/run 内部触发 400「请先选择要备份的文件/目录」。"""
    import backend.routes.backup as bk

    monkeypatch.setattr(bk, "get_backup_settings", lambda db, server_id=None: {"backup_entries": []})
    monkeypatch.setattr(bk, "run_backup_now", lambda *a, **k: None)

    with pytest.raises(HTTPException) as exc:
        bk.trigger_backup(db=None, server_id=None)

    assert exc.value.status_code == 400, "空 backup_entries 应触发 400，实际 %s" % exc.value.status_code
    assert "请先选择要备份的文件/目录" in exc.value.detail, \
        "400 detail 应包含校验文案，实际：%r" % exc.value.detail


def test_backup_run_nonempty_entries_no_400(monkeypatch):
    """backup_entries 非空 -> 不触发 400 校验，正常进入执行（run_backup_now 已被 mock）。"""
    import backend.routes.backup as bk

    monkeypatch.setattr(
        bk, "get_backup_settings",
        lambda db, server_id=None: {"backup_entries": ["/etc/nginx"], "local_enabled": True, "local_path": "/tmp"},
    )
    monkeypatch.setattr(bk, "run_backup_now", lambda *a, **k: None)

    result = bk.trigger_backup(db=None, server_id=None)
    assert result == {"message": "Backup executed successfully"}, "非空 entries 应成功执行，实际：%r" % result


# --------------------------------------------------------------------------- #
# 修复点 2：middleware 编码（纯函数）
# --------------------------------------------------------------------------- #
def test_decode_bytes_utf8_correct():
    from backend.utils.encoding import decode_bytes

    assert decode_bytes(b'\xe4\xb8\xad\xe6\x96\x87') == "中文"


def test_decode_bytes_invalid_bytes_no_raise():
    """含无效 UTF-8 字节时，decode_bytes 必须返回 str 且不抛异常（替换而非崩溃）。"""
    from backend.utils.encoding import decode_bytes

    out = decode_bytes(b'\xff\xfe\x80\xc0')
    assert isinstance(out, str), "无效字节输入应被替换为 str，而非抛异常"


def test_decode_bytes_edge_cases():
    from backend.utils.encoding import decode_bytes

    assert decode_bytes(None) == ""
    assert decode_bytes("已是字符串") == "已是字符串"
    assert decode_bytes(b"") == ""


# --------------------------------------------------------------------------- #
# 修复点 4：patrol 守卫（模块可导入 + _patrol_service 已定义、签名正确、不再 500）
# --------------------------------------------------------------------------- #
def test_patrol_module_importable():
    """patrol 模块必须可正常导入（原 bug 中 _patrol_service 未定义会导致 500）。"""
    import backend.routes.patrol as patrol

    assert hasattr(patrol, "_patrol_service"), "patrol 模块缺少 _patrol_service 定义"


def test_patrol_service_signature():
    """_patrol_service(service, db, triggered_by='manual', server_id=None) 且为异步函数。"""
    import backend.routes.patrol as patrol
    import inspect

    assert inspect.iscoroutinefunction(patrol._patrol_service), "_patrol_service 应为 async 函数"
    sig = inspect.signature(patrol._patrol_service)
    params = list(sig.parameters)
    assert params[:2] == ["service", "db"], "前两个参数应为 service, db，实际 %s" % params
    assert sig.parameters["triggered_by"].default == "manual"
    assert sig.parameters["server_id"].default is None


def test_patrol_service_no_undefined_service_bug(monkeypatch):
    """AI 不可用时，_patrol_service 应正常返回 critical 巡检记录，
    不再因引用未定义 service 变量而 500。"""
    import backend.routes.patrol as patrol

    async def fake_get_openai_client(db):
        raise RuntimeError("模拟 AI 不可用")

    monkeypatch.setattr(patrol, "_get_openai_client", fake_get_openai_client)

    db = _FakePatrolDB()
    svc = _FakeService()
    patrol_obj = asyncio.run(patrol._patrol_service(svc, db))

    assert patrol_obj is not None, "_patrol_service 在 AI 不可用时仍应返回巡检记录"
    # T04：AI 不可用时改为基于本机指标生成「真实健康报告」（healthy/warning/critical），
    # 不再固定为 critical。核心回归点：不 500、返回有效巡检记录、且绑定到 service。
    assert patrol_obj.status in ("healthy", "warning", "critical"), "AI 不可用应返回有效健康状态，实际 %r" % patrol_obj.status
    assert patrol_obj.service_id == svc.id, "巡检记录应绑定 service.id"


# --------------------------------------------------------------------------- #
# 修复点 5：llm_client 工厂（mock db settings，本地/远程分支 + 未启用抛 403）
# --------------------------------------------------------------------------- #
def test_llm_client_factory_local_mode():
    """ai_mode=local -> 返回本地 Ollama 客户端且 endpoint 为本地地址。"""
    import backend.utils.llm_client as llm

    db = _FakeLLMDB(_llm_rows(ai_mode="local", local_endpoint="http://localhost:11434/v1", local_model="qwen2.5"))
    cfg = llm.LLMClientFactory.get_config(db)
    assert cfg.ai_mode == "local"
    assert cfg.endpoint() == "http://localhost:11434/v1"

    client = llm.LLMClientFactory.get_llm_client(db)
    assert "http://localhost:11434/v1" in str(client.raw_client().base_url)
    assert client.model == "qwen2.5"


def test_llm_client_factory_remote_mode():
    """ai_mode=remote -> 走远程分支，endpoint 为远程地址。"""
    import backend.utils.llm_client as llm

    db = _FakeLLMDB(_llm_rows(
        ai_mode="remote",
        remote_endpoint="https://api.openai.com/v1",
        remote_key="sk-test-123",
        remote_model="gpt-4o-mini",
    ))
    cfg = llm.LLMClientFactory.get_config(db)
    assert cfg.ai_mode == "remote"
    assert cfg.endpoint() == "https://api.openai.com/v1"

    client = llm.LLMClientFactory.get_llm_client(db)
    assert "https://api.openai.com/v1" in str(client.raw_client().base_url)
    assert client.model == "gpt-4o-mini"


def test_llm_client_factory_disabled_raises_403():
    """ai_enabled=False -> 抛 403（中文提示 + 总开关未启用）。"""
    import backend.utils.llm_client as llm

    db = _FakeLLMDB(_llm_rows(ai_enabled="False"))
    with pytest.raises(HTTPException) as exc:
        llm.LLMClientFactory.get_llm_client(db)
    assert exc.value.status_code == 403
    assert "未启用" in exc.value.detail


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-v"]))
