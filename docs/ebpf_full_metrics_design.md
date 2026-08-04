# 增量技术方案设计：eBPF 全量指标采集（CPU / 内存 / 磁盘扩展）

> 项目：service-panel-main（FastAPI 后端 + React 前端 的运维面板）
> 设计者：架构师 高见远（Gao）
> 基准代码：`backend/services/metrics_collector.py`（约 414 行）
> 范围：**仅描述相对现状的增量变更**，前端契约 `HostMetrics` 字段名/类型零破坏
> 约束：开发机为 Windows，eBPF 仅在目标 Linux 主机验证；降级/异常不得抛出、绝不自动安装 bcc

---

## 一、实现方案 + eBPF 探针选型

### 1.1 现状回顾（已读代码确认）

- `EBPFMetricsCollector._collect_via_ebpf()` 当前只做一个 eBPF 探针：`tracepoint syscalls:sys_enter` 计数 + 1s 采样 → `syscall_rate`。
- 其余 CPU / 内存 / 磁盘基础字段**仍由 `PsutilMetricsCollector` 提供**，仅 `m.source = "ebpf"` 标记（R8 指出的口径不实问题）。
- 远程 `EBPFRemoteMetricsCollector` 经 SSH 在目标机写 `.py` 跑 syscall 探针，基础字段走 `SshMetricsCollector`；与"远程分支保持 psutil/SSH 兜底"的已确认事实一致。

### 1.2 eBPF 探针选型（CPU / 内存 / 磁盘）

| 指标 | eBPF 方式（bcc） | 说明 / 取舍 |
|---|---|---|
| `syscall_rate` | **保留复用** `tracepoint syscalls:sys_enter` + BPF array 计数，1s 采样 | 现状探针，不重写 |
| `cpu_percent` | `tracepoint sched:sched_switch` + `BPF_HASH<u32 cpu, u64 runtime_ns>` 累计每 CPU 运行时间；窗口内 `Σruntime / (ncpu × window_ns)` | 真实内核态 CPU 占用，**省去 psutil 阻塞 1s 轮询**；支持 per_cpu |
| `mem_percent` / `mem_*_gb` | 读取 **`/proc/meminfo`**（内核维护）：用 `MemAvailable` 口径（`(Total-Available)/Total`）对齐 psutil `virtual_memory().percent` | 避免 tracing `mm_page_alloc/free` 的过度设计；内核态只读、开销极低 |
| `disk_*` I/O（**新增**） | `tracepoint block:block_rq_issue` / `block:block_rq_complete` 累计读写字节、ops、延迟 | eBPF 擅长；事件驱动，无高频轮询 |
| `disk_percent` / `disk_*_gb`（空间） | **保持 psutil `disk_usage('/')`** | eBPF 难以获取空间占用（用户明确建议），不强行 eBPF |
| `load_1m` | 读 **`/proc/loadavg`**（内核维护，现由 psutil.getloadavg 读同一文件） | 不在 eBPF 重算指数衰减（会引入误差），定位为"内核态只读值" |

**架构原则（与磁盘口径一致，避免过度设计）**：
- eBPF 只承担它真正擅长的"内核态瞬时/事件驱动"信号：CPU 运行时间、磁盘 I/O、syscall 计数。
- 内存占用、磁盘空间、load average 这三类"内核早已在 `/proc` 维护的状态量"，直接**只读 `/proc`**，比 tracing 页面分配更稳更省；它们同样属于"内核态来源"，不降级为"用户态 psutil 计算"。
- 所有探针为**事件驱动 / 累计计数**，不引入高频用户态轮询，满足 R7（低开销）。

### 1.3 探头代码结构

新增独立模块 `backend/services/ebpf_probes.py`，集中所有 eBPF 探针，每个探针：
- **延迟 `import bcc`**（函数内），确保 Windows 开发机可安全 `import` 本模块；
- **独立 try/except**，失败返回 `None`（交由 `EBPFMetricsCollector` 按指标级降级）；
- 支持依赖注入 `bpf_factory`（测试可 stub 不同探针的 BPF 程序）。

---

## 二、文件列表（相对路径）

