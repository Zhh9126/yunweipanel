"""离线规则库（Offline Rule Book）。

两层规则来源：
1. 数据库 ``Rule`` 表（enabled 规则，按 id 升序取首条命中关键词者）—— 可由前端规则库页面定制（T01/T03）。
2. 内置静态兜底规则（DB 空 / 异常时回退），保证离线必定有回复。

匹配方式：关键词子串匹配（大小写不敏感）。命中首条即返回（按 id 升序）。
"""
from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

import logging

logger = logging.getLogger("ai_rulebook")

# 内置静态兜底规则：(关键词列表, 回复文本, 动作类型)。命中任一关键词即返回该回复。
# 动作类型：none（仅回复）/ system_metrics（采集系统指标并给出健康结论）/ basic_patrol（基础巡检）。
# 问候语关键词尽量覆盖常见寒暄与身份询问，避免用户打「你是谁 / 介绍一下」却落到无意义兜底。
_BUILTIN_RULES: List[Tuple[List[str], str, str]] = [
    (
        [
            "你好", "您好", "在吗", "在么", "在不在", "hi", "hello", "嗨", "哈喽",
            "早上好", "晚上好", "中午好",
            "你是谁", "你叫什么", "你叫啥", "你的名字", "什么名字", "怎么称呼你",
            "介绍一下", "介绍下", "介绍一下你自己", "你是", "你是哪个", "你是谁啊",
        ],
        "你好，我是「服务管家」系统运维助手（离线模式）。我可以基于内置【规则库】回答常见运维问题，"
        "也能执行系统指标采集、基础巡检等只读动作。你可以试试发送「查看系统状态」「一键巡检」，或问我「你能做什么」。",
        "none",
    ),
    (
        ["系统状态", "查看状态", "健康", "监控", "cpu", "内存", "负载", "状态"],
        "已为你采集本机系统指标并评估健康状态：",
        "system_metrics",
    ),
    (
        ["帮助", "你能做什么", "能干什么", "功能", "支持什么", "怎么用", "会什么", "有什么用"],
        "在离线模式下，我可回答常见运维问题，并执行系统指标采集与基础巡检等只读动作。如需深度排障请启用大模型。\n"
        "你可以问我：系统状态、服务管理、备份、一键巡检、防火墙、磁盘清理等。",
        "none",
    ),
    (
        ["服务管理", "启动服务", "停止服务", "重启服务", "systemd", "docker 容器", "容器"],
        "服务的管理可在「服务」或「系统管理」页面操作；如需通过对话自动执行请启用大模型。",
        "none",
    ),
    (
        ["备份", "backup", "数据备份", "恢复"],
        "备份任务可在「备份管理」页面查看与创建；离线模式下我无法执行实际备份。",
        "none",
    ),
    (
        ["一键巡检", "巡检", "patrol", "巡检任务", "定时巡检"],
        "巡检任务可在「AI 巡检」页面配置与查看；离线模式下我可为你执行基础巡检（基于本机指标评分）。",
        "none",
    ),
    (
        ["防火墙", "firewall", "ufw", "iptables", "端口", "安全", "开放端口"],
        "防火墙/端口相关可在「系统管理」或「安全」页面查看；离线模式下我可列出本机监听端口。",
        "none",
    ),
    (
        ["磁盘", "清理", "垃圾", "磁盘空间", "df", "空间不足", "日志过大"],
        "磁盘清理建议在「系统管理」页面或手动执行（如 apt clean / journalctl 瘦身 / docker image prune）。",
        "none",
    ),
]

# 无任何规则命中时的通用兜底提示：保持友好，并给出可尝试的指令，避免「回复不了」的观感。
_BUILTIN_FALLBACK: str = (
    "我已收到你的消息。当前处于【离线模式】：大模型未启用或不可用，我只能通过内置规则库做简单兜底回复。\n"
    "你可以试试这些指令：\n"
    "· 你好 / 你是谁 —— 与我打招呼、了解我能做什么\n"
    "· 查看系统状态 —— 采集本机 CPU / 内存 / 磁盘并评估健康\n"
    "· 一键巡检 —— 执行基础巡检并给出健康评分\n"
    "· 防火墙 / 磁盘清理 / 备份 —— 获取相关操作指引\n"
    "如需深度排障，请启用大模型。"
)


