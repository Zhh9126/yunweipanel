# 增量 PRD：《远程主机 eBPF 指标采集》

> **范围说明（相对现状的增量）**：现状为 `backend/services/metrics_collector.py` 中，`EBPFRemoteMetricsCollector` 仅通过硬编码 heredoc 脚本在目标机经 bcc 采集 `syscall_rate`，其余 `cpu_percent` / `mem_percent` / `disk_percent` / `load_1m` / `mem_*_gb` / `disk_*_gb` / `disk_read_bps` 等仍由 `SshMetricsCollector`（SSH/shell）兜底，`disk_*` I/O 字段恒为 0。本需求让远程 Linux 目标机在具备 bcc 环境时也走 eBPF 全量采集（与本机 `EBPFMetricsCollector` 对齐），无 bcc 时无缝降级现有 SSH/shell 路径。**仅描述变更部分**，前端字段契约（`HostMetrics`）不破坏。

---

## 1. 产品目标

- **G1（远程覆盖对齐）**：当目标机为 Linux 且已预装 bcc 时，远程样本的 `syscall_rate` / `cpu_percent` / 磁盘 I/O 字段改由 eBPF 内核态采集，与本机采集口径一致，提升跨主机指标同构性。
- **G2（降级零回归）**：目标机非 Linux / 无 bcc / 非 root（无 sudo）/ SSH 不可达或超时 / 解析失败等任一场景，均无缝降级 `SshMetricsCollector`，采集可用性、输出字段与现状完全一致；绝不抛未捕获异常、绝不自动安装 bcc。
- **G3（契约兼容 + 无 agent）**：远端 eBPF 产物字段名与类型严格沿用 `HostMetrics`（含 `disk_read_bps` / `disk_write_bps` / `disk_io_ps` 等新增字段），前端零改动；保持系统既有的**无 agent**设计，不部署常驻进程、不起监听端口。

---

## 2. 用户故事

- As an **SRE**, I want 远程 Linux 主机的 CPU / 磁盘 I/O 也来自内核 eBPF 而非 shell 轮询, so that 多主机监控面板指标口径统一、磁盘 I/O 维度不再恒为 0。
- As a **运维排障人员**, I want 知道每个远程样本的实际采集源（ebpf / exec）与 `ebpf_active` 标记, so that 能区分并可信解释远程 eBPF 与 shell 的数值差异。
- As a **安全合规负责人**, I want 平台不擅自在目标机安装软件、不留脚本文件、不部署 agent, so that 远程采集不引入未授权系统变更与残留风险。
- As a **前端监控面板**, I want 远程样本与本地样本使用同一 JSON schema 与字段名, so that 无需为远程主机新增任何字段读取分支。

---

## 3. 需求池

### P0（必须）

- **R1**：扩展 `EBPFRemoteMetricsCollector`——当 `is_remote_ebpf_available(executor)` 为真时，远程经 eBPF 采集 `syscall_rate` + `cpu_percent` + 磁盘 I/O 字段（`disk_read_bps` / `disk_write_bps` / `disk_io_ps` / `disk_io_latency_ms`），覆盖本机 `EBPFMetricsCollector` 同名字段语义。
- **R2（单一事实源）**：复用 `backend/services/ebpf_probes.py` 的探针定义生成**远端单合并脚本**（一个 BPF 对象内含 `syscalls:sys_enter` / `sched:sched_switch` / `block:block_rq_*` tracepoint，单次 1s 采样窗口，单行 JSON 输出）；禁止在远端手写硬编码探针（消除现状 syscall 脚本与本机探针的逻辑漂移）。
- **R3（执行方式）**：该脚本经 SSH 以 **stdin 管道**喂入执行（`python3 - <<'PY' ... PY`），不在目标机落盘；若实现确需落盘，则 `cat > /tmp/...; python3 ...; rm -f ...` 在同一条命令内清理。不部署 agent、不分发常驻程序。
- **R4（基线 + 叠加）**：内存/负载（`mem_percent` / `mem_*_gb` / `load_1m`）经远端 SSH 读 `/proc/meminfo`、`/proc/loadavg`（等同本机 `MemoryProbe`，非 tracing）；磁盘**空间占用**（`disk_percent` / `disk_*_gb`）经 SSH/shell；以 `SshMetricsCollector().collect()` 输出为基线，eBPF 结果叠加覆盖对应字段——与本机 `PsutilMetricsCollector` 基线 + eBPF 叠加结构对称。
- **R5（schema 稳定）**：远端 eBPF 产出字段名/类型严格沿用 `HostMetrics`，不新增破坏性字段变更；前端字段读取逻辑零改动。
- **R6（三层降级）**：维持工厂层（`is_remote_ebpf_available()` + `ebpf.enabled`）→ 运行期二次校验 → **指标级降级**（单探针失败仅该类保留 SSH/shell 基线值）；无 bcc / 不可达 / 超时 / exit_code≠0 / 解析失败一律降级 `SshMetricsCollector`，绝不抛未捕获异常、绝不自动安装 bcc。
- **R7（标记一致）**：确有任一 eBPF 指标成功采集时置 `ebpf_active=True`、`source="ebpf"`；全部失败则 `ebpf_active=False`、`source` 保持 `exec`（与本地语义对齐）。