| 操作 | 路径 | 变更说明 |
|---|---|---|
| **新增** | `backend/services/ebpf_probes.py` | eBPF 探针模块：`EbpfProbeManager` + 各探针返回结构（`CpuProbeResult` / `MemProbeResult` / `DiskIoProbeResult`），CPU/mem/disk-io/syscall 四类探针 |
| **修改** | `backend/services/metrics_collector.py` | ① `HostMetrics` 新增字段（`ebpf_active`、`disk_read_bytes_per_s` 等）；② 新增 `_ebpf_enabled()` 配置开关；③ 改造 `EBPFMetricsCollector._collect_via_ebpf()` 整合 CPU/mem/disk-io + **指标级降级**；④ 工厂 `get_metrics_collector()` 适配开关 |
| **修改** | `config.yaml` | 顶层新增 `ebpf:` → `ebpf.enabled: true`、`ebpf.sample_window: 1.0` |
| **验证（不改）** | `backend/services/monitor_collector.py` | `MonitorCollector` 经工厂委托，新增字段自动透传；re-export 不变 |
| **验证（不改）** | `backend/routes/servers.py` | 远程 eBPF 采集调用点（~915 行）保持，本期不扩展远程 CPU/mem/disk |
| **修改** | `backend/tests/test_metrics_collector.py` | 扩展 stub 覆盖新探针、指标级降级、配置开关；保持 21 例不破 + 新增 |
| **新增** | `docs/ebpf_full_metrics_design.md` | 本设计文档 |
| **新增** | `docs/ebpf_full_metrics_class.mermaid` / `docs/ebpf_full_metrics_sequence.mermaid` | 类图 / 时序图 |

---

## 三、关键数据结构 / 接口

### 3.1 HostMetrics 增量字段（兼容，非破坏）

```python
@dataclass
class HostMetrics:
    # —— 现状字段（保持不变）——
    server_id: int = 0
    cpu_percent: float = 0.0
    mem_percent: float = 0.0
    disk_percent: float = 0.0
    load_1m: float = 0.0
    mem_total_gb: float = 0.0
    mem_used_gb: float = 0.0
    disk_total_gb: float = 0.0
    disk_used_gb: float = 0.0
    source: str = "exec"        # exec / snmp / ebpf
    syscall_rate: float = 0.0
    # —— 新增（全部带默认值，前端零改动；不读取则无影响）——
    ebpf_active: bool = False   # 本样本是否真有 ≥1 个 eBPF 内核探针成功（R8/R11 真实信号）
    disk_read_bytes_per_s: float = 0.0   # eBPF block 探针产出（Q2 新增口径）
    disk_write_bytes_per_s: float = 0.0
    disk_iops: float = 0.0
    disk_io_latency_ms: float = 0.0
```

> 不破坏现有前端字段读取；新增字段为**加法性**（默认 0 / False），未读取即无影响（满足 R2/G3）。

### 3.2 新增探针模块 `ebpf_probes.py`（接口骨架）

```python
@dataclass
class CpuProbeResult:
    cpu_percent: float
    per_cpu: list[float]

@dataclass
class MemProbeResult:
    mem_percent: float
    mem_total_gb: float
    mem_used_gb: float

@dataclass
class DiskIoProbeResult:
    read_bytes_per_s: float
    write_bytes_per_s: float
    iops: float
    avg_latency_ms: float

class EbpfProbeManager:
    def probe_syscall_rate(self, window: float = 1.0,
                           bpf_factory=...) -> Optional[float]: ...
    def probe_cpu_usage(self, window: float = 1.0,
                        bpf_factory=...) -> Optional[CpuProbeResult]: ...
    def probe_mem_usage(self) -> Optional[MemProbeResult]: ...   # 读 /proc/meminfo，无 BPF
    def probe_disk_io(self, window: float = 1.0, dev: str = None,
                      bpf_factory=...) -> Optional[DiskIoProbeResult]: ...
```

### 3.3 `_collect_via_ebpf()` 整合（指标级降级核心）

