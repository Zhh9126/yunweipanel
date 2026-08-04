"""指标采集抽象层（eBPF 优先，psutil / SSH 兜底）。

本模块定义统一的 :class:`HostMetrics` 契约与 :class:`MetricsCollector` 抽象，
并提供工厂 ``get_metrics_collector(scope, executor)``：

- scope="local"：本机 Linux 优先 eBPF（bcc），不可用时降级 psutil。
- scope="remote"：远程优先尝试 eBPF-SSH（目标机已装 bcc 才用），
  否则降级 SSH/shell 采集；**绝不**在本机或远程自动安装 bcc。

eBPF 覆盖范围（本期增量）：

- CPU：tracepoint ``sched:sched_switch`` 累计运行时间（见 :mod:`.ebpf_probes`）。
- 内存 / load：只读 ``/proc/meminfo``、``/proc/loadavg``，避免 tracing 过度设计。
- 磁盘 I/O：tracepoint ``block:block_rq_*`` 采集吞吐 / IOPS 等增量可选字段。
- syscall：复用 tracepoint ``syscalls:sys_enter`` 计数。

所有 eBPF 相关代码都包在 ``is_ebpf_available()`` / ``is_remote_ebpf_available()``
探测内，导入 bcc 失败或平台不支持时一律安全降级，绝不抛 import 错误、绝不自动 pip install。

降级策略（三层）：

1. **工厂层**：``get_metrics_collector`` 依据 ``is_ebpf_available()`` 与配置
   ``ebpf.enabled`` 决定返回 eBPF 还是 psutil 采集器。
2. **运行期二次校验**：``EBPFMetricsCollector.collect()`` 再次校验可用性与开关，
   任一不满足直接走 psutil。
3. **指标级降级**：``_collect_via_ebpf`` 通过 :func:`.ebpf_probes.collect_ebpf_metrics`
   逐探针采集，某类探针失败仅该类回退 psutil，其余 eBPF 指标继续生效。

``source`` 字段维持 **collector 层级**语义（``ebpf`` / ``psutil``）；真实内核采集情况
由新增 ``ebpf_active`` 字段如实承载，便于前端区分数值口径。

Windows 开发环境下 ``is_ebpf_available()`` 恒为 False，eBPF 采集器不会被实例化，
但代码路径保持完整，部署到 Linux 主机后即可生效。
"""

from __future__ import annotations

import logging
import os
import platform as _platform
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, asdict
from typing import Any, Optional

logger = logging.getLogger(__name__)


def _safe_float(v: Any, default: float = 0.0) -> float:
    try:
        return float(v)
    except Exception:  # noqa: BLE001
        return default


def _safe_int(v: Any, default: int = 0) -> int:
    try:
        return int(v)
    except Exception:  # noqa: BLE001
        return default


def _clamp_pct(v: Any) -> float:
    """将百分比值收敛到 [0, 100]。

    P0-3 根因兜底：远程采集脚本在某些 ``free`` 变体下可能产出超界/负数百分比
    （如 ``MemTotal`` 解析为 0 时 ``$3*100`` 得到约 2e7 的异常值）。
    此处统一钳制，避免前端出现 20544400% 之类的离谱数值。
    """
    v = _safe_float(v)
    if v < 0:
        return 0.0
    if v > 100:
        return 100.0
    return v


def _cpu_count() -> int:
    try:
        return os.cpu_count() or 0
    except Exception:  # noqa: BLE001
        return 0


def _boot_time() -> float:
    try:
        import psutil

        return psutil.boot_time()
    except Exception:  # noqa: BLE001
        return 0.0


def _format_uptime(boot: float) -> str:
    if not boot:
        return ""
    try:
        secs = int(time.time() - boot)
        d, rem = divmod(secs, 86400)
        h, rem = divmod(rem, 3600)
        mi, _ = divmod(rem, 60)
        if d > 0:
            return f"{d}天 {h}小时 {mi}分"
        if h > 0:
            return f"{h}小时 {mi}分"
        return f"{mi}分"
    except Exception:  # noqa: BLE001
        return ""