# 常见中英文标点（匹配前统一去除，避免「查看系统状态。」因句号而漏命中）。
_PUNCT_CHARS = "，。！？、；：\"'“”‘’（）《》【】…—·,.!?;:'\"()[]{}<>/\\|`~\t\n\r "

# 动作类型白名单：仅这些类型会被离线引擎真正触发对应动作，其余一律按 none（仅回复）处理。
ACTION_TYPES_ALLOWED = ("none", "system_metrics", "basic_patrol", "execute_command")


def _normalize(text: str) -> str:
    """归一化匹配文本：转小写 + 去除常见中英文标点 + 折叠空白。

    用户常带标点 / 空格（如「查看系统状态。」「查看 系统状态」），直接子串匹配易漏，
    故先清洗再匹配，显著提升命中率。规则关键词同样归一化，保证双端一致。
    """
    if not text:
        return ""
    s = (text or "").strip().lower()
    for ch in _PUNCT_CHARS:
        s = s.replace(ch, " ")
    return " ".join(s.split())


def _builtin_match(text: str) -> Tuple[str, str]:
    """在内置静态规则中匹配，返回 (回复文本, 动作类型)；无命中返回 (兜底, "none")。

    动作类型来自 ``_BUILTIN_RULES`` 第三条元素，用于让“系统状态”等关键词命中后
    触发离线采集动作（如 system_metrics）并附带健康结论。
    """
    if not text:
        return _BUILTIN_FALLBACK, "none", None
    lowered = _normalize(text)
    for keywords, reply, action_type in _BUILTIN_RULES:
        for kw in keywords:
            if _normalize(kw) in lowered:
                return reply, action_type, kw
    return _BUILTIN_FALLBACK, "none", None


def match_rule_with_action(text: str, db=None) -> Dict:
    """匹配规则，返回含动作的完整结果。

    Args:
        text: 用户消息。
        db: SQLAlchemy Session；为 None 时仅使用内置静态规则（向后兼容）。

    Returns:
        dict: ``{"reply": str, "action_type": str, "rule_id": int | None,
                 "keyword": str | None, "name": str | None, "command": str}``

        动作类型不在白名单时回退为 ``none``（仅回复），避免因未知类型导致离线引擎
        无对应分支而"吞掉"动作；同时返回命中的 ``keyword`` / ``name`` 供前端做匹配诊断。
    """
    if db is not None:
        try:
            from ..models import Rule

            rules = (
                db.query(Rule)
                .filter(Rule.enabled == 1)
                .order_by(Rule.id.asc())
                .all()
            )
            lowered = _normalize(text or "")
            for rule in rules:
                kws = rule.keywords if isinstance(rule.keywords, list) else []
                for kw in kws:
                    if kw and _normalize(kw) in lowered:
                        action_type = rule.action_type or "none"
                        # 未知动作类型按 none 处理，避免离线引擎无对应分支而「吞掉」动作
                        if action_type not in ACTION_TYPES_ALLOWED:
                            action_type = "none"
                        return {
                            "reply": rule.reply or "",
                            "action_type": action_type,
                            "rule_id": rule.id,
                            "keyword": str(kw),
                            "name": getattr(rule, "name", None),
                            "command": rule.command or "",
                        }
        except Exception as e:  # noqa: BLE001
            logger.warning("规则库 DB 命中失败，回退内置规则: %s", e)

    builtin_reply, builtin_action, builtin_kw = _builtin_match(text or "")
    return {
        "reply": builtin_reply,
        "action_type": builtin_action,
        "rule_id": None,
        "keyword": builtin_kw,
        "name": None,
        "command": "",
    }


def match_rule(text: str, db=None) -> str:
    """向后兼容的字符串接口：返回规则回复文本（无匹配回退兜底）。

    保留该签名以兼容既有单元测试（match_rule(text) 单参数调用）。
    """
    return match_rule_with_action(text, db).get("reply", "")