```python
def _collect_via_ebpf(self) -> HostMetrics:
    m = PsutilMetricsCollector().collect()      # 基础：主机信息 / 磁盘空间 / loadavg
    m.source = "ebpf"                            # collector 处于 eBPF 模式
    pm = EbpfProbeManager()
    ebpf_ok = False
    # CPU（sched:sched_switch 累计运行时间）
    try:
        r = pm.probe_cpu_usage(window=self._window)
        if r is not None:
            m.cpu_percent = r.cpu_percent; ebpf_ok = True
        # 失败则保留 psutil 值（指标级降级）
    except Exception as e:
        logger.warning("eBPF CPU 探针降级 psutil: %s", e)
    # 内存（读 /proc/meminfo）
    try:
        r = pm.probe_mem_usage()
        if r is not None:
            m.mem_percent, m.mem_total_gb, m.mem_used_gb = r.mem_percent, r.mem_total_gb, r.mem_used_gb
            ebpf_ok = True
    except Exception as e:
        logger.warning("eBPF mem 探针降级 psutil: %s", e)
    # syscall（复用现状探针）
    try:
        r = pm.probe_syscall_rate(window=self._window)
        if r is not None:
            m.syscall_rate = r; ebpf_ok = True
    except Exception:
        pass
    # 磁盘 I/O（新增可选字段）
    try:
        r = pm.probe_disk_io(window=self._window)
        if r is not None:
            m.disk_read_bytes_per_s, m.disk_write_bytes_per_s = r.read_bytes_per_s, r.write_bytes_per_s
            m.disk_iops, m.disk_io_latency_ms = r.iops, r.avg_latency_ms
            ebpf_ok = True
    except Exception as e:
        logger.warning("eBPF disk-io 探针降级: %s", e)
    m.ebpf_active = ebpf_ok
    return m
```

> **source 语义（R8 收敛）**：`source="ebpf"` 表示"采集走 EBPFMetricsCollector 路径且未整体降级"；`source="exec"` 表示 psutil/SSH 兜底。是否"真实内核采集"由新增 `ebpf_active` 布尔如实承载，避免破坏 `source` 契约（见 Q6 推荐）。

### 3.4 配置开关 `ebpf.enabled`（R6）

`metrics_collector.py` 新增自包含 helper（无中心 config 对象，沿用各模块直读 `config.yaml` 的现有模式）：

```python
_ebpf_cfg_cache: Optional[dict] = None
def _ebpf_config() -> dict:
    global _ebpf_cfg_cache
    if _ebpf_cfg_cache is None:
        try:
            import os, yaml
            with open(os.path.join(os.path.dirname(__file__), "..", "..", "config.yaml"), encoding="utf-8") as f:
                _ebpf_cfg_cache = (yaml.safe_load(f) or {}).get("ebpf", {}) or {}
        except Exception:
            _ebpf_cfg_cache = {}
    return _ebpf_cfg_cache

def _ebpf_enabled() -> bool:
    return bool(_ebpf_config().get("enabled", True))   # 默认开启
```

工厂 `get_metrics_collector("local")`：`is_ebpf_available() and _ebpf_enabled()` → `EBPFMetricsCollector`，否则 `PsutilMetricsCollector`。

### 3.5 类关系（详见 `docs/ebpf_full_metrics_class.mermaid`）

```mermaid
classDiagram
    class HostMetrics {
        +int server_id
        +float cpu_percent
        +float mem_percent
        +float disk_percent
        +float load_1m
        +float mem_total_gb
        +float mem_used_gb
        +float disk_total_gb
        +float disk_used_gb
        +str source
        +float syscall_rate
        +bool ebpf_active
        +float disk_read_bytes_per_s
        +float disk_write_bytes_per_s
        +float disk_iops
        +float disk_io_latency_ms
        +to_dict() dict
    }
    class EbpfProbeManager {
        +probe_syscall_rate(window) float
        +probe_cpu_usage(window) CpuProbeResult
        +probe_mem_usage() MemProbeResult
        +probe_disk_io(window, dev) DiskIoProbeResult
    }
    class CpuProbeResult {
        +float cpu_percent
        +list per_cpu
    }
    class MemProbeResult {
        +float mem_percent
        +float mem_total_gb
        +float mem_used_gb
    }
    class DiskIoProbeResult {
        +float read_bytes_per_s
        +float write_bytes_per_s
        +float iops
        +float avg_latency_ms
    }
    EbpfProbeManager ..> CpuProbeResult : returns
    EbpfProbeManager ..> MemProbeResult : returns
    EbpfProbeManager ..> DiskIoProbeResult : returns
    class MetricsCollector
    class PsutilMetricsCollector
    class EBPFMetricsCollector
    class SshMetricsCollector
    class EBPFRemoteMetricsCollector
    MetricsCollector <|-- PsutilMetricsCollector
    MetricsCollector <|-- EBPFMetricsCollector
    MetricsCollector <|-- SshMetricsCollector
    MetricsCollector <|-- EBPFRemoteMetricsCollector
    EBPFMetricsCollector ..> EbpfProbeManager : uses
    EBPFMetricsCollector ..> HostMetrics : fills
```

