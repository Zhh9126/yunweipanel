"""AI 离线兜底单元测试 —— QA 严过关（BugFix 第二层回归验收）。

覆盖 T01「用户消息消失且无回复」BugFix 的离线兜底路径：
  - backend.utils.ai_rulebook.match_rule 关键词规则匹配（含兜底回退）。
  - backend.routes.ai._offline_reply 协程产出带 [离线模式] 前缀的可视助手回复。
  - run_chat_stream 在 LLM 客户端不可用（mock LLMClientFactory.get_llm_client 抛异常）
    时，经 /api/ai/sessions/{id}/chat 返回的 SSE 流包含 [离线模式]。

运行：
  OPS_ENCRYPTION_KEY=... AUTH_SECRET_KEY=... \
  ./.venv/Scripts/python.exe -m pytest tests/test_ai_offline.py -q
"""

import os
import asyncio
import json

# 必须在导入任何 backend 模块前设置（encrypted_columns 校验依赖该环境变量）。
os.environ.setdefault("OPS_ENCRYPTION_KEY", "smoke_test_key_0123456789abcdef0123456789")
os.environ.setdefault("AUTH_SECRET_KEY", "smoke_test_auth_key_0123456789abcdef")

import pytest  # noqa: E402

from backend.utils.ai_rulebook import match_rule  # noqa: E402


def _parse_sse_line(line: str):
    """从 SSE 行 `data: {...}` 解析 JSON；非法行返回 None。"""
    line = line.strip()
    if not line.startswith("data:"):
        return None
    payload = line[len("data:"):].strip()
    try:
        return json.loads(payload)
    except (json.JSONDecodeError, ValueError):
        return None


def _parse_sse_text(text: str):
    """解析整段 SSE 文本，返回事件对象列表。"""
    return [e for e in (_parse_sse_line(l) for l in text.splitlines()) if e is not None]


# --------------------------------------------------------------------------- #
# 1) match_rule 规则库单元测
# --------------------------------------------------------------------------- #
def test_match_rule_greeting_contains_rulebook():
    """问候语应命中问候规则，且回复提及「规则库」。"""
    assert "规则库" in match_rule("你好")


def test_match_rule_status_contains_system_or_monitor():
    """状态类关键词应命中系统/监控相关规则。

    「查看系统状态」命中内置 system_metrics 规则，回复为系统指标采集提示语
    （含「系统指标」/「健康状态」），而非旧版的「系统管理」/「监控」文案。
    """
    r = match_rule("查看系统状态")
    assert ("系统指标" in r) or ("健康状态" in r)


def test_match_rule_backup_contains_backup():
    """备份类关键词应命中备份规则。"""
    assert "备份" in match_rule("怎么备份")


def test_match_rule_unknown_falls_back():
    """无规则命中的随机文本应回退到 _FALLBACK（含离线模式/规则库）。"""
    r = match_rule("随便说点啥xyz")
    assert ("离线模式" in r) or ("规则库" in r)


def test_match_rule_empty_falls_back():
    """空消息也应回退到兜底，不抛异常。"""
    r = match_rule("")
    assert ("离线模式" in r) or ("规则库" in r)


# --------------------------------------------------------------------------- #
# 2) _offline_reply 协程单元测（直接收集 yield 内容）
# --------------------------------------------------------------------------- #
from backend.routes.ai import _offline_reply  # noqa: E402


class _FakeOfflineDB:
    def commit(self):
        pass


class _FakeOfflineSession:
    def __init__(self, messages=None):
        self.messages = messages if messages is not None else [{"role": "user", "content": "你好"}]


def _collect_offline_reply(user_text, messages=None):
    session = _FakeOfflineSession(messages)
    db = _FakeOfflineDB()
    chunks = []

    async def _run():
        async for chunk in _offline_reply(
            list(session.messages), "测试离线原因", session, db, user_text
        ):
            chunks.append(chunk)

    asyncio.run(_run())
    return chunks, session


def test_offline_reply_yields_offline_prefix_and_done():
    chunks, session = _collect_offline_reply("你好")
    events = []
    for chunk in chunks:
        events.extend(_parse_sse_text(chunk))
    # 至少一条 content + 一条 done
    assert any("content" in e for e in events)
    assert any(e.get("done") is True for e in events)
    # content 带 [离线模式] 前缀
    contents = [e["content"] for e in events if "content" in e]
    assert contents and any(c.startswith("[离线模式]") for c in contents)
    # 会话已追加 role=assistant 消息，且内容以 [离线模式] 前缀开头
    assistant_msgs = [m for m in session.messages if m.get("role") == "assistant"]
    assert assistant_msgs, "离线回复未落库为 assistant 消息"
    assert assistant_msgs[-1]["content"].startswith("[离线模式]")


def test_offline_reply_uses_real_user_text_not_seed():
    """当用户传入真实消息时应基于该消息匹配，而非会话内的种子问候。"""
    # 会话内带一条「种子 user 问候」，但本次真实消息为「磁盘清理」
    messages = [
        {"role": "system", "content": "sys"},
        {"role": "user", "content": "系统运维助手已就绪"},  # 种子问候
    ]
    chunks, session = _collect_offline_reply("帮我清理一下磁盘", messages)
    events = []
    for chunk in chunks:
        events.extend(_parse_sse_text(chunk))
    contents = [e["content"] for e in events if "content" in e]
    assert contents, "离线回复未产出 content"
    # 真实消息「磁盘」应命中磁盘规则，而非被种子问候误匹配
    assert any(c.startswith("[离线模式]") and "磁盘" in c for c in contents)


# --------------------------------------------------------------------------- #
# 3) run_chat_stream 离线降级（TestClient 集成，mock LLMClientFactory.get_llm_client）
# --------------------------------------------------------------------------- #
def test_chat_offline_when_llm_unavailable(monkeypatch):
    """LLM 客户端不可用时，chat 接口 SSE 流必须含 [离线模式] 且以 done 收尾。"""
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.utils.llm_client import LLMClientFactory

    client = TestClient(app)  # 非上下文管理器，避免触发后台调度器副作用

    # 登录获取 Bearer token（AI 路由受全局鉴权中间件保护）
    r = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
    assert r.status_code == 200, r.text
    token = r.json()["token"]
    headers = {"Authorization": "Bearer " + token}

    # 创建 system 会话
    r = client.post("/api/ai/system/sessions", headers=headers)
    assert r.status_code == 200, r.text
    session_id = r.json()["session_id"]

    # 模拟 Ollama 离线 / 客户端初始化异常
    def _raise(*a, **k):
        raise RuntimeError("Ollama offline simulation")

    monkeypatch.setattr(
        LLMClientFactory, "get_llm_client", staticmethod(_raise)
    )

    # 发送消息，starlette 会完整消费 StreamingResponse
    r = client.post(
        f"/api/ai/sessions/{session_id}/chat",
        json={"message": "你好，在吗"},
        headers=headers,
    )
    assert r.status_code == 200, r.text

    events = _parse_sse_text(r.text)
    assert events, "chat 未返回任何 SSE 事件"
    # 至少一条 content 以 [离线模式] 开头
    assert any(
        "content" in e and e["content"].startswith("[离线模式]") for e in events
    ), r.text
    # 以 done 收尾
    assert any(e.get("done") is True for e in events), r.text
