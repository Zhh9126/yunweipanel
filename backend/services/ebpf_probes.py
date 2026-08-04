"""eBPF 探针模块（封装各探针的加载 / 轮询 / 取值与优雅降级）。

依据架构要点，探针选型如下：

- **CPU**：tracepoint ``sched:sched_switch`` 累计各 CPU 任务运行时间，换算 CPU 占用，
  替代 psutil 阻塞式轮询。
- **内存 / load**：只读 ``/proc/meminfo`` 与 ``/proc/loadavg``（内核态伪文件，
  避免 tracing 过度设计），不依赖 bcc。
- **磁盘 I/O**：tracepoint ``block:block_rq_complete``（含 ``block_rq_issue`` 计数），
  采集吞吐 / IOPS 等增量可选字段。
- **syscall**：复用 tracepoint ``syscalls:sys_enter`` 计数（现有实现的探针化）。

设计原则：

- 每个探针独立 ``try/except``，实现**指标级降级**：某类探针失败仅该类回退 psutil，
  其余探针继续生效，而非整体降级。
- 内存 / load 探针不依赖 bcc（只读 ``/proc``），CPU / 磁盘 I/O / syscall 探针仅在
  bcc 可导入时尝试加载。
- 任何失败均静默降级，绝不抛未捕获异常、绝不自动安装 bcc。
"""

from __future__ import annotations

import logging
import os
import textwrap
import time
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)


def _safe_float(v: Any, default: float = 0.0) -> float:
    """安全转 float，失败返回默认值。"""
    try:
        return float(v)
    except Exception:  # noqa: BLE001
        return default


def _safe_int(v: Any, default: int = 0) -> int:
    """安全转 int，失败返回默认值。"""
    try:
        return int(v)
    except Exception:  # noqa: BLE001
        return default


def _cpu_count() -> int:
    """返回 CPU 逻辑核数，失败返回 0。"""
    try:
        return os.cpu_count() or 0
    except Exception:  # noqa: BLE001
        return 0


class EbpfProbe:
    """eBPF 探针基类：封装加载 / 采样 / 取值 / 清理与优雅降级。

    子类只需实现 ``_load`` 与 ``_sample``；基类负责异常隔离，确保单个探针失败
    不会影响其他探针（指标级降级）。
    """

    #: 探针名称（用于日志与区分采集源）。
    name: str = "probe"

    def __init__(self) -> None:
        self.bpf: Any = None
        self.ok: bool = False

    # ------------------------------------------------------------------ 生命周期
    def load(self) -> bool:
        """加载探针（创建 BPF 对象 / 校验 /proc 等）。

        Returns:
            加载成功返回 True 并设置 ``ok``；任何异常均置 ``ok=False`` 并返回 False。
        """
        try:
            self._load()
            self.ok = True
        except Exception as e:  # noqa: BLE001
            logger.warning("[ebpf] 探针 %s 加载失败，将降级: %s", self.name, e)
            self.ok = False
        return self.ok

    def sample(self, window: float = 1.0) -> Dict[str, Any]:
        """采样 ``window`` 秒，返回该探针贡献的指标字典。

        Returns:
            成功返回待合并到 :class:`HostMetrics` 的指标；失败返回空字典（降级）。
        """
        if not self.ok:
            return {}
        try:
            return self._sample(window) or {}
        except Exception as e:  # noqa: BLE001
            logger.warning("[ebpf] 探针 %s 采样失败，将降级: %s", self.name, e)
            self.ok = False
            return {}

    def cleanup(self) -> None:
        """释放 BPF 资源；失败静默忽略。"""
        if self.bpf is not None:
            try:
                self.bpf.cleanup()
            except Exception:  # noqa: BLE001
                pass
            self.bpf = None

    # ------------------------------------------------------------------ 子类实现
    def _load(self) -> None:  # pragma: no cover - 子类实现
        raise NotImplementedError

    def _sample(self, window: float) -> Dict[str, Any]:  # pragma: no cover
        raise NotImplementedError