@dataclass
class HostMetrics:
    """统一主机指标模型（exec / snmp / ebpf 共用，前端字段稳定）。

    ``syscall_rate`` 为 eBPF 增量指标（每秒 syscall 数），无 eBPF 时为 0，
    属可选扩展字段，前端未使用也不受影响。

    ``ebpf_active`` 为本期新增：是否确有任一指标经内核态 eBPF 采集成功
    （区别于 ``source`` 的 collector 层级语义）。

    ``disk_read_bps`` / ``disk_write_bps`` / ``disk_io_ps`` / ``disk_io_latency_ms``
    为本期新增的磁盘 I/O 增量可选字段，无 eBPF 时均为 0。
    """

    server_id: int = 0
    name: str = ""
    host: str = ""
    status: str = "online"  # online / offline
    cpu_percent: float = 0.0
    mem_percent: float = 0.0
    disk_percent: float = 0.0
    load_1m: float = 0.0
    uptime: str = ""
    hostname: str = ""
    kernel: str = ""
    cpu_model: str = ""
    cpu_cores: int = 0
    mem_total_gb: float = 0.0
    mem_used_gb: float = 0.0
    disk_total_gb: float = 0.0
    disk_used_gb: float = 0.0
    os: str = ""
    source: str = "exec"  # exec / snmp / ebpf
    syscall_rate: float = 0.0
    ebpf_active: bool = False
    disk_read_bps: float = 0.0
    disk_write_bps: float = 0.0
    disk_io_ps: float = 0.0
    disk_io_latency_ms: float = 0.0

    def to_dict(self) -> dict:
        return asdict(self)


def is_ebpf_available() -> bool:
    """探测本机是否可用 eBPF（bcc）。

    仅当平台为 Linux 且能成功导入 bcc 时返回 True；任何异常一律返回 False，
    绝不抛出 import 错误。
    """
    if _platform.system() != "Linux":
        return False
    try:
        import bcc  # noqa: F401
    except Exception:  # noqa: BLE001
        return False
    return True


def _find_config_path() -> Optional[str]:
    """向上查找项目根目录下的 config.yaml（最多向上 4 层）。"""
    try:
        here = os.path.dirname(os.path.abspath(__file__))
        cur = here
        for _ in range(4):
            cand = os.path.join(cur, "config.yaml")
            if os.path.exists(cand):
                return cand
            cur = os.path.dirname(cur)
    except Exception:  # noqa: BLE001
        pass
    return None


_CONFIG_CACHE: Optional[bool] = None


def is_ebpf_enabled() -> bool:
    """读取 ``config.yaml`` 的 ``ebpf.enabled`` 开关（默认 True）。

    解析失败、文件缺失或键缺失时一律安全回退为 True（默认可用）。
    结果缓存于模块级 ``_CONFIG_CACHE``，避免每次采集重复解析配置。
    """
    global _CONFIG_CACHE
    if _CONFIG_CACHE is not None:
        return _CONFIG_CACHE
    enabled = True
    try:
        import yaml

        path = _find_config_path()
        if path and os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                data = yaml.safe_load(f) or {}
            enabled = bool(data.get("ebpf", {}).get("enabled", True))
    except Exception as e:  # noqa: BLE001
        logger.warning("读取 ebpf 配置失败，使用默认 enabled=True: %s", e)
        enabled = True
    _CONFIG_CACHE = enabled
    return enabled


def is_remote_ebpf_available(executor: Any = None) -> bool:
    """探测远程主机是否可用 eBPF（目标机已安装 bcc）。

    best-effort：通过 executor 在远程执行探测命令（仅检查 bcc 是否可 import），
    先试普通 ``python3``，失败再试 ``sudo -n python3``（非交互 NOPASSWD）。
    **绝不**自动安装 bcc；``sudo`` 需密码则静默失败（非 0 退出，无提示）。
    executor 为空或任何异常时返回 False。
    """
    if executor is None:
        return False

    probe = (
        "command -v python3 >/dev/null 2>&1 && python3 -c 'import bcc' 2>/dev/null "
        "&& echo __ebpf_ok__ || echo __ebpf_no__"
    )
    # 先试普通 python3
    try:
        r = executor.exec_sync(probe, timeout=8)
        if "__ebpf_ok__" in (r.get("stdout") or ""):
            return True
    except Exception:  # noqa: BLE001
        pass
    # best-effort：非 root 但具 sudo -n（NOPASSWD）权限时再试一次
    try:
        r = executor.exec_sync(f"sudo -n {probe}", timeout=8)
        if "__ebpf_ok__" in (r.get("stdout") or ""):
            return True
    except Exception:  # noqa: BLE001
        pass
    return False


def is_remote_ebpf_enabled() -> bool:
    """读取 ``config.yaml`` 的 ``ebpf.remote_enabled`` 开关（默认继承 ``ebpf.enabled``）。

    缺省（键缺失 / 解析失败 / 文件缺失）时安全继承 :func:`is_ebpf_enabled`，
    避免破坏现有默认行为。
    """
    try:
        import yaml

        path = _find_config_path()
        if path and os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                data = yaml.safe_load(f) or {}
            remote = data.get("ebpf", {}).get("remote_enabled", None)
            if remote is None:
                return is_ebpf_enabled()
            return bool(remote)
    except Exception as e:  # noqa: BLE001
        logger.warning("读取 ebpf.remote_enabled 失败，继承 ebpf.enabled: %s", e)
        return is_ebpf_enabled()
    return is_ebpf_enabled()