### P1（应当）

- **R8（超时与可观测）**：远端 eBPF 执行包 timeout（建议 20s，与现状一致），超时即降级；日志记录目标机 host 与是否走 eBPF 路径，便于排障。
- **R9（权限处理）**：若远端 SSH 用户非 root 但具 `sudo -n`（非交互、NOPASSWD）执行 `python3` 权限，自动加 `sudo -n` 前缀运行 bcc 脚本；`sudo` 需密码则静默降级 SSH/shell，**绝不**交互提示输入密码。
- **R10（细粒度开关）**：复用 `ebpf.enabled`；新增可选 `ebpf.remote_enabled`（默认继承 `enabled`）支持远程单独回退到纯 SSH/shell，便于问题隔离。
- **R11（JSON 稳健解析）**：远端脚本以单行 JSON 输出结果；解析失败或字段缺失时对应字段保留 SSH/shell 基线值（指标级降级），不整体失败；现状 `EBPF_SYSCALL_RATE=` 行解析平滑迁移为统一 JSON。

### P2（可选）

- **R12（CPU 探针可关）**：远端 CPU 探针（`sched:sched_switch`）可作为可选项，首版若个别远端内核缺 tracepoint 可单独禁用，不影响 syscall / 磁盘 I/O 采集。
- **R13（环境矩阵文档）**：文档化远端 eBPF 目标机环境矩阵（Linux + root/sudo + `bcc>=0.28.0` + 内核 tracepoint 支持），与本机 `ebpf_full_metrics.md` §5 一致。
- **R14（前端可观测）**：前端在远程样本面板展示 `source` / `ebpf_active`（与本机一致），增强跨主机可观测性。

---

## 4. 数据 / 展示影响

- **Schema 稳定**：`cpu_percent` / `mem_percent` / `disk_percent` / `load_1m` / `mem_*_gb` / `disk_*_gb` / `syscall_rate` / `source` 及新增 `ebpf_active` / `disk_read_bps` / `disk_write_bps` / `disk_io_ps` / `disk_io_latency_ms` 字段名与类型**不变**，前端零改动。
- **数值口径差异**：远程 eBPF 与本机 eBPF 采样口径一致（CPU=1s busy_ns 窗口；磁盘 I/O 为内核态聚合计数器）；与纯 SSH/shell 路径的差异（如内存是否含 cache）保持与本机相同的声明与文档提示，避免阈值误报。
- **降级一致性**：无 bcc / 不可达 / 超时场景下，远程样本输出与现状完全一致（SSH/shell 源），展示行为无回归。
- **无 agent 不变**：不引入常驻进程/监听端口，回传仅经现有 SSH 会话 stdout，部署与运维面不变。

---

## 5. 待确认问题（关键设计待决点）

> 以下为本 PRD 落地前必须明确的前提，已给出**推荐方案**与理由。

### Q1 目标机 bcc 环境：预装 vs 平台自动安装

- **推荐：强制要求目标机预装 bcc（不自动安装）。**
- 理由：
  1. 与既有架构原则一致——`metrics_collector.py` docstring 与 `ebpf_full_metrics.md` §5 反复声明"**绝不自动安装 bcc**"；本机 eBPF 同样依赖预装，远程应保持一致。
  2. 安全：在他人/生产主机自动 `apt/yum` 安装属未授权系统变更，可能引入不兼容包、触发合规审计。
  3. 网络：生产服务器常无外网或受限内网源，自动安装大概率失败且拖慢采集。
  4. 权限/幂等：安装需 root + 包管理器写权限，且要处理 apt/yum/dnf/pip 发行版差异，复杂度高、易出错。
  5. 结论：维持 `is_remote_ebpf_available()` 仅做"bcc 可 import"探测、不安装；无 bcc 直接走 SSH/shell 兜底。

### Q2 远程执行方式：SSH 直跑脚本 vs 分发落地探针程序

