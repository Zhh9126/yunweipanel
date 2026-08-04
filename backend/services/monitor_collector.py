"""基础指标采集（兼容层）：委托给新的 metrics_collector 抽象层。

保留 ``MonitorCollector`` / ``HostMetrics`` 导出以维持向后兼容；
实际采集逻辑已统一收敛到 :mod:`backend.services.metrics_collector`
（本机 Linux 优先 eBPF，否则 psutil；远程优先远程 eBPF，否则 SSH 兜底）。
"""

from __future__ import annotations

import logging
from typing import Any

from .metrics_collector import (
    EBPFMetricsCollector,
    EBPFRemoteMetricsCollector,
    HostMetrics,
    MetricsCollector,
    PsutilMetricsCollector,
    SshMetricsCollector,
    get_metrics_collector,
    is_ebpf_available,
    is_ebpf_enabled,
    is_remote_ebpf_available,
)

logger = logging.getLogger(__name__)

__all__ = [
    "HostMetrics",
    "MetricsCollector",
    "PsutilMetricsCollector",
    "SshMetricsCollector",
    "EBPFMetricsCollector",
    "EBPFRemoteMetricsCollector",
    "MonitorCollector",
    "get_metrics_collector",
    "is_ebpf_available",
    "is_ebpf_enabled",
    "is_remote_ebpf_available",
]


class MonitorCollector:
    """兼容层：方法委托到 metrics_collector 工厂，逻辑不再内联。"""

    def collect_local(self) -> HostMetrics:
        return get_metrics_collector("local").collect()

    def collect_remote(self, executor: Any) -> HostMetrics:
        return get_metrics_collector("remote", executor).collect()

    def collect(self, server: Any, db: Any = None) -> HostMetrics:
        # 本机（无 server 或 server_id 为 0）
        if not getattr(server, "id", None):
            return get_metrics_collector("local").collect()
        from ..utils.executor import get_executor

        try:
            executor = get_executor(server.id, db)
        except Exception:  # noqa: BLE001
            m = HostMetrics(
                server_id=getattr(server, "id", 0),
                name=getattr(server, "name", getattr(server, "host", "")),
                host=getattr(server, "host", ""),
                status="offline",
                source="exec",
            )
            return m
        m = get_metrics_collector("remote", executor).collect()
        m.server_id = getattr(server, "id", 0)
        m.name = getattr(server, "name", getattr(server, "host", ""))
        m.host = getattr(server, "host", "")
        return m