def _remote_ebpf_use_sudo(executor: Any) -> bool:
    """best-effort 探测目标机是否需 ``sudo -n`` 才能 import bcc。

    仅当普通 ``python3 -c 'import bcc'`` 失败、且 ``sudo -n python3 -c 'import bcc'``
    成功时返回 True；任何异常 / ``sudo`` 需密码都返回 False（静默降级，绝不提示密码）。
    """
    if executor is None:
        return False
    try:
        plain = executor.exec_sync(
            "python3 -c 'import bcc' 2>/dev/null && echo __ok__ || echo __no__",
            timeout=8,
        )
        if "__ok__" in (plain.get("stdout") or ""):
            return False
        sudo = executor.exec_sync(
            "sudo -n python3 -c 'import bcc' 2>/dev/null && echo __ok__ || echo __no__",
            timeout=8,
        )
        return "__ok__" in (sudo.get("stdout") or "")
    except Exception:  # noqa: BLE001
        return False


class MetricsCollector(ABC):
    """指标采集器抽象。"""

    @abstractmethod
    def collect(self) -> HostMetrics:
        """采集并返回一个 :class:`HostMetrics`。实现需保证不抛未捕获异常。"""
        raise NotImplementedError


class PsutilMetricsCollector(MetricsCollector):
    """本机采集：psutil + platform（无 eBPF 时的兜底，跨平台可用）。"""

    def collect(self) -> HostMetrics:
        m = HostMetrics(
            server_id=0,
            name="本机",
            host="localhost",
            status="online",
            source="exec",
        )
        try:
            import psutil

            m.cpu_percent = _safe_float(psutil.cpu_percent(interval=0))
            vm = psutil.virtual_memory()
            m.mem_percent = _safe_float(vm.percent)
            m.mem_total_gb = round(vm.total / (1024**3), 2)
            m.mem_used_gb = round(vm.used / (1024**3), 2)
            du = psutil.disk_usage("/")
            m.disk_percent = _safe_float(du.percent)
            m.disk_total_gb = round(du.total / (1024**3), 2)
            m.disk_used_gb = round(du.used / (1024**3), 2)
            try:
                if hasattr(os, "getloadavg"):
                    m.load_1m = round(float(os.getloadavg()[0]), 2)
            except Exception:  # noqa: BLE001
                m.load_1m = 0.0
        except Exception as e:  # noqa: BLE001
            logger.warning("本机 psutil 指标采集部分失败: %s", e)

        try:
            m.hostname = _platform.node()
            m.kernel = _platform.release()
            m.os = f"{_platform.system()} {_platform.version()}".strip()
            m.cpu_model = _platform.processor() or ""
            m.cpu_cores = _cpu_count()
            m.uptime = _format_uptime(_boot_time())
        except Exception as e:  # noqa: BLE001
            logger.warning("本机主机信息采集失败: %s", e)

        return m


class EBPFMetricsCollector(MetricsCollector):
    """本机 Linux 采集：优先 eBPF（bcc），失败时降级 psutil。

    仅当 ``is_ebpf_available()`` 且 ``is_ebpf_enabled()`` 为 True 时才由工厂实例化；
    collect() 内部仍做二次保护与指标级降级。
    """

    def collect(self) -> HostMetrics:
        if not is_ebpf_available() or not is_ebpf_enabled():
            return PsutilMetricsCollector().collect()
        try:
            return self._collect_via_ebpf()
        except Exception as e:  # noqa: BLE001
            logger.warning("eBPF 本机采集失败，降级 psutil: %s", e)
            return PsutilMetricsCollector().collect()

    def _collect_via_ebpf(self) -> HostMetrics:
        import bcc  # noqa: F401  (已在 is_ebpf_available 校验)

        # 基础 host 级指标先由 psutil 兜底（磁盘空间占用、主机信息、各类探针失败回退）。
        m = PsutilMetricsCollector().collect()
        m.source = "ebpf"

        try:
            from .ebpf_probes import collect_ebpf_metrics

            merged, any_ok = collect_ebpf_metrics(window=1.0)
            for key, value in merged.items():
                setattr(m, key, value)
            m.ebpf_active = any_ok
        except Exception as e:  # noqa: BLE001
            logger.warning("eBPF 全量采集异常，已回退 psutil 基础指标: %s", e)
            m.ebpf_active = False

        return m


