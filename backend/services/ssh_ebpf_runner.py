"""远程 eBPF 执行器：经 SSH stdin 管道执行合并脚本并解析单行 JSON。

单一职责：把 :func:`backend.services.ebpf_probes.render_remote_ebpf_script`
生成的远端脚本经 SSH 以 **stdin 管道** 喂入目标机执行（不在目标机落盘、不部署
agent），读取 stdout 解析为单行 JSON，并封装**传输层**的三层降级判定：

- 返回解析后的 ``dict`` 表示成功。
- 返回 ``None`` 表示传输失败 / 超时 / 退出码非 0 / JSON 解析失败，交由调用方
  保留 ``SshMetricsCollector`` 基线（指标级降级）。

本模块**不**导入 bcc，也不触发任何包管理器，Windows 主控机 import 安全不崩。
"""

from __future__ import annotations

import json
import logging
from typing import Any, Optional

logger = logging.getLogger(__name__)

# stdin 管道 heredoc 的分隔符（目标机侧唯一标识，避免与脚本内容冲突）。
_MARKER = "SP_EBPF_EOF"


class RemoteEbpfRunner:
    """经 SSH 执行远程 eBPF 脚本并解析其单行 JSON 结果。"""

    @staticmethod
    def _build_cmd(script: str, use_sudo: bool = False) -> str:
        """构造经 SSH stdin 管道执行脚本的命令。

        优先 ``python3 - <<'MARKER' ... MARKER``（不落盘）；``use_sudo=True`` 时
        加 ``sudo -n`` 前缀（非交互 NOPASSWD，需密码则静默失败由上层降级）。
        """
        sudo = "sudo -n " if use_sudo else ""
        return (
            f"{sudo}python3 - <<'{_MARKER}'\n"
            f"{script}\n"
            f"{_MARKER}"
        )

    @staticmethod
    def _parse_stdout(text: str) -> Optional[dict]:
        """从 stdout 逆序取最后一个以 ``{`` 开头的行并 ``json.loads``。

        抗 stderr 噪声；解析失败返回 ``None``（触发指标级降级）。
        """
        if not text:
            return None
        for line in reversed(text.splitlines()):
            line = line.strip()
            if line.startswith("{"):
                try:
                    return json.loads(line)
                except (ValueError, TypeError):  # noqa: BLE001
                    return None
        return None

    @classmethod
    def run(
        cls,
        executor: Any,
        script: str,
        timeout: int = 20,
        use_sudo: bool = False,
    ) -> Optional[dict]:
        """在目标机经 SSH 执行 ``script`` 并解析单行 JSON。

        Args:
            executor: 提供 ``exec_sync(cmd, timeout=...)`` 的 SSH 通道对象。
            script: 由 ``render_remote_ebpf_script`` 生成的远端脚本源码。
            timeout: 远端执行超时（秒），默认 20。
            use_sudo: 是否以 ``sudo -n`` 前缀运行（非交互 NOPASSWD）。

        Returns:
            解析成功的字典；任何失败（异常 / 不可达 / 超时 / 退出码非 0 /
            解析失败）均返回 ``None``，**绝不**抛出未捕获异常、**绝不**提示密码。
        """
        if executor is None:
            return None
        cmd = cls._build_cmd(script, use_sudo)
        try:
            r = executor.exec_sync(cmd, timeout=timeout)
        except Exception as e:  # noqa: BLE001
            logger.warning("远程 eBPF 执行失败（SSH 异常），降级基线: %s", e)
            return None
        if not isinstance(r, dict) or r.get("exit_code") != 0:
            return None
        return cls._parse_stdout(r.get("stdout") or "")


__all__ = ["RemoteEbpfRunner"]