# --------------------------------------------------------------------------- #
# 规则「执行命令」动作：安全校验 + 命令执行
# --------------------------------------------------------------------------- #
# 破坏性命令黑名单（正则，大小写不敏感由 re.IGNORECASE 控制）。
# 覆盖：递归强制删根 / 格式化 / 向块设备写零随机数据 / fork bomb / 直接覆写设备 /
# 关机重启 / Windows format / deltree。
_DANGEROUS_PATTERNS: List[Tuple[re.Pattern, str]] = [
    (
        re.compile(r"\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*|-[a-zA-Z]*f[a-zA-Z]*r[a-zA-Z]*)\s+/"),
        "检测到递归强制删除根路径命令（rm -rf /），已拒绝执行以防数据灾难。",
    ),
    (
        re.compile(r"\bmkfs(\.\w+)?\b"),
        "检测到磁盘格式化命令（mkfs），已拒绝执行以防数据丢失。",
    ),
    (
        re.compile(r"\bdd\b[^|&;]*\bif=/dev/(zero|random|urandom|null)\b"),
        "检测到向设备写入零/随机数据的 dd 命令，已拒绝执行以防破坏磁盘。",
    ),
    (
        re.compile(r"\bdd\b[^|&;]*\bof=/dev/\w"),
        "检测到写入块设备的 dd 命令，已拒绝执行以防破坏磁盘。",
    ),
    (
        re.compile(r":\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:"),
        "检测到 fork bomb，已拒绝执行以防耗尽系统资源。",
    ),
    (
        re.compile(r">\s*/dev/\w"),
        "检测到直接覆写块设备（> /dev/...），已拒绝执行以防破坏磁盘。",
    ),
    (
        re.compile(r"\b(shutdown|poweroff|halt|reboot|init\s+0)\b"),
        "检测到关机/重启类命令，已拒绝执行以防服务中断；如需重启请走专门的服务管理接口。",
    ),
    (
        re.compile(r"\bformat\s+[a-z]:", re.IGNORECASE),
        "检测到 Windows 磁盘格式化命令（format），已拒绝执行以防数据丢失。",
    ),
    (
        re.compile(r"\bdeltree\b", re.IGNORECASE),
        "检测到 Windows 递归删除命令（deltree），已拒绝执行以防数据丢失。",
    ),
]


def is_dangerous_command(command: str) -> Optional[str]:
    """校验命令是否含破坏性指令。

    Args:
        command: 待执行的 shell 命令字符串。

    Returns:
        命中危险模式时返回拒绝原因（人类可读中文）；安全则返回 None。
    """
    if not command:
        return None
    for pattern, reason in _DANGEROUS_PATTERNS:
        if pattern.search(command):
            return reason
    return None


def execute_rule_command(
    command: str,
    db=None,
    server_id: Optional[int] = None,
    timeout: int = 30,
) -> Dict:
    """离线规则「执行命令」动作：安全地执行一条 shell 命令。

    - 先做危险命令安全校验，命中则返回 allowed=False 与原因（不执行）。
    - 否则根据 server_id 选择执行器：提供 server_id 走远程执行（支持远程服务器 /
      已部署 agent），否则本地执行（LocalExecutor）。
    - 通过 executor.exec_sync 同步执行（离线兜底上下文为同步流），超时默认 30s。
    - 返回结构化结果：allowed / reason / command / stdout / stderr / exit_code。
      供 ``routes/ai.py:_offline_reply`` 拼装回复文本与 action_data 事件。

    Windows 兼容：编码与进程创建由 ``LocalExecutor`` 统一处理；危险命令校验同时覆盖
    Linux 与 Windows 常见破坏性指令。

    Args:
        command: 要执行的 shell 命令。
        db: SQLAlchemy Session（远程执行时用于查询 RemoteServer）。
        server_id: 目标远程服务器 ID；为 None 时本地执行。
        timeout: 命令超时秒数（默认 30）。
    """
    cmd = (command or "").strip()
    reason = is_dangerous_command(cmd)
    if reason:
        return {
            "allowed": False,
            "reason": reason,
            "command": cmd,
            "stdout": "",
            "stderr": "",
            "exit_code": -1,
        }

    # 选择执行器：远程优先（若提供 server_id），否则本地执行。
    executor = None
    if server_id:
        try:
            from ..utils.executor import get_executor

            executor = get_executor(server_id, db)
        except Exception as e:  # noqa: BLE001
            logger.warning("规则命令远程执行器获取失败，回退本地执行: %s", e)
            executor = None
    if executor is None:
        from ..utils.executor import LocalExecutor

        executor = LocalExecutor()

    try:
        result = executor.exec_sync(cmd, timeout=timeout)
    except Exception as e:  # noqa: BLE001
        result = {"stdout": "", "stderr": f"命令执行异常: {e}", "exit_code": -1}

    result["allowed"] = True
    result["reason"] = ""
    result["command"] = cmd
    return result