# 远程采集脚本：一次性输出 KEY=VALUE 行，便于解析。
# 使用 free -k / df -P -k 明确单位，并对 Use% 去掉 % 号，兼容 CentOS 7 等老系统。
_REMOTE_COLLECT_CMD = r"""set +e
CPU_IDLE=$(top -bn1 2>/dev/null | awk -F',' '/%Cpu\(s\)/{for(i=1;i<=NF;i++) if($i ~ /id/) {gsub(/[^0-9.]/,"",$i); print $i; exit}}')
[ -n "$CPU_IDLE" ] && echo "CPU=$(awk "BEGIN{printf \"%.2f\", 100-$CPU_IDLE}")" || echo "CPU=$(top -bn1 2>/dev/null | awk -F',' '/%Cpu/{print $1}' | awk '{print $2}' | tr -d ' ')"
echo "MEM=$(free -k 2>/dev/null | awk '/^Mem:/{t=$2; u=$3; printf "%.2f %.0f %.0f", (t>0?u/t*100:0), t*1024, u*1024}')"
echo "DISK=$(df -P -k / 2>/dev/null | awk 'NR==2{p=$5; gsub(/%/,"",p); printf "%.2f %d %d", p, $2*1024, $3*1024}')"
echo "LOAD=$(awk '{print $1}' /proc/loadavg 2>/dev/null)"
echo "HOST=$(hostname 2>/dev/null)"
echo "KERNEL=$(uname -r 2>/dev/null)"
echo "OS=$( (. /etc/os-release 2>/dev/null && echo $PRETTY_NAME) || uname -s)"
echo "UPTIME=$(uptime -p 2>/dev/null || cat /proc/uptime 2>/dev/null | awk '{printf "%.0f s", $1}')"
echo "CPU_MODEL=$(grep -m1 'model name' /proc/cpuinfo 2>/dev/null | sed 's/.*: //')"
echo "CORES=$(grep -c ^processor /proc/cpuinfo 2>/dev/null)"
"""


class SshMetricsCollector(MetricsCollector):
    """远程采集：经 executor 执行 shell 命令（无 eBPF / 无 Agent 兜底）。"""

    def __init__(self, executor: Any = None) -> None:
        self.executor = executor

    def collect(self) -> HostMetrics:
        m = HostMetrics(status="offline", source="exec")
        if self.executor is None:
            return m

        # 先探连通性：不可达直接 offline
        try:
            probe = self.executor.exec_sync("echo __sp_probe_ok__", timeout=5)
            if probe.get("exit_code") != 0:
                return m
        except Exception:  # noqa: BLE001
            return m

        try:
            r = self.executor.exec_sync(_REMOTE_COLLECT_CMD, timeout=12)
            # 即使部分命令失败，只要连通就标 online，再尽量解析已有输出
            m.status = "online"
            self._parse_remote_output((r.get("stdout") or ""), m)
        except Exception as e:  # noqa: BLE001
            logger.warning("远程指标采集失败: %s", e)
            m.status = "offline"
        return m

    def _parse_remote_output(self, text: str, m: HostMetrics) -> None:
        for line in text.splitlines():
            if "=" not in line:
                continue
            key, _, val = line.partition("=")
            key = key.strip()
            val = val.strip()
            if key == "CPU":
                m.cpu_percent = _clamp_pct(val)
            elif key == "MEM":
                parts = val.split()
                if len(parts) >= 3:
                    m.mem_percent = _clamp_pct(parts[0])
                    m.mem_total_gb = round(_safe_float(parts[1]) / (1024**3), 2)
                    m.mem_used_gb = round(_safe_float(parts[2]) / (1024**3), 2)
            elif key == "DISK":
                parts = val.split()
                if len(parts) >= 3:
                    m.disk_percent = _clamp_pct(parts[0])
                    m.disk_total_gb = round(_safe_float(parts[1]) / (1024**3), 2)
                    m.disk_used_gb = round(_safe_float(parts[2]) / (1024**3), 2)
            elif key == "LOAD":
                m.load_1m = _safe_float(val)
            elif key == "HOST":
                m.hostname = val
            elif key == "KERNEL":
                m.kernel = val
            elif key == "OS":
                m.os = val
            elif key == "UPTIME":
                m.uptime = val
            elif key == "CPU_MODEL":
                m.cpu_model = val
            elif key == "CORES":
                m.cpu_cores = _safe_int(val)


