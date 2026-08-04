"""AI 规则库 + 离线动作 + 离线巡检 单元测试（T01/T03/T04 验收）。

覆盖：
- 规则 CRUD（GET / POST / PUT / DELETE /api/ai/rules）。
- 离线聊天命中 system_metrics 动作：返回 [离线模式] 前缀 + action_data 结构化指标。
- 巡检离线分支：AI 不可用时 run_basic_patrol 生成真实健康报告（非 critical/0、非 403）。

运行：
  OPS_ENCRYPTION_KEY=... AUTH_SECRET_KEY=... \
  ./.venv/Scripts/python.exe -m pytest tests/test_ai_rules.py -q
"""
import os
import json

os.environ.setdefault("OPS_ENCRYPTION_KEY", "smoke_test_key_0123456789abcdef0123456789")
os.environ.setdefault("AUTH_SECRET_KEY", "smoke_test_auth_key_0123456789abcdef")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from backend.main import app  # noqa: E402


def _login(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def _parse_sse(text):
    out = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("data:"):
            continue
        payload = line[len("data:"):].strip()
        try:
            out.append(json.loads(payload))
        except (json.JSONDecodeError, ValueError):
            pass
    return out


# --------------------------------------------------------------------------- #
# 1) 规则 CRUD
# --------------------------------------------------------------------------- #
def test_rules_crud_flow():
    client = TestClient(app)
    h = _login(client)

    # 列表（应至少含迁移 seed 的 5 条内置规则）
    r = client.get("/api/ai/rules", headers=h)
    assert r.status_code == 200, r.text
    rules = r.json()
    assert isinstance(rules, list) and len(rules) >= 1
    assert all("action_type" in x and "keywords" in x for x in rules)

    # 新增
    r = client.post("/api/ai/rules", headers=h, json={
        "name": "冒烟测试规则",
        "keywords": ["冒烟测试关键词xyz"],
        "enabled": True,
        "reply": "这是一条冒烟测试回复",
        "action_type": "none",
    })
    assert r.status_code == 200, r.text
    new_id = r.json()["id"]
    assert r.json()["name"] == "冒烟测试规则"

    # 编辑
    r = client.put(f"/api/ai/rules/{new_id}", headers=h, json={
        "reply": "已更新回复", "enabled": False,
    })
    assert r.status_code == 200, r.text
    assert r.json()["reply"] == "已更新回复"
    assert r.json()["enabled"] is False

    # 删除
    r = client.delete(f"/api/ai/rules/{new_id}", headers=h)
    assert r.status_code == 200, r.text
    ids = [x["id"] for x in client.get("/api/ai/rules", headers=h).json()]
    assert new_id not in ids


def test_create_rule_requires_auth():
    client = TestClient(app)
    r = client.post("/api/ai/rules", json={"name": "x", "keywords": ["y"]})
    assert r.status_code in (401, 403)


# --------------------------------------------------------------------------- #
# 2) 离线聊天命中 system_metrics 动作
# --------------------------------------------------------------------------- #
def test_offline_chat_system_metrics_action(monkeypatch):
    from backend.utils.llm_client import LLMClientFactory

    def _raise(*a, **k):
        raise RuntimeError("Ollama offline simulation")

    monkeypatch.setattr(LLMClientFactory, "get_llm_client", staticmethod(_raise))

    client = TestClient(app)
    h = _login(client)
    sid = client.post("/api/ai/system/sessions", headers=h).json()["session_id"]

    r = client.post(
        f"/api/ai/sessions/{sid}/chat",
        headers=h,
        json={"message": "查看系统状态"},
    )
    assert r.status_code == 200, r.text
    events = _parse_sse(r.text)

    contents = [e["content"] for e in events if "content" in e]
    assert any(c.startswith("[离线模式]") for c in contents), r.text

    # 应携带 action_data 事件，类型为 system_metrics，且含 cpu/memory/disk
    action_events = [e for e in events if "action_data" in e]
    assert action_events, "未下发 action_data 事件"
    payload = json.loads(action_events[0]["action_data"])
    assert payload["type"] == "system_metrics"
    assert "cpu" in payload["data"] and "disk" in payload["data"]
    assert isinstance(payload["data"]["ports"], list)


def test_offline_chat_basic_patrol_action(monkeypatch):
    """离线聊天命中 basic_patrol 动作（巡检）：返回 [离线模式] + action_data 健康报告。"""
    from backend.utils.llm_client import LLMClientFactory

    def _raise(*a, **k):
        raise RuntimeError("Ollama offline simulation")

    monkeypatch.setattr(LLMClientFactory, "get_llm_client", staticmethod(_raise))

    client = TestClient(app)
    h = _login(client)
    sid = client.post("/api/ai/system/sessions", headers=h).json()["session_id"]

    r = client.post(
        f"/api/ai/sessions/{sid}/chat",
        headers=h,
        json={"message": "巡检"},
    )
    assert r.status_code == 200, r.text
    events = _parse_sse(r.text)

    contents = [e["content"] for e in events if "content" in e]
    assert any(c.startswith("[离线模式]") for c in contents), r.text

    action_events = [e for e in events if "action_data" in e]
    assert action_events, "未下发 action_data 事件"
    payload = json.loads(action_events[0]["action_data"])
    assert payload["type"] == "basic_patrol"
    assert 0 <= float(payload["data"]["health_score"]) <= 100
    assert payload["data"]["status"] in ("healthy", "warning", "critical")


# --------------------------------------------------------------------------- #
# 3) 巡检离线分支：生成真实健康报告
# --------------------------------------------------------------------------- #
def test_patrol_offline_returns_real_report(monkeypatch):
    from backend.routes import patrol as patrol_module

    def _raise(*a, **k):
        raise RuntimeError("AI unavailable simulation")

    monkeypatch.setattr(patrol_module, "_get_openai_client", _raise)

    client = TestClient(app)
    h = _login(client)
    r = client.post("/api/patrol/server/trigger?server_id=0", headers=h)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["status"] in ("healthy", "warning", "critical")
    assert 0 <= float(data["health_score"]) <= 100
    # 不应再是旧的「AI 不可用」占位或采集失败
    assert not str(data["findings"]).startswith("AI 不可用")
    assert not str(data["findings"]).startswith("离线巡检采集失败")