- **推荐：经 SSH 直接执行由本机同一份探针定义生成的脚本（stdin 管道喂入，不落盘）；不分发/落地常驻探针程序，不部署 agent。**
- 理由：
  1. 无 agent 是硬约束——系统明确"无 agent 设计"，不能起常驻进程/监听端口。
  2. 单一事实源：由 `ebpf_probes.py` 探针定义生成远端脚本，避免本地/远端探针逻辑漂移（现状远端 syscall 脚本为手写硬编码，已有漂移风险）。
  3. 不落盘：stdin 管道方式脚本不写磁盘，符合安全/合规（无残留 artifacts）；如必须落盘则用 `cat > /tmp/...; python3 ...; rm -f ...` 同命令清理（现状做法），但优先 stdin。
  4. 与现状 `EBPFRemoteMetricsCollector._collect_via_remote_ebpf` 的 heredoc 方式一脉相承，改动面小。
- 反对"分发/落地探针程序再执行"：需管理文件版本、清理、可能多版本冲突，违背无 agent/无残留原则。

### Q3 采集粒度：全套 vs 先做 syscall_rate + 磁盘 I/O

- **推荐：与本机对齐采集全套——`syscall_rate` + `cpu_percent`（sched_switch）+ 磁盘 I/O（block_rq_*）经 eBPF；内存/负载经 `/proc`（等同本机 `MemoryProbe`，非 tracing）；磁盘空间占用经 SSH/shell（eBPF 无法获取）。但必须以「单个合并脚本」执行（一个 BPF 对象含全部 tracepoint，单次 1s 窗口，一次 stdout 输出），而非多次串行 SSH 调用。**
- 理由：
  1. 前端契约对称：本机已是全套 eBPF，远程也应一致，否则同面板不同主机口径不一。
  2. 开销/延迟：多次串行 BPF 加载 > 单次合并加载；合并脚本降低远端开销与 SSH 往返（现状远端 syscall 为单独一次调用，若各指标再各起脚本会放大延迟）。
  3. 风险面小：mem/load 本就 `/proc` 读取无 tracing 风险；磁盘空间本就 shell 获取；真正的 eBPF 风险仅为 syscall/cpu/disk_io 三个 tracepoint 计数器（内核态聚合、用户态仅读），且已有指标级降级可吸收个别内核缺 tracepoint 的情况。
- 退路（若首版想进一步降险）：最小可行 = `syscall_rate` + 磁盘 I/O（与现状已验证的远程 syscall 一致），CPU 作 P2 R12 后续/可关项；但**默认推荐全套 + 合并脚本**。

### Q4 安全 / 网络约束：密钥、sudo、不可达/超时降级

- **推荐方案要点：**
  - **认证**：复用现有 `executor` 的 SSH 密钥认证，禁止代码内硬编码密码；密钥由部署侧配置。
  - **权限**：eBPF 需 root（CAP_BPF / CAP_SYS_ADMIN）。远端 SSH 用户应为 root，或具备 `sudo -n`（非交互、NOPASSWD）执行 `python3` 的权限（见 R9）；若 `sudo` 需密码 → 不交互等待，直接降级 SSH/shell。绝不提示输入密码。
  - **超时 / 不可达**：eBPF 远程执行包 timeout（建议 20s，与现状一致）。`executor` 连通性探测失败 → 标 `offline` 返回；eBPF 执行超时 / `exit_code!=0` / 解析失败 → 降级 `SshMetricsCollector`，绝不抛未捕获异常。
  - **网络**：采集结果经同一条 SSH 会话 stdout 回传，目标机无需出网、无需监听端口。
  - **可观测**：远程样本如实置 `ebpf_active` / `source`，日志记目标机 host 与是否走 eBPF，便于排障。

### Q5 数据回传：JSON over SSH stdout vs 目标机起 agent

- **推荐：JSON over SSH stdout（无 agent）。** 远端合并脚本将结果以**单行 JSON**打印到 stdout（如 `{"syscall_rate":..,"cpu_percent":..,"disk_read_bps":..,"disk_write_bps":..,"disk_io_ps":..}`）；本机 `executor` 读取 stdout 解析该 JSON，叠加到 `SshMetricsCollector` 基线之上。
- 理由：
  1. 无 agent 硬约束：不部署常驻进程、不起监听端口，与系统架构一致。
  2. 复用既有通道：SSH 会话 stdout 已是 `SshMetricsCollector` / `_REMOTE_COLLECT_CMD` 的回传方式（KEY=VALUE 行），升级为 JSON 仅是格式演进，解析更稳、类型更安全、易扩展新字段。
  3. 现状 `EBPF_SYSCALL_RATE=` 行解析可平滑迁移为统一 JSON。
- 反对"目标机起 agent"：违背无 agent 设计，增加运维与安全暴露面。

---

*文档状态：增量 PRD（初稿，待评审）｜作者：许清楚（Xu）｜基准代码：`backend/services/metrics_collector.py` + `backend/services/ebpf_probes.py`｜关联文档：`docs/PRD_ebpf_full_metrics.md`、`docs/ebpf_full_metrics.md`*