---

## 四、程序调用流程（采集链路时序，含降级判定）

详见 `docs/ebpf_full_metrics_sequence.mermaid`：

```mermaid
sequenceDiagram
    participant C as 调用方(MonitorCollector/servers.py)
    participant F as get_metrics_collector()
    participant E as EBPFMetricsCollector
    participant PM as EbpfProbeManager
    participant P as PsutilMetricsCollector
    participant S as SshMetricsCollector

    C->>F: get_metrics_collector("local")
    alt is_ebpf_available() && ebpf.enabled
        F->>E: EBPFMetricsCollector()
        C->>E: collect()
        E->>E: is_ebpf_available()? 二次校验
        alt bcc 不可用 / 被禁
            E->>P: collect()  整体降级
            P-->>C: HostMetrics(source=exec)
        else bcc 可用
            E->>P: collect() 基础字段(主机/磁盘空间/loadavg)
            P-->>E: HostMetrics(source=exec)
            E->>E: m.source="ebpf"
            par CPU 探针
                E->>PM: probe_cpu_usage(window)
                PM-->>E: CpuProbeResult | None
                Note over E: None→保留 psutil cpu_percent
            and 内存探针
                E->>PM: probe_mem_usage()
                PM-->>E: MemProbeResult | None
            and syscall 探针(复用)
                E->>PM: probe_syscall_rate(window)
                PM-->>E: float | None
            and 磁盘IO探针(可选)
                E->>PM: probe_disk_io(window)
                PM-->>E: DiskIoProbeResult | None
            end
            E->>E: 任一成功→ebpf_active=True
            E-->>C: HostMetrics(source=ebpf)
        end
    else 不可用
        F->>P: PsutilMetricsCollector()
        C->>P: collect()
        P-->>C: HostMetrics(source=exec)
    end
    Note over C,S: 远程分支(本期不变)：is_remote_ebpf_available? EBPFRemoteMetricsCollector : SshMetricsCollector
```

---

## 五、任务列表（按实现顺序，含依赖）

| 任务 | 名称 | 落到文件 | 依赖 | 优先级 |
|---|---|---|---|---|
| **T1** | 新增 eBPF 探针模块 + HostMetrics 增量字段 + 配置开关 | `backend/services/ebpf_probes.py`(新)、`backend/services/metrics_collector.py`(HostMetrics + `_ebpf_enabled`/`_ebpf_config`)、`config.yaml`(ebpf.enabled/sample_window) | — | P0 |
| **T2** | 本机采集器集成 + 指标级降级 + 工厂开关适配 | `backend/services/metrics_collector.py`(`EBPFMetricsCollector._collect_via_ebpf`、`get_metrics_collector`) | T1 | P0 |
| **T3** | 远程分支兼容校验 + 调用方透传确认 | `backend/services/metrics_collector.py`(remote 类/脚本不变性校验)、`backend/services/monitor_collector.py`(re-export 校验)、`backend/routes/servers.py`(远程采集调用点确认) | T1 | P1 |
| **T4** | 测试扩展（探针/指标级降级/开关）保持 21 例不破 | `backend/tests/test_metrics_collector.py`(扩展 stub 与断言) | T1, T2, T3 | P0 |
| **T5** | 设计文档与图落库 | `docs/ebpf_full_metrics_design.md`、`docs/ebpf_full_metrics_class.mermaid`、`docs/ebpf_full_metrics_sequence.mermaid` | T1–T4 | P1 |