class SyscallProbe(EbpfProbe):
    """syscall 计数探针（tracepoint ``syscalls:sys_enter``）。

    采样 1 秒得到每秒 syscall 数，作为 eBPF 增量指标 ``syscall_rate``。
    """

    name = "syscall"

    _BPF_TEXT = """
    BPF_TABLE("array", u64, u64, 1, "syscall_count");
    TRACEPOINT_PROBE(syscalls, sys_enter) {
        u64 *c = syscall_count.lookup(&(int){0});
        if (c) lock_xadd(c, 1);
        return 0;
    }
    """

    def _load(self) -> None:
        import bcc  # noqa: F401

        self.bpf = bcc.BPF(text=self._BPF_TEXT)

    def _sample(self, window: float) -> Dict[str, Any]:
        start = self.bpf["syscall_count"][0].value
        time.sleep(window)
        end = self.bpf["syscall_count"][0].value
        # 采样窗口为 window 秒，end-start 即该窗口内的 syscall 总数 == 每秒速率。
        return _compute_syscall(start, end)


class CpuProbe(EbpfProbe):
    """CPU 占用探针（tracepoint ``sched:sched_switch``）。

    累计各 CPU 任务运行时间（busy_ns），换算窗口内 CPU 占用百分比，
    替代 psutil 阻塞式 ``cpu_percent(interval=1)`` 轮询。
    """

    name = "cpu"

    _BPF_TEXT = """
    BPF_HASH(cpu_start, u32, u64);
    BPF_ARRAY(stats, u64, 1);

    TRACEPOINT_PROBE(sched, sched_switch) {
        u64 ts = bpf_ktime_get_ns();
        u32 cpu = bpf_get_smp_processor_id();
        u64 *s = cpu_start.lookup(&cpu);
        if (s) {
            u64 delta = ts - *s;
            stats.increment(0, delta);
        }
        cpu_start.update(&cpu, &ts);
        return 0;
    }
    """

    def _load(self) -> None:
        import bcc  # noqa: F401

        self.bpf = bcc.BPF(text=self._BPF_TEXT)

    def _sample(self, window: float) -> Dict[str, Any]:
        nrcpus = _cpu_count() or 1
        start = self.bpf["stats"][0].value
        time.sleep(window)
        end = self.bpf["stats"][0].value
        return _compute_cpu(start, end, window, nrcpus)


class MemoryProbe(EbpfProbe):
    """内存 / 负载探针：只读 ``/proc/meminfo`` 与 ``/proc/loadavg``。

    不依赖 bcc（内核态伪文件），避免 tracing 过度设计；非 Linux 平台（无 /proc）
    加载即失败，由调用方回退 psutil。
    """

    name = "mem"

    def _load(self) -> None:
        if not os.path.exists("/proc/meminfo") or not os.path.exists("/proc/loadavg"):
            raise FileNotFoundError("/proc 不可用（非 Linux 平台）")

    def _sample(self, window: float) -> Dict[str, Any]:
        out: Dict[str, Any] = {}
        mem = self._read_meminfo()
        if mem:
            total = mem.get("MemTotal", 0.0)
            avail = mem.get("MemAvailable", total - mem.get("MemFree", 0.0))
            used = max(0.0, total - avail)
            pct = round(used / total * 100.0, 2) if total else 0.0
            out["mem_percent"] = max(0.0, min(100.0, pct))
            # /proc/meminfo 单位为 kB：kB -> GB 即除以 1024**2。
            out["mem_total_gb"] = round(total / (1024**2), 2)
            out["mem_used_gb"] = round(used / (1024**2), 2)
        load = self._read_loadavg()
        if load is not None:
            out["load_1m"] = round(load, 2)
        return out

    @staticmethod
    def _read_meminfo() -> Dict[str, float]:
        data: Dict[str, float] = {}
        try:
            with open("/proc/meminfo", encoding="utf-8") as f:
                for line in f:
                    parts = line.split(":", 1)
                    if len(parts) != 2:
                        continue
                    key = parts[0].strip()
                    val = parts[1].strip().split()
                    if val:
                        data[key] = _safe_float(val[0])  # 单位 kB
        except Exception:  # noqa: BLE001
            return {}
        return data

    @staticmethod
    def _read_loadavg() -> Optional[float]:
        try:
            with open("/proc/loadavg", encoding="utf-8") as f:
                return _safe_float(f.read().split()[0])
        except Exception:  # noqa: BLE001
            return None