class EBPFRemoteMetricsCollector(MetricsCollector):
    """远程采集：best-effort 经 SSH 在目标机运行 eBPF 合并脚本采集全量指标。

    仅当 ``is_remote_ebpf_available(executor)`` 与 ``is_remote_ebpf_enabled()``
    均为 True 时才由工厂实例化。采集结构与本机 ``EBPFMetricsCollector`` 对称：
    ``SshMetricsCollector().collect()`` 产出基线（mem/load/磁盘空间/主机信息），
    再叠加远程 eBPF 结果（syscall_rate / cpu_percent / 磁盘 I/O）。

    三层降级（任何一层失败都返回合法 ``HostMetrics``，绝不抛未捕获异常、绝不自动
    安装 bcc）：
      ① 工厂层 / 运行期二次校验不满足 → 直接返回 SSH 基线（source=exec）。
      ② 脚本执行失败 / 超时 / 退出码非 0 / 不可达 → 保留 SSH 基线（指标级）。
      ③ JSON 解析失败 / 字段缺失 → 该类保留 SSH 基线（指标级）。
    """

    def __init__(self, executor: Any = None) -> None:
        self.executor = executor

    def collect(self) -> HostMetrics:
        # 基线：SSH/shell 兜底（mem/load/磁盘空间/主机信息）。先取基线，
        # 后续 eBPF 叠加失败时直接保留该基线，避免重复 SSH 往返。
        m = SshMetricsCollector(self.executor).collect()
        # 运行期二次校验①：基线不可达（离线）→ 直接返回。
        if m.status != "online":
            return m
        # 运行期二次校验②：可用性 / 开关再次确认（工厂层之外的兜底）。
        if not is_remote_ebpf_available(self.executor):
            return m
        if not is_remote_ebpf_enabled():
            return m

        try:
            from .ebpf_probes import render_remote_ebpf_script
            from .ssh_ebpf_runner import RemoteEbpfRunner

            use_sudo = _remote_ebpf_use_sudo(self.executor)
            script = render_remote_ebpf_script(window=1.0, enable_cpu=True)
            vals = RemoteEbpfRunner.run(
                self.executor, script, timeout=20, use_sudo=use_sudo
            )
            # 降级②③：脚本失败 / 解析失败 → vals 为 None 或仅含 _error。
            if vals and self._merge_ebpf(m, vals):
                m.ebpf_active = True
                m.source = "ebpf"  # 数据来源语义：仅当确有 eBPF 字段叠加成功
        except Exception as e:  # noqa: BLE001
            logger.warning("远程 eBPF 采集失败，保留 SSH 基线: %s", e)
        return m

    @staticmethod
    def _merge_ebpf(m: HostMetrics, vals: dict) -> bool:
        """将远端 eBPF JSON 中属于 ``HostMetrics`` 的合法字段叠加到 ``m``。

        仅对 ``vals`` 中存在的、属于 ``HostMetrics`` 字段且非 ``None`` 的键执行
        ``setattr``（指标级降级：缺失字段保留基线值）。``_error`` 等非契约键被忽略。

        Args:
            m: 基线 ``HostMetrics``（就地更新）。
            vals: 远端脚本解析出的字典。

        Returns:
            是否至少有任一 eBPF 字段成功叠加（用于置 ``ebpf_active`` / ``source``）。
        """
        any_ok = False
        for key in (
            "syscall_rate",
            "cpu_percent",
            "disk_read_bps",
            "disk_write_bps",
            "disk_io_ps",
            "disk_io_latency_ms",
        ):
            if key in vals and vals[key] is not None:
                setattr(m, key, _safe_float(vals[key]))
                any_ok = True
        return any_ok


def get_metrics_collector(scope: str = "local", executor: Any = None) -> MetricsCollector:
    """采集器工厂。

    scope="local"  -> 本机：eBPF（bcc）优先（需 is_ebpf_available 且 ebpf.enabled），
                      否则 psutil。
    scope="remote" -> 远程：远程 eBPF（目标机已装 bcc）优先，否则 SSH/shell 兜底。
    """
    if scope == "remote":
        if is_remote_ebpf_available(executor) and is_remote_ebpf_enabled():
            return EBPFRemoteMetricsCollector(executor)
        return SshMetricsCollector(executor)
    # 默认 local
    if is_ebpf_available() and is_ebpf_enabled():
        return EBPFMetricsCollector()
    return PsutilMetricsCollector()


__all__ = [
    "HostMetrics",
    "MetricsCollector",
    "PsutilMetricsCollector",
    "EBPFMetricsCollector",
    "SshMetricsCollector",
    "EBPFRemoteMetricsCollector",
    "is_ebpf_available",
    "is_ebpf_enabled",
    "is_remote_ebpf_available",
    "is_remote_ebpf_enabled",
    "get_metrics_collector",
]
