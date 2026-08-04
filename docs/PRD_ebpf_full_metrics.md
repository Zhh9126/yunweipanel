# 增量 PRD：《eBPF 全量指标采集》

> **范围说明（相对现状的增量）**：现状为 `backend/services/metrics_collector.py` 中 eBPF 仅采集 `syscall_rate`（tracepoint `syscalls:sys_enter` 计数 + 1s 采样），CPU / 内存 / 磁盘基础字段仍由 `PsutilMetricsCollector` 提供；`source` 字段在 eBPF 激活时标记为 `"ebpf"`（但基础指标实际来自 psutil）。本需求将 eBPF 覆盖范围扩展到 CPU / 内存 / 磁盘主指标，同时保持 psutil 降级兜底。本 PRD 仅描述**变更部分**。

---

## 1. 产品目标

- **G1（覆盖扩展）**：在 `Linux + root + bcc` 可用环境下，使 CPU、内存、磁盘主指标改由 eBPF 内核态采集，降低用户态轮询开销、提升实时性与精度（不再仅 `syscall_rate`）。
- **G2（降级零回归）**：确保非 Linux / 无 bcc / 非 root / bcc 运行期失效等任何场景下，均无缝降级到现有 psutil 路径，采集可用性与现状一致，绝不抛未捕获异常、绝不自动安装 bcc。
- **G3（前端契约兼容）**：新采集路径产出的字段命名与现有前端监控面板契约（`cpu_percent` / `mem_percent` / `disk_percent` / `load_1m` / `mem_*_gb` / `disk_*_gb` / `syscall_rate` / `source` 等）完全兼容，前端无感知切换。

---

## 2. 用户故事

- As a **SRE**, I want CPU / 内存 / 磁盘来自内核 eBPF 而非 psutil 轮询, so that 主机指标开销更低、更能反映瞬时真实负载。
- As a **Windows / Mac 开发者**, I want 采集器在 bcc 缺失时自动回退 psutil 且无报错, so that 本地开发调试不被 eBPF 依赖阻断。
- As a **前端监控面板**, I want 同一个 JSON schema 与字段名无论指标来自 eBPF 还是 psutil, so that 无需改动任何字段读取逻辑。
- As a **运维排障人员**, I want 知道每个样本的实际采集源, so that 能区分并可信地解释 eBPF 与 psutil 的数值口径差异。

---

## 3. 需求池

### P0（必须）

- **R1**：扩展 `EBPFMetricsCollector._collect_via_ebpf()`，在保留 `syscall_rate` 的基础上，新增 eBPF 采集 **CPU 使用率 / 负载**、**内存占用**、**磁盘 I/O** 三类主指标，覆盖现有 `cpu_percent / load_1m / mem_percent / mem_*_gb / disk_percent / disk_*_gb` 字段语义。
- **R2**：eBPF 产出的字段名与类型严格沿用现有 `HostMetrics` schema，**不新增破坏性字段变更**；前端无需改动读取逻辑。
- **R3**：强化并保留降级链路：维持 `is_ebpf_available()`（Linux + bcc 可导入）判定；`collect()` 在初始化与运行期任一环节失败时回退 `PsutilMetricsCollector`，绝不抛未捕获异常、绝不自动安装 bcc。
- **R4**：远程路径 `EBPFRemoteMetricsCollector` 同步扩展（目标机已装 bcc 时），基础指标经远程 bcc 采集，失败时降级 `SshMetricsCollector`（本期是否纳入见待确认 Q1）。

### P1（应当）

- **R5**：eBPF 采集失败改为**指标级**粒度降级——某类指标（如磁盘 I/O 探针失败）回退该类 psutil，其余 eBPF 指标继续生效，而非整体降级。
- **R6**：提供配置开关（如 `config.yaml` 的 `ebpf.enabled`）控制 eBPF 采集启停，默认开启，便于问题排查与性能回退。
- **R7**：维持现有采样间隔与系统负载基线，eBPF 探针 / 累计计数不得显著抬高宿主机开销（建议优先事件驱动 / 内核计数器，而非高频轮询）。
- **R8**：`source` 字段语义收紧——eBPF 激活时基础指标确为内核态采集，`source="ebpf"` 如实反映（现状已标记但基础值实为 psutil，需对齐）。

### P2（可选）

- **R9**：eBPF 与 psutil 双源周期性一致性校验与差异日志（辅助排障）。
- **R10**：文档化 eBPF 程序所需内核版本 / bcc 版本 / root 权限矩阵。
- **R11**：前端在面板角落轻量展示当前 `source`（采集源标识），增强可观测性。

---

## 4. 数据 / 展示影响

- **Schema 稳定**：`cpu_percent / mem_percent / disk_percent / load_1m / mem_*_gb / disk_*_gb / syscall_rate / source` 字段名与类型保持不变，前端字段读取逻辑零改动。
- **新增字段（可选）**：若 eBPF 引入磁盘 I/O 等 psutil 未覆盖维度（如 `disk_read_bytes / disk_write_bytes / disk_iops`），属**增量可选字段**，需后端 `HostMetrics` 扩展 + 前端按需读取；不读取则无影响（是否纳入见 Q2）。
- **数值口径差异**：eBPF 内核态口径可能与 psutil 语义不同（如内存是否含 cache、CPU 采样窗口、磁盘吞吐 vs 空间占用）。需在文档 / 日志中声明差异，避免前端阈值误报。
- **降级一致性**：非 Linux、无 bcc、运行期失效场景下，输出与现状完全一致（psutil / shell 源），展示行为无回归。
- **source 语义**：eBPF 激活样本 `source="ebpf"` 将更准确；前端若已按 `source` 着色 / 标注，展示逻辑无需改但含义更真实。

---

## 5. 待确认问题

- **Q1**：本期范围是否包含**远程 eBPF**（`EBPFRemoteMetricsCollector`）？还是仅本机 `EBPFMetricsCollector`？
- **Q2**：磁盘"指标"具体指 **磁盘 I/O（吞吐 / IOPS / 延迟，eBPF 擅长）** 还是 **磁盘空间占用（used / total / percent，eBPF 难以获取，仍建议 psutil）**？是否新增 I/O 字段并同步前端？
- **Q3**：内存 eBPF 采集口径——是否含 cache / buffer？与现有 `mem_percent`（psutil `virtual_memory().percent`）如何对齐？
- **Q4**：eBPF 失败降级粒度——维持"整体降级"（现状）还是实现"指标级降级"（P1 R5）？
- **Q5**：是否允许 eBPF 采样间隔 / 采集方式与 psutil 不同（如更长窗口换更低开销）？前端对刷新频率是否有约束？
- **Q6**：是否需要将 `source` 细化到**逐字段级采集源**（如 `cpu_source`），还是维持现有单 `source` 字段即可？

---

*文档状态：增量 PRD（初稿，待评审）｜作者：许清楚（Xu）｜基准代码：`backend/services/metrics_collector.py`*