class DiskIoProbe(EbpfProbe):
    """磁盘 I/O 探针（tracepoint ``block:block_rq_*``）。

    采集增量可选字段：读 / 写吞吐（bytes/s）、IOPS（请求数/s）、平均延迟（ms）。
    磁盘**空间占用**仍由 psutil 提供，本探针只负责 I/O 维度。
    """

    name = "disk_io"

    _BPF_TEXT = """
    BPF_ARRAY(io_stats, u64, 3);  // [0]=read_bytes [1]=write_bytes [2]=io_count

    TRACEPOINT_PROBE(block, block_rq_issue) {
        io_stats.increment(2, 1);
        return 0;
    }

    TRACEPOINT_PROBE(block, block_rq_complete) {
        u64 bytes = args->nr_sector * 512;
        char rw = args->rwbs[0];
        if (rw == 'R') io_stats.increment(0, bytes);
        else if (rw == 'W') io_stats.increment(1, bytes);
        return 0;
    }
    """

    def _load(self) -> None:
        import bcc  # noqa: F401

        self.bpf = bcc.BPF(text=self._BPF_TEXT)

    def _sample(self, window: float) -> Dict[str, Any]:
        c = self.bpf["io_stats"]
        r0 = _safe_float(c[0].value)
        w0 = _safe_float(c[1].value)
        i0 = _safe_float(c[2].value)
        time.sleep(window)
        r1 = _safe_float(c[0].value)
        w1 = _safe_float(c[1].value)
        i1 = _safe_float(c[2].value)
        return _compute_disk(r0, w0, i0, r1, w1, i1, window)


# ---------------------------------------------------------------------------
# 采样数学（纯函数，本地 sample() 与远端生成脚本共用，消除数值口径漂移）
# ---------------------------------------------------------------------------


def _compute_syscall(sc0: float, sc1: float) -> Dict[str, Any]:
    """计算 syscall 每秒速率（窗口内 syscall 增量）。

    Args:
        sc0: 窗口起始 syscall 计数。
        sc1: 窗口结束 syscall 计数。

    Returns:
        ``{"syscall_rate": ...}``，恒为非负浮点。
    """
    return {"syscall_rate": max(0.0, float(sc1 - sc0))}


def _compute_cpu(c0: float, c1: float, window: float, nrcpus: int) -> Dict[str, Any]:
    """由 busy_ns 增量换算窗口内 CPU 占用百分比。

    Args:
        c0: 窗口起始累计 busy_ns。
        c1: 窗口结束累计 busy_ns。
        window: 采样窗口秒数。
        nrcpus: 逻辑 CPU 核数。

    Returns:
        ``{"cpu_percent": ...}``，取值 [0, 100]，保留两位小数。
    """
    busy_ns = max(0.0, float(c1 - c0))
    total_ns = window * (nrcpus or 1) * 1e9
    cpu_percent = min(100.0, busy_ns / total_ns * 100.0) if total_ns else 0.0
    return {"cpu_percent": round(cpu_percent, 2)}


def _compute_disk(
    r0: float,
    w0: float,
    i0: float,
    r1: float,
    w1: float,
    i1: float,
    window: float,
) -> Dict[str, Any]:
    """由磁盘 I/O 计数增量换算吞吐 / IOPS。

    Args:
        r0/w0/i0: 窗口起始 读字节 / 写字节 / IO 请求数 计数。
        r1/w1/i1: 窗口结束对应计数。
        window: 采样窗口秒数。

    Returns:
        ``{"disk_read_bps", "disk_write_bps", "disk_io_ps", "disk_io_latency_ms"}``。
        平均延迟在无可靠逐请求时间戳时记为 0（保持口径透明）。
    """
    w = window or 1.0
    return {
        "disk_read_bps": round(max(0.0, r1 - r0) / w, 2),
        "disk_write_bps": round(max(0.0, w1 - w0) / w, 2),
        "disk_io_ps": round(max(0.0, i1 - i0) / w, 2),
        "disk_io_latency_ms": 0.0,
    }


