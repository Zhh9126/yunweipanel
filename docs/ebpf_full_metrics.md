# eBPF 全量指标采集（实现文档）

> 增量于 `backend/services/metrics_collector.py`。本机 Linux 主指标由 eBPF 内核态采集，
> 非 Linux / 无 bcc / 非 root / 运行期失效等场景无缝降级 psutil。前端字段契约不变。

## 1. 探针选型

| 指标 | 探针 | 说明 |
| --- | --- | --- |
| CPU 占用 | `sched:sched_switch` | 累计各 CPU 任务运行时间（busy_ns）换算占用，替代 psutil 阻塞轮询 |
| 内存占用 | 读 `/proc/meminfo` | 用 `MemAvailable` 估算 used（不含可回收 cache/buffer），不 tracing |
| load | 读 `/proc/loadavg` | 取 1 分钟负载，内核态伪文件 |
| 磁盘 I/O | `block:block_rq_*` | 吞吐 / IOPS 等新增增量字段 |
| syscall | `syscalls:sys_enter` | 复用现有计数实现 |
| 磁盘空间占用 | psutil | eBPF 难以获取，保持 psutil（不属本期内核态采集） |

所有探针封装于 `backend/services/ebpf_probes.py`，基类 `EbpfProbe` 统一加载 / 采样 / 清理，
并做单探针异常隔离。

## 2. 降级策略（三层）

1. **工厂层**：`get_metrics_collector` 依据 `is_ebpf_available()` + `ebpf.enabled` 决定返回 eBPF / psutil 采集器。
2. **运行期二次校验**：`EBPFMetricsCollector.collect()` 再次校验可用性与开关。
3. **指标级降级**：`_collect_via_ebpf` 经 `collect_ebpf_metrics` 逐探针采集；某类探针失败仅该类回退 psutil，其余 eBPF 指标继续生效。

`source` 维持 **collector 层级**语义（`ebpf` / `psutil`）；真实内核采集情况由新增
`ebpf_active` 字段如实承载。

## 3. 配置开关

`config.yaml`：

```yaml
ebpf:
  enabled: true   # 默认开启；关闭则完全回退 psutil
```

读取函数 `is_ebpf_enabled()`（带缓存，解析失败安全回退 True）。

## 4. 新增字段（HostMetrics，加法性）

- `ebpf_active: bool` —— 是否确有任一指标经内核态 eBPF 成功采集。
- `disk_read_bps` / `disk_write_bps` / `disk_io_ps` / `disk_io_latency_ms` —— 磁盘 I/O 增量可选字段，无 eBPF 时均为 0。

既有前端字段（`cpu_percent` / `mem_percent` / `disk_percent` / `load_1m` / `mem_*_gb` /
`disk_*_gb` / `syscall_rate` / `source`）命名与类型不变，前端零改动。

## 5. 运行环境矩阵

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Linux（Windows / macOS 自动降级 psutil） |
| 内核 | 支持 tracepoint（`sched:sched_switch`、`block:block_rq_*`、`syscalls:sys_enter`），较新发行版默认支持 |
| bcc | `bcc>=0.28.0`（见 `backend/requirements-ebpf.txt`） |
| 权限 | root（加载 eBPF 需 CAP_BPF / CAP_SYS_ADMIN） |

**绝不**自动安装 bcc；请在目标 Linux 主机手动准备环境。

## 6. 数值口径差异（排障提示）

- 内存口径：eBPF 走 `/proc/meminfo` 的 `MemAvailable`，与 psutil `virtual_memory().percent`
  可能存在小幅差异（不含可回收 cache/buffer）。
- CPU 窗口：eBPF 以采样窗口（默认 1s）累计 busy_ns，与 psutil 区间采样口径相近但非完全一致。
- 磁盘指标：新增的 I/O 维度（吞吐 / IOPS）为 eBPF 特有，psutil 路径无对应值（归零）。

## 7. 测试

`backend/tests/test_metrics_collector.py` 现有 21 例全绿，并新增 `TestEbpfFullMetrics` /
`TestHostMetricsEbpfFields` / `TestEbpfConfigSwitch` 覆盖：全量字段、开关关闭回退、指标级降级、
全部探针失败降级、新增字段默认值与配置读取。
