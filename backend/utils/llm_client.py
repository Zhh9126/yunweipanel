"""LLM 客户端抽象层（策略模式）。

统一本地模型（Ollama / 任意 OpenAI 兼容协议）与远程模型（OpenAI 等）的接入方式。
配置来源：SystemSetting（key 命名见 LLMConfig 文档字符串）。

设计要点：
- LLMClient：抽象接口，至少实现 `async chat(messages, tools=None) -> str | dict`。
- OpenAICompatibleClient：基于 openai.AsyncOpenAI 构造，本地 / 远程通用，支持 function calling。
- LLMClientFactory.get_llm_client(db)：读取 SystemSetting / AISetting，按 ai_enabled / ai_mode
  选择本地或远程模式；若 ai_enabled=false 抛 403（中文提示）。
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Union

from openai import AsyncOpenAI

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# 配置键（SystemSetting.key）与默认值
# ---------------------------------------------------------------------------
AI_SETTINGS_DEFAULTS: Dict[str, Any] = {
    "ai_enabled": False,
    "ai_mode": "remote",            # "remote" | "local"
    "local_endpoint": "http://localhost:11434/v1",
    "local_model": "qwen2.5:7b",
    "local_key": "ollama",          # 本地模式可填 ollama 或留空
    "local_timeout": 120,
    "remote_endpoint": "https://api.openai.com/v1",
    "remote_key": "",              # 加密存储
    "remote_model": "gpt-4o-mini",
    "fallback": "none",            # "none" | "local" | "remote"
}

# 需要在落库/读取时解密的字段
_ENCRYPTED_KEYS = {"remote_key"}


class LLMConfig:
    """从 SystemSetting 解析出的 LLM 配置（纯数据，无副作用）。

    SystemSetting 中可保存的 key（均为可选，缺失则用默认值）：
        ai_enabled      总开关 (bool)
        ai_mode         "remote" | "local"
        local_endpoint  本地模型 base_url（默认 http://localhost:11434/v1）
        local_model     本地模型名（默认 qwen2.5:7b）
        local_key       本地模型 api_key（默认 ollama 或空字符串）
        local_timeout   本地模型超时秒（默认 120）
        remote_endpoint 远程模型 base_url
        remote_key      远程模型 api_key（加密存储）
        remote_model    远程模型名
        fallback        主模式失败时的回退: none | local | remote
    """

    def __init__(self, settings: Dict[str, Any]):
        self.ai_enabled = bool(_as_bool(settings.get("ai_enabled", AI_SETTINGS_DEFAULTS["ai_enabled"])))
        self.ai_mode = str(settings.get("ai_mode") or AI_SETTINGS_DEFAULTS["ai_mode"])
        self.local_endpoint = str(settings.get("local_endpoint") or AI_SETTINGS_DEFAULTS["local_endpoint"])
        self.local_model = str(settings.get("local_model") or AI_SETTINGS_DEFAULTS["local_model"])
        self.local_key = str(settings.get("local_key") or AI_SETTINGS_DEFAULTS["local_key"])
        self.local_timeout = int(settings.get("local_timeout") or AI_SETTINGS_DEFAULTS["local_timeout"])
        self.remote_endpoint = str(settings.get("remote_endpoint") or AI_SETTINGS_DEFAULTS["remote_endpoint"])
        self.remote_key = str(settings.get("remote_key") or AI_SETTINGS_DEFAULTS["remote_key"])
        self.remote_model = str(settings.get("remote_model") or AI_SETTINGS_DEFAULTS["remote_model"])
        self.fallback = str(settings.get("fallback") or AI_SETTINGS_DEFAULTS["fallback"])

    def endpoint(self) -> str:
        return self.local_endpoint if self.ai_mode == "local" else self.remote_endpoint

    def model(self) -> str:
        return self.local_model if self.ai_mode == "local" else self.remote_model

    def api_key(self) -> str:
        return self.local_key if self.ai_mode == "local" else self.remote_key

    def timeout(self) -> int:
        return self.local_timeout if self.ai_mode == "local" else 120

    def to_dict(self) -> Dict[str, Any]:
        return {
            "ai_enabled": self.ai_enabled,
            "ai_mode": self.ai_mode,
            "local_endpoint": self.local_endpoint,
            "local_model": self.local_model,
            "local_key": self.local_key,
            "local_timeout": self.local_timeout,
            "remote_endpoint": self.remote_endpoint,
            "remote_key": self.remote_key,
            "remote_model": self.remote_model,
            "fallback": self.fallback,
        }


class LLMClient:
    """抽象 LLM 客户端接口。"""

    async def chat(self, messages: List[Dict[str, Any]], tools: Optional[List[Dict[str, Any]]] = None) -> Union[str, dict]:
        raise NotImplementedError

    def raw_client(self):
        raise NotImplementedError


class OpenAICompatibleClient(LLMClient):
    """基于 openai.AsyncOpenAI 的兼容客户端（本地 / 远程通用）。"""

    def __init__(self, base_url: str, api_key: str, model: str, timeout: int = 120):
        self.model = model
        self._client = AsyncOpenAI(base_url=base_url, api_key=api_key, timeout=timeout)

    def raw_client(self) -> AsyncOpenAI:
        return self._client

    async def chat(self, messages: List[Dict[str, Any]], tools: Optional[List[Dict[str, Any]]] = None) -> Union[str, dict]:
        """非流式对话。

        - 返回文本字符串（content）
        - 若模型返回 tool_calls，返回 dict {"content":..., "tool_calls":[...]}
        """
        try:
            resp = await self._client.chat.completions.create(
                model=self.model,
                messages=messages,
                tools=tools,
                stream=False,
                max_tokens=4096,
            )
        except Exception as e:  # noqa: BLE001
            logger.error("LLM chat 失败: %s", e)
            raise
        msg = resp.choices[0].message
        tool_calls = getattr(msg, "tool_calls", None)
        if tool_calls:
            return {
                "content": getattr(msg, "content", None),
                "tool_calls": [
                    {
                        "id": tc.id,
                        "type": "function",
                        "function": {"name": tc.function.name, "arguments": tc.function.arguments},
                    }
                    for tc in tool_calls
                ],
            }
        return msg.content or ""


class LLMClientFactory:
    """根据 SystemSetting 构造 LLMClient。"""

    @staticmethod
    def get_config(db) -> LLMConfig:
        from ..models import SystemSetting
        from ..utils.crypto import decrypt_value, is_encrypted

        rows = db.query(SystemSetting).all()
        settings: Dict[str, Any] = {}
        for r in rows:
            val = r.value
            if r.key in _ENCRYPTED_KEYS and isinstance(val, str) and is_encrypted(val):
                try:
                    val = decrypt_value(val)
                except Exception as e:  # noqa: BLE001
                    logger.warning("解密 %s 失败: %s", r.key, e)
                    val = ""
            settings[r.key] = val
        return LLMConfig(settings)

    @staticmethod
    def _build_client(cfg: LLMConfig) -> OpenAICompatibleClient:
        return OpenAICompatibleClient(
            base_url=cfg.endpoint(),
            api_key=cfg.api_key(),
            model=cfg.model(),
            timeout=cfg.timeout(),
        )

    @staticmethod
    def get_llm_client(db) -> OpenAICompatibleClient:
        """获取当前生效的 LLM 客户端。

        - ai_enabled=false → 抛 403（中文提示）
        - 否则按 ai_mode 构造 OpenAI 兼容客户端
        - 支持 fallback：主模式构造/鉴权失败（如远程缺 key）时尝试切换到 fallback 模式
        """
        from fastapi import HTTPException

        cfg = LLMClientFactory.get_config(db)
        if not cfg.ai_enabled:
            raise HTTPException(
                status_code=403,
                detail="AI 功能未启用，请先在「AI 设置」中开启 AI 总开关并配置模型。",
            )

        try:
            return LLMClientFactory._build_client(cfg)
        except HTTPException:
            raise
        except Exception as e:  # noqa: BLE001
            logger.warning("主模式(%s)构造 LLM 客户端失败: %s", cfg.ai_mode, e)
            if cfg.fallback and cfg.fallback != "none" and cfg.fallback != cfg.ai_mode:
                fb_cfg = LLMConfig({**AI_SETTINGS_DEFAULTS, **cfg.to_dict(), "ai_mode": cfg.fallback})
                try:
                    return LLMClientFactory._build_client(fb_cfg)
                except Exception as e2:  # noqa: BLE001
                    logger.error("fallback(%s) 构造失败: %s", cfg.fallback, e2)
            if cfg.ai_mode == "remote" and not cfg.remote_key:
                raise HTTPException(status_code=400, detail="未配置远程 AI API Key，请前往 AI 设置页面配置。")
            raise


def _as_bool(v: Any) -> bool:
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        return v != 0
    if isinstance(v, str):
        return v.strip().lower() in ("1", "true", "yes", "y", "on", "启用", "true")
    return bool(v)