def render_remote_ebpf_script(window: float = 1.0, enable_cpu: bool = True) -> str:
    """生成自包含的远端 eBPF 采集脚本（字符串）。

    复用同一份 C 探针定义（``SyscallProbe`` / ``CpuProbe`` / ``DiskIoProbe`` 的
    ``_BPF_TEXT``）与同一套采样数学（``_compute_*``），经 SSH 以 stdin 管道喂入
    目标机执行（不落盘、无 agent），单次 1s 窗口采样后以**单行 JSON** 输出到 stdout，
    由 :class:`backend.services.ssh_ebpf_runner.RemoteEbpfRunner` 解析。

    脚本形态（与本机 ``_sample`` 同源，杜绝本地/远端逻辑漂移）：
      - import bcc 失败 → 输出 ``{"_error": ...}`` 并 ``sys.exit(0)``，让 runner
        走「无 eBPF 键 → 全基线」降级，而非非 0 退出。
      - 采样数学内联，严格对齐 ``_compute_*`` 公式。

    Args:
        window: 采样窗口秒数（默认 1.0）。
        enable_cpu: 是否包含 CPU 探针（``sched:sched_switch``），可单独禁用（R12）。

    Returns:
        可直接经 SSH stdin 管道执行的 Python 脚本源码字符串。
    """
    syscall_text = textwrap.dedent(SyscallProbe._BPF_TEXT).strip()
    cpu_text = textwrap.dedent(CpuProbe._BPF_TEXT).strip() if enable_cpu else ""
    disk_text = textwrap.dedent(DiskIoProbe._BPF_TEXT).strip()

    # 表名天然不冲突：syscall_count(数组) / cpu_start(哈希)+stats(数组) /
    # io_stats(数组, 3)。合并为单个 BPF 对象的 tracepoint 集合。
    bpf_parts = [syscall_text]
    if enable_cpu:
        bpf_parts.append(cpu_text)
    bpf_parts.append(disk_text)
    bpf_text = "\n\n".join(bpf_parts)

    # CPU 采样行（仅 enable_cpu 时插入），与脚本其余采样体同列（column 0）。
    cpu_sample = (
        'cpu0 = b["stats"][0].value\n'
        'cpu1 = b["stats"][0].value\n'
        if enable_cpu
        else ""
    )

    script = f'''import json, os, sys, time
try:
    from bcc import BPF
except Exception as exc:                      # noqa: BLE001
    print(json.dumps({{"_error": "bcc_unavailable: %s" % exc}}))
    sys.exit(0)

WINDOW = {window!r}
ENABLE_CPU = {enable_cpu!r}

BPF_TEXT = r\'\'\'
{bpf_text}
\'\'\'

b = BPF(text=BPF_TEXT)
sc0 = b["syscall_count"][0].value
{cpu_sample}r0, w0, i0 = b["io_stats"][0].value, b["io_stats"][1].value, b["io_stats"][2].value

time.sleep(WINDOW)

sc1 = b["syscall_count"][0].value
{cpu_sample}r1, w1, i1 = b["io_stats"][0].value, b["io_stats"][1].value, b["io_stats"][2].value
b.cleanup()

nrcpus = os.cpu_count() or 1
busy_ns = max(0.0, float(cpu1 - cpu0)) if ENABLE_CPU else 0.0
total_ns = WINDOW * nrcpus * 1e9
out = {{
    "syscall_rate": max(0.0, float(sc1 - sc0)),
    "cpu_percent": round(min(100.0, busy_ns / total_ns * 100.0), 2) if ENABLE_CPU else None,
    "disk_read_bps": round(max(0.0, r1 - r0) / WINDOW, 2),
    "disk_write_bps": round(max(0.0, w1 - w0) / WINDOW, 2),
    "disk_io_ps": round(max(0.0, i1 - i0) / WINDOW, 2),
    "disk_io_latency_ms": 0.0,
}}
print(json.dumps(out))
'''
    return script


def collect_ebpf_metrics(window: float = 1.0) -> tuple[Dict[str, Any], bool]:
    """加载全部探针并采样，返回 ``(指标字典, 是否有任一探针成功采集)``。

    实现**指标级降级**：每个探针独立加载 / 采样，单探针失败仅该类指标缺失
    （由调用方保留 psutil 兜底值），不影响其余探针。

    Args:
        window: 采样窗口秒数（默认 1.0）。

    Returns:
        (merged, any_ok)：
        - merged: 待合并到 :class:`HostMetrics` 的指标字典（键为 HostMetrics 字段名）。
        - any_ok: 是否有至少一个探针通过内核态成功采集。
    """
    probes: list[EbpfProbe] = [
        SyscallProbe(),
        CpuProbe(),
        MemoryProbe(),
        DiskIoProbe(),
    ]
    merged: Dict[str, Any] = {}
    any_ok = False
    try:
        for probe in probes:
            if probe.load():
                vals = probe.sample(window)
                if vals:
                    merged.update(vals)
                    any_ok = True
    except Exception as e:  # noqa: BLE001
        logger.warning("[ebpf] 全量探针采集异常，已部分降级: %s", e)
    finally:
        for probe in probes:
            probe.cleanup()
    return merged, any_ok


__all__ = [
    "EbpfProbe",
    "SyscallProbe",
    "CpuProbe",
    "MemoryProbe",
    "DiskIoProbe",
    "collect_ebpf_metrics",
    "render_remote_ebpf_script",
    "_compute_syscall",
    "_compute_cpu",
    "_compute_disk",
]
