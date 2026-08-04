"""ai_rulebook 单元测试：验证 match_rule_with_action 的动作类型透传。

- 关键词「查看状态 / 系统状态 / cpu / 内存」命中内置规则，动作类型应为 system_metrics。
- 无关词命中兜底，动作类型应为 none。
- 返回结构应含 reply / action_type / rule_id 三个字段。
"""

import pytest

from backend.models import Rule  # noqa: F401  (确保 Rule 在 create_all 前注册，建立 rules 表)
from backend.utils.ai_rulebook import (
    match_rule_with_action,
    is_dangerous_command,
    execute_rule_command,
)


class TestMatchRuleWithAction:
    """验证离线规则库的动作类型识别与透传。"""

    def test_system_metrics_keywords(self):
        """系统状态类关键词应返回 action_type == system_metrics。"""
        for kw in ["查看状态", "系统状态", "cpu", "内存"]:
            result = match_rule_with_action(kw)
            assert result["action_type"] == "system_metrics", (
                f"关键词「{kw}」应返回 system_metrics，实际 {result}"
            )

    def test_case_insensitive_cpu(self):
        """CPU 关键词大小写不敏感，仍应返回 system_metrics。"""
        result = match_rule_with_action("查看 CPU 使用率")
        assert result["action_type"] == "system_metrics"

    def test_unrelated_word_returns_none(self):
        """无关词应回退到兜底，action_type == none。"""
        result = match_rule_with_action("今天天气真不错")
        assert result["action_type"] == "none"

    def test_empty_text_returns_none(self):
        """空文本应回退到兜底，action_type == none。"""
        result = match_rule_with_action("")
        assert result["action_type"] == "none"

    def test_result_contains_required_keys(self):
        """返回字典应至少包含 reply / action_type / rule_id。"""
        result = match_rule_with_action("系统状态")
        assert set(result.keys()) >= {"reply", "action_type", "rule_id"}

    def test_builtin_reply_is_non_empty(self):
        """命中内置规则时 reply 不应为空。"""
        result = match_rule_with_action("查看状态")
        assert isinstance(result["reply"], str) and result["reply"]
        assert result["rule_id"] is None


class TestRuleCommandExecution:
    """验证 execute_command 动作的安全校验与本地执行能力。"""

    def test_is_dangerous_command_blocks_rm_rf_root(self):
        reason = is_dangerous_command("rm -rf /")
        assert reason is not None and "rm -rf" in reason

    def test_is_dangerous_command_blocks_mkfs(self):
        assert is_dangerous_command("mkfs.ext4 /dev/sda1")

    def test_is_dangerous_command_blocks_dd_device(self):
        assert is_dangerous_command("dd if=/dev/zero of=/dev/sda")

    def test_is_dangerous_command_blocks_reboot(self):
        assert is_dangerous_command("shutdown -h now")

    def test_is_dangerous_command_allows_safe_command(self):
        assert is_dangerous_command("df -h") is None
        assert is_dangerous_command("echo hello") is None

    def test_execute_rule_command_runs_safe_command(self):
        result = execute_rule_command("echo rule-ok-123")
        assert result["allowed"] is True
        assert "rule-ok-123" in result["stdout"]
        assert result["exit_code"] == 0

    def test_execute_rule_command_rejects_dangerous(self):
        result = execute_rule_command("rm -rf /")
        assert result["allowed"] is False
        assert result["reason"]

    def test_match_rule_with_action_returns_command(self, db_engine):
        """DB 命中 execute_command 规则时，返回 dict 应包含 command 字段。"""
        from sqlalchemy.orm import sessionmaker

        Session = sessionmaker(bind=db_engine)
        db = Session()
        try:
            rule = Rule(
                name="执行测试",
                keywords=["执行测试关键词abc"],
                enabled=1,
                reply="执行命令回复",
                action_type="execute_command",
                command="echo command-xyz",
            )
            db.add(rule)
            db.commit()
            matched = match_rule_with_action("执行测试关键词abc", db)
            assert matched["action_type"] == "execute_command"
            assert matched["command"] == "echo command-xyz"
            assert matched["rule_id"] == rule.id
        finally:
            db.close()