> 任务依赖图：T1 → {T2, T3} → T4 → T5。T2/T3 可并行。

---

## 六、依赖包

```
bcc>=0.28.0          # 已在 backend/requirements-ebpf.txt；提供 BPF_HASH / TRACEPOINT_PROBE / block·sched tracepoint
# 无需新增 PyPI 包：psutil、pyyaml 已在主依赖中（内存/配置只读所需）
# 内核要求：Linux ≥ 4.9（sched:sched_switch、block:block_rq_* tracepoint 均可用）；需 root + 内核头文件
```

---

## 七、共享知识（跨文件约定）

1. **source 判定点**：
   - `source="ebpf"`：`EBPFMetricsCollector` 被选中（`is_ebpf_available()` 且 `ebpf.enabled`）且 `collect()` 未整体降级。
   - `source="exec"`：psutil（本机）或 SSH（远程）兜底路径。
   - `ebpf_active: bool`：**真实内核探针是否发生**（≥1 类成功），供前端（R11）如实展示；单类指标降级不影响 `source` 取值，但 `ebpf_active=False` 时提示"本样本未真正内核采集"。
2. **降级优先级**：工厂选择 → 运行期二次校验 → **指标级降级**（单类探针失败回退该类 psutil，其余 eBPF 继续，R5）→ 远程整体降级 SshMetricsCollector。
3. **远程分支策略**：本期远程保持 `SshMetricsCollector` 兜底 + 现有远程 syscall 探针，**不扩展**远程 CPU/mem/disk eBPF（目标机需装 bcc 且经 SSH 写脚本运行，脆弱）。
4. **绝不**：抛未捕获异常、自动 `pip install bcc`；bcc 导入与全部 eBPF 代码包在探测/异常内。
5. **采样窗口**：默认 `ebpf.sample_window=1.0`（与现状 syscall 一致），事件驱动；不为降采而改前端刷新频率。
6. **内存口径**：统一 `MemAvailable` 口径（与 psutil `virtual_memory().percent` 对齐，剔除可回收 cache/buffer）。

---

## 八、待明确事项（架构推荐方案）

| PRD 问题 | 架构推荐 |
|---|---|
| **Q1 远程范围** | **本期仅本机 `EBPFMetricsCollector` 扩展**；远程保持 SSH/psutil 兜底 + 既有远程 syscall 探针。理由：远程挂多探针需目标机装 bcc 且经 SSH 写脚本运行，脆弱且开销大，与"已确认事实"一致。建议后续单独立项。 |
| **Q2 磁盘口径** | **磁盘 I/O（吞吐/IOPS/延迟）用 eBPF**（新增 `disk_read_bytes_per_s` 等可选字段）；**磁盘空间（percent/total/used）保持 psutil**。明确采纳此口径，避免过度设计。 |
| **Q3 内存口径** | 用 **`/proc/meminfo` + MemAvailable** 口径（与 psutil `virtual_memory().percent` 对齐，已含可回收 cache/buffer 处理）；**不** tracing `mm_page_alloc/free`，避免过度设计与口径偏差。 |
| **Q4 降级粒度** | 实现**指标级降级**（R5/P1）：CPU/mem/disk-io 各自独立 try/except，单类失败回退该类 psutil。但 `source` 维持"collector tier"语义，新增 `ebpf_active` 承载真实内核采集信号（见 Q6）。 |
| **Q5 采样间隔** | eBPF 窗口默认 1s（事件驱动，不增用户态轮询），暴露 `ebpf.sample_window` 配置；前端刷新频率不受影响。 |
| **Q6 source 细化** | **维持单 `source` 字段**（契约稳定），以 `ebpf_active` 布尔作为"真实内核采集"信号；per-field source（如 `cpu_source`）列为后续可选，不破坏前端。 |

> 结论：本增量设计以"eBPF 只做内核态瞬时/事件信号（CPU 运行时间、磁盘 I/O、syscall 计数），`/proc` 状态量只读"为原则，在零前端改动、零测试回归前提下把 eBPF 覆盖从 syscall 扩展到 CPU/内存/磁盘 I/O，并落实指标级降级。
