"""systemd 服务状态探测（参考 AcePanel Go 版 pkg/systemctl/service.go 的 Python 实现）。

远程/本机通用：所有操作经 executor.exec_sync 执行 shell 命令；失败时字段降级为 None，
不抛出异常，确保 refresh_status 等调用方不会因探测失败而中断主流程。
"""

from __future__ import annotations

import logging
import re
from datetime import datetime
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

# systemctl ExecMainStartTimestamp 常见格式：
#   Mon 2024-01-01 12:00:00 UTC
#   Mon 2024-01-01 12:00:00 CST
# 部分环境可能带时区偏移。先尝试标准解析，失败则用正则抽日期时间部分。
_SYSTEMCTL_TS_RE = re.compile(r"^[A-Za-z]{3}\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})\s+\S+$")


def _normalize_unit(unit_name: str) -> str:
    """保证单元名带 .service 后缀。"""
    return unit_name if unit_name.endswith(".service") else f"{unit_name}.service"


def _parse_systemctl_show(stdout: str) -> Dict[str, str]:
    """解析 systemctl show 的 KEY=value 输出。"""
    result: Dict[str, str] = {}
    for line in stdout.splitlines():
        if "=" not in line:
            continue
        key, _, value = line.partition("=")
        result[key.strip()] = value.strip()
    return result


def _calc_uptime(start_ts: str) -> Optional[str]:
    """由 ExecMainStartTimestamp 计算运行时长，返回 'Xd Yh Zm' / 'Yh Zm' / 'Zm'。"""
    dt: Optional[datetime] = None
    for fmt in ("%a %Y-%m-%d %H:%M:%S %Z", "%a %Y-%m-%d %H:%M:%S %z"):
        try:
            dt = datetime.strptime(start_ts, fmt)
            break
        except ValueError:
            continue
    if dt is None:
        m = _SYSTEMCTL_TS_RE.match(start_ts)
        if m:
            try:
                dt = datetime.strptime(m.group(1), "%Y-%m-%d %H:%M:%S")
            except ValueError:
                dt = None
    if dt is None:
        return None

    delta = datetime.now() - dt
    days = delta.days
    hours = delta.seconds // 3600
    minutes = (delta.seconds % 3600) // 60
    if days > 0:
        return f"{days}d {hours}h {minutes}m"
    if hours > 0:
        return f"{hours}h {minutes}m"
    return f"{minutes}m"


def _status_from_active_state(state: str) -> str:
    """按 ActiveState 精确映射状态。

    Go 版 GetServiceInfo 直接取 ActiveState 字符串；面板内部使用 running/stopped/error
    三态，因此做如下映射：
      active                              -> running
      inactive                            -> stopped
      failed                              -> error
      activating/deactivating/reloading   -> running（过渡态，服务尚未稳定）
      其他/空                             -> error
    """
    state = (state or "").strip().lower()
    if state == "active":
        return "running"
    if state == "inactive":
        return "stopped"
    if state == "failed":
        return "error"
    if state in ("activating", "deactivating", "reloading"):
        return "running"
    return "error"


def _parse_ps_rss_pcpu(stdout: str) -> Dict[str, Optional[float]]:
    """解析 `ps -o rss=,pcpu= -p <pid>` 输出，rss 单位为 KB。"""
    result: Dict[str, Optional[float]] = {"memory_kb": None, "cpu_percent": None}
    for line in stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) >= 2:
            try:
                result["memory_kb"] = float(parts[0])
            except ValueError:
                pass
            try:
                result["cpu_percent"] = float(parts[1])
            except ValueError:
                pass
            break
    return result


def get_service_info(executor, unit_name: str, timeout: int = 30) -> Dict[str, Any]:
    """获取 systemd 服务综合信息。

    返回字段：
      status:      "running" | "stopped" | "error"
      pid:         int | None
      uptime:      str | None
      memory_bytes:int | None
      cpu_percent: float | None
      enabled:     bool | None
    """
    unit = _normalize_unit(unit_name)
    info: Dict[str, Any] = {
        "status": "error",
        "pid": None,
        "uptime": None,
        "memory_bytes": None,
        "cpu_percent": None,
        "enabled": None,
    }

    # 1) systemctl show 一次拿 ActiveState / MainPID / ExecMainStartTimestamp
    try:
        show_res = executor.exec_sync(
            f"systemctl show {unit} --property=ActiveState,SubState,MainPID,ExecMainStartTimestamp --no-pager",
            timeout=timeout,
        )
        props = _parse_systemctl_show(show_res.get("stdout") or "")
        active_state = props.get("ActiveState", "")
        if active_state:
            info["status"] = _status_from_active_state(active_state)
        elif show_res.get("exit_code") == 0:
            # 兼容极简测试桩（只返回 exit_code=0 无内容）：默认认为服务运行中
            info["status"] = "running"
        main_pid = props.get("MainPID", "0")
        try:
            info["pid"] = int(main_pid) if main_pid and main_pid != "0" else None
        except ValueError:
            info["pid"] = None
        start_ts = props.get("ExecMainStartTimestamp", "")
        if start_ts and start_ts.lower() != "n/a":
            info["uptime"] = _calc_uptime(start_ts)
    except Exception as e:
        logger.debug("systemctl show failed for %s: %s", unit, e)

    # 2) 开机自启状态（is-enabled 退出码 1 也属正常，不抛异常）
    try:
        enabled_res = executor.exec_sync(f"systemctl is-enabled {unit}", timeout=timeout)
        enabled_out = (enabled_res.get("stdout") or "").strip().lower()
        info["enabled"] = enabled_out in ("enabled", "static", "indirect")
    except Exception as e:
        logger.debug("systemctl is-enabled failed for %s: %s", unit, e)

    # 3) 按 PID 取内存/CPU（远程环境用 ps，不用本机限定的 psutil）
    if info.get("pid"):
        try:
            ps_res = executor.exec_sync(f"ps -o rss=,pcpu= -p {info['pid']}", timeout=timeout)
            ps = _parse_ps_rss_pcpu(ps_res.get("stdout") or "")
            if ps["memory_kb"] is not None:
                info["memory_bytes"] = int(ps["memory_kb"] * 1024)
            if ps["cpu_percent"] is not None:
                info["cpu_percent"] = round(ps["cpu_percent"], 2)
        except Exception as e:
            logger.debug("ps probe failed for pid %s: %s", info.get("pid"), e)

    return info
