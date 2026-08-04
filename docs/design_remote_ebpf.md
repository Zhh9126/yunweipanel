# 增量架构设计：《远程主机 eBPF 指标采集》

> **文档性质**：相对现状的**增量设计**，仅描述相对 `backend/services/metrics_collector.py` + `backend/services/ebpf_probes.py` 现状的**变更**。复用既有 `HostMetrics` 契约、降级三层结构、`SshMetricsCollector` 基线、`is_remote_ebpf_available` 探测骨架，不破坏前端字段读取。
> **作者**：高见远（Gao，架构师）｜**基准代码**：`metrics_collector.py` + `ebpf_probes.py`｜**上游**：`docs/PRD_remote_ebpf.md`

---

## 1. 实现方案 + 远程 eBPF 探针选型

### 1.1 核心难点

1. **单一事实源**：现状 `EBPFRemoteMetricsCollector._collect_via_remote_ebpf` 在手写 heredoc 里硬编码 syscall 探针（`BPF_TABLE` + `TRACEPOINT_PROBE`），与本机 `ebpf_probes.py` 的 `SyscallProbe/CpuProbe/DiskIoProbe` 定义**已漂移**。本次须由同一份探针定义生成远端脚本，杜绝逻辑分叉（PRD R2）。
2. **合并执行**：本机是「多次本地 `collect_ebpf_metrics` 逐探针采样」；远程若对每个指标各起一次 SSH + 一次 BPF 加载，延迟与内核态开销翻倍。须**单个合并脚本**（一个 BPF 对象含全部 tracepoint，单次 1s 窗口，一次 stdout 输出）（PRD R3/Q3）。
3. **无 agent / 不落盘**：脚本须经 SSH **stdin 管道**喂入执行，目标机不留文件、不起进程、不监听端口（PRD R3/Q2/Q5）。
4. **三层降级零回归**：目标机无 bcc → SSH/shell；脚本失败 → 指标级降级保留基线；JSON 解析失败 → 该类回退 shell 基线。绝不抛未捕获异常、绝不自动装 bcc、绝不提示密码（PRD R6/R7/R9）。

### 1.2 框架与库选型（确认无新增）

- **本机侧**：沿用现有 `paramiko`/executor SSH 通道、Python 标准库 `json`/`time`/`os`。**无新增 PyPI 依赖**。
- **目标机侧**：`bcc`（含 `python3-bcc`），**强制预装、平台绝不自动安装**（采纳 PRD Q1）。
- **架构模式**：沿用现状「基线 + 叠加」对称结构——`SshMetricsCollector().collect()` 产出基线 `HostMetrics`，eBPF 结果叠加覆盖 `syscall_rate`/`cpu_percent`/`disk_*` 字段，与本机 `PsutilMetricsCollector` 基线 + `EBPFMetricsCollector` 叠加完全对称。

### 1.3 远程 eBPF 脚本的形态（关键设计）

**生成方式**：在 `ebpf_probes.py` 新增模块级函数 `render_remote_ebpf_script(window: float = 1.0, enable_cpu: bool = True) -> str`。它**直接复用** `SyscallProbe._BPF_TEXT` / `CpuProbe._BPF_TEXT` / `DiskIoProbe._BPF_TEXT` 三段 C 探针文本（去缩进后拼接为一个 `BPF_TEXT`，表名天然不冲突），并嵌入一段 Python 采样体——其数学逻辑与本机 `EbpfProbe._sample()` 同源（见 §3 抽取的计算 helper）。

**执行方式**：`ssh_ebpf_runner.RemoteEbpfRunner` 经 `executor.exec_sync("python3 - <<'SP_EBPF_EOF'\n<SCRIPT>\nSP_EBPF_EOF", timeout=20)` 以 **stdin 管道**喂入，不在目标机落盘。仅在极少数内核拒绝 stdin 管道传参时回退 `cat > /tmp/sp_ebpf_$$.py; python3 ...; rm -f ...` 同命令内清理（PRD R3 兜底）。

**回传方式**：远端脚本将结果以**单行 JSON** `print(json.dumps({...}))` 写到 stdout（无 agent、复用既有 SSH 会话），本机解析后叠加到基线。

**与本机 `_collect_via_ebpf` 的关系**：

| 维度 | 本机 `EBPFMetricsCollector._collect_via_ebpf` | 远程 `EBPFRemoteMetricsCollector` |
|------|----------------------------------------------|-----------------------------------|
| 探针定义来源 | 直接 import `ebpf_probes` 的 `collect_ebpf_metrics` | **同一份** `_BPF_TEXT` 经 `render_remote_ebpf_script` 生成远端脚本 |
| 采样执行位置 | 本机进程内加载 BPF | 目标机进程内加载 BPF（脚本经 SSH 注入） |
| 内存/load | 本机 `MemoryProbe` 读 `/proc` | 远端 `SshMetricsCollector` 经 shell 读 `/proc`（等价） |
| 磁盘空间 | psutil | `SshMetricsCollector` shell（`df`） |
| 叠加目标 | `PsutilMetricsCollector` 基线 | `SshMetricsCollector` 基线 |
| 降级粒度 | 指标级（单探针失败回退 psutil） | 指标级（单类失败保留 shell 基线） |

**结论**：本机与远程共用 `ebpf_probes.py` 的 C 探针定义与采样数学（单一事实源），仅「执行位置」不同（本机 in-process vs 远程 via SSH stdin）。`render_remote_ebpf_script` 是连接两者的唯一桥梁。

---

## 2. 文件列表及相对路径（仅增量）

| 操作 | 相对路径 | 说明 |
|------|----------|------|
| **改** | `backend/services/ebpf_probes.py` | 新增 `render_remote_ebpf_script()`；抽取 `_compute_syscall/_compute_cpu/_compute_disk` 纯函数供本机 `sample()` 与脚本生成体共用；更新 `__all__`。 |
| **新增** | `backend/services/ssh_ebpf_runner.py` | `RemoteEbpfRunner`：SSH stdin 管道执行合并脚本 + 单行 JSON 解析 + 三层降级判定封装。 |
| **改** | `backend/services/metrics_collector.py` | `EBPFRemoteMetricsCollector` 接入 runner 与基线叠加；新增 `is_remote_ebpf_enabled()`；工厂层串联 `is_remote_ebpf_enabled`；`is_remote_ebpf_available` 增加 `sudo -n` best-effort 探测；`__all__` 更新。 |
| **改** | `backend/tests/test_metrics_collector.py` | 新增远程 eBPF 脚本生成 + runner 解析 + 三层降级分支用例（保持 28 例全绿，新增约 8~10 例）。 |
| **改** | `config.yaml`（示例/文档） | 说明 `ebpf.remote_enabled`（默认继承 `ebpf.enabled`）。 |
| **新增（文档）** | `docs/ebpf_remote_matrix.md` | 远端 eBPF 目标机环境矩阵（R13，与 `ebpf_full_metrics.md` §5 一致）。 |

> 不改动 `HostMetrics`、`SshMetricsCollector` 基线采集命令 `_REMOTE_COLLECT_CMD`、`PsutilMetricsCollector`、`EBPFMetricsCollector` 的对外行为；前端零改动。

---

## 3. 关键数据结构 / 接口

### 3.1 复用关系（Mermaid classDiagram）

```mermaid
classDiagram
    class HostMetrics {
        +float cpu_percent
        +float mem_percent
        +float disk_percent
        +float load_1m
        +float syscall_rate
        +bool ebpf_active
        +float disk_read_bps
        +float disk_write_bps
        +float disk_io_ps
        +float disk_io_latency_ms
        +str source
        +to_dict() dict
    }

    class SshMetricsCollector {
        +executor
        +collect() HostMetrics
        +_parse_remote_output(text, m)
    }

    class EBPFRemoteMetricsCollector {
        +executor
        +collect() HostMetrics
        -_collect_via_remote_ebpf() Optional~HostMetrics~
        -_merge_ebpf(m, vals) bool
    }

    class RemoteEbpfRunner {
        +run(executor, script, timeout, use_sudo) Optional~dict~
        -_build_cmd(script, use_sudo) str
        -_parse_stdout(text) Optional~dict~
    }

    class ebpf_probes {
        <<module>>
        +render_remote_ebpf_script(window, enable_cpu) str
        +_compute_syscall(sc0, sc1) dict
        +_compute_cpu(c0, c1, window, nrcpus) dict
        +_compute_disk(r0,w0,i0,r1,w1,i1, window) dict
        +collect_ebpf_metrics(window) tuple
    }

    EBPFRemoteMetricsCollector ..> SshMetricsCollector : 基线复用(叠加)
    EBPFRemoteMetricsCollector ..> RemoteEbpfRunner : 执行远程脚本
    RemoteEbpfRunner ..> ebpf_probes : 消费生成的脚本文本
    ebpf_probes ..> EBPFRemoteMetricsCollector : 提供脚本生成
    EBPFRemoteMetricsCollector ..> HostMetrics : 产出
    SshMetricsCollector ..> HostMetrics : 产出
```

### 3.2 新增/变更接口签名

**`ebpf_probes.render_remote_ebpf_script(window: float = 1.0, enable_cpu: bool = True) -> str`**
- 返回一段**自包含**的远端 Python 脚本源码（字符串），内含合并 `BPF_TEXT` 与采样体，结尾 `print(json.dumps(out))` 输出单行 JSON。
- 复用 `SyscallProbe._BPF_TEXT` / `CpuProbe._BPF_TEXT`（受 `enable_cpu` 控制）/ `DiskIoProbe._BPF_TEXT` 拼接；采样数学调用 `_compute_*` 同源函数。
- 若 `import bcc` 失败，输出 `{"_error": "bcc_unavailable: ..."}` 并 `sys.exit(0)`（让 runner 走「无 eBPF 键 → 全基线」降级，而非非 0 退出）。

**`_compute_syscall(sc0, sc1) -> dict` / `_compute_cpu(c0, c1, window, nrcpus) -> dict` / `_compute_disk(r0,w0,i0,r1,w1,i1, window) -> dict`**
- 从各 `Probe._sample()` 中抽取的纯函数，返回 `{"syscall_rate": ...}` / `{"cpu_percent": ...}` / `{"disk_read_bps":..., "disk_write_bps":..., "disk_io_ps":..., "disk_io_latency_ms":...}`。
- **本机 `sample()` 与远端生成脚本体共用同一公式**，消除数值口径漂移。

**`ssh_ebpf_runner.RemoteEbpfRunner.run(executor, script: str, timeout: int = 20, use_sudo: bool = False) -> Optional[dict]`**
- 经 SSH stdin 管道执行 `script`；返回解析后的单行 JSON `dict`，或 `None`（表示执行失败 / 超时 / `exit_code≠0` / JSON 解析失败）。
- `_build_cmd`：`f"{'sudo -n ' if use_sudo else ''}python3 - <<'SP_EBPF_EOF'\n{script}\nSP_EBPF_EOF"`。
- `_parse_stdout`：逆序取最后一个以 `{` 开头的行 `json.loads`；解析异常返回 `None`（指标级降级）。

**`metrics_collector.is_remote_ebpf_enabled() -> bool`**（新增）
- 读 `config.yaml` 的 `ebpf.remote_enabled`，缺省继承 `is_ebpf_enabled()`。

**`metrics_collector.is_remote_ebpf_available(executor) -> bool`**（变更）
- 现状仅 `python3 -c 'import bcc'`。增强为 best-effort：`python3` 失败则再试 `sudo -n python3 -c 'import bcc'`；仍失败 / 异常 / 超时返回 `False`。**绝不安装 bcc**。

**`metrics_collector.EBPFRemoteMetricsCollector`**（变更）
- `collect()`：① 工厂已确保 `is_remote_ebpf_available` + `is_remote_ebpf_enabled` 为真；② 运行期二次校验（executor 连通 + 再次 `is_remote_ebpf_available`）；③ 取 `SshMetricsCollector().collect()` 基线 `m`；④ 调用 `RemoteEbpfRunner.run(render_remote_ebpf_script(...))`；⑤ 解析成功则 `_merge_ebpf(m, vals)` 叠加并置 `ebpf_active/source`，失败则保留基线。
- `_merge_ebpf(m, vals) -> bool`：仅对 `vals` 中属于 `HostMetrics` 字段的键 `setattr`；返回「任一 eBPF 键成功叠加」布尔（用于置 `ebpf_active` 与 `source`）。

**`get_metrics_collector(scope="remote", executor)`**（变更）：远程分支改为 `if is_remote_ebpf_available(executor) and is_remote_ebpf_enabled(): return EBPFRemoteMetricsCollector(executor)`。

### 3.3 生成的远端脚本形态（供 Engineer 直接落地）

```python
import json, os, sys, time
try:
    from bcc import BPF
except Exception as exc:                      # noqa: BLE001
    print(json.dumps({"_error": "bcc_unavailable: %s" % exc}))
    sys.exit(0)

WINDOW = 1.0
ENABLE_CPU = True

BPF_TEXT = r'''
<SyscallProbe._BPF_TEXT>
<CPU_BPF_TEXT if ENABLE_CPU>
<DiskIoProbe._BPF_TEXT>
'''

b = BPF(text=BPF_TEXT)
sc0 = b["syscall_count"][0].value
cpu0 = b["stats"][0].value if ENABLE_CPU else 0
r0, w0, i0 = b["io_stats"][0].value, b["io_stats"][1].value, b["io_stats"][2].value

time.sleep(WINDOW)

sc1 = b["syscall_count"][0].value
cpu1 = b["stats"][0].value if ENABLE_CPU else 0
r1, w1, i1 = b["io_stats"][0].value, b["io_stats"][1].value, b["io_stats"][2].value
b.cleanup()

nrcpus = os.cpu_count() or 1
busy_ns = max(0.0, cpu1 - cpu0) if ENABLE_CPU else 0.0
total_ns = WINDOW * nrcpus * 1e9
out = {
    "syscall_rate": max(0.0, float(sc1 - sc0)),
    "cpu_percent": round(min(100.0, busy_ns / total_ns * 100.0), 2) if ENABLE_CPU else None,
    "disk_read_bps": round(max(0.0, r1 - r0) / WINDOW, 2),
    "disk_write_bps": round(max(0.0, w1 - w0) / WINDOW, 2),
    "disk_io_ps": round(max(0.0, i1 - i0) / WINDOW, 2),
    "disk_io_latency_ms": 0.0,
}
print(json.dumps(out))
```

> 表名天然不冲突：`syscall_count`(array) / `cpu_start`(hash)+`stats`(array) / `io_stats`(array,3)。`cpu_percent` 为 `None` 时 runner 跳过该键，保留 shell 基线。

---

## 4. 程序调用流程（远程 eBPF 采集链路时序图）

```mermaid
sequenceDiagram
    autonumber
    participant C as EBPFRemoteMetricsCollector.collect()
    participant Fac as 工厂层探测
    participant S as SshMetricsCollector（基线）
    participant R as RemoteEbpfRunner
    participant EX as executor（SSH 通道）
    participant T as 目标机 python3+bcc

    Note over Fac: 第1层 工厂层（bcc 预装? enabled? remote_enabled?）
    Fac->>EX: python3 -c 'import bcc'（timeout 8，失败再试 sudo -n）
    alt 目标机无 bcc / 不可达 / remote_enabled=False
        Fac-->>C: False → 直接返回 SshMetricsCollector
        Note right of C: 降级①：远程 SSH shell，ebpf_active=False, source=exec
    else bcc 可用
        Fac-->>C: True
        C->>S: collect() → 基线 m（source=exec, ebpf_active=False）
        C->>R: run(executor, render_remote_ebpf_script(...), timeout=20)
        R->>EX: python3 - <<'SP_EBPF_EOF' ... EOF（stdin 管道, 不落盘）
        EX->>T: 加载合并 BPF，1s 采样，print 单行 JSON
        T-->>EX: stdout=JSON, exit_code=0
        EX-->>R: {stdout, stderr, exit_code}
        alt exit_code≠0 / 超时 / 不可达 / sudo 需密码
            R-->>C: None
            Note right of C: 降级②：脚本执行失败 → 指标级降级，保留基线(ebpf_active=False)
        else 解析 stdout
            R-->>C: dict 或 None
            alt JSON 解析失败 / 仅含 _error
                Note right of C: 降级③：该类回退 shell 基线（无 eBPF 键 → 全保留基线）
            else 解析成功
                C->>C: _merge_ebpf(m, vals) 仅叠加 HostMetrics 合法键
                C->>C: 任一成功 → m.ebpf_active=True, m.source="ebpf"
            end
            C-->>C: 返回 m（status=online）
        end
    end
```

**三层降级判定点一览**
1. **目标机无 bcc / 不可达 / 开关关** → 工厂层即返回 `SshMetricsCollector`（降级①）。
2. **脚本执行失败 / 超时 / `exit_code≠0` / sudo 需密码** → `RemoteEbpfRunner` 返回 `None`，保留 `SshMetricsCollector` 基线（降级②，指标级）。
3. **JSON 解析失败 / 字段缺失** → 解析出的字典中缺失的键保留 shell 基线；完全解析失败则全保留基线（降级③，指标级）。

---

## 5. 任务列表（有序、含依赖、按实现顺序）

| Task | 名称 | 落地文件 | 依赖 | 优先级 |
|------|------|----------|------|--------|
| **T01** | 探针定义单源化：新增 `render_remote_ebpf_script` + 抽取 `_compute_*` 纯函数 | `backend/services/ebpf_probes.py` | 无 | P0 |
| **T02** | 新增 `RemoteEbpfRunner`：SSH stdin 管道执行 + 单行 JSON 解析 + 三层降级封装 | `backend/services/ssh_ebpf_runner.py` | T01（消费脚本文本） | P0 |
| **T03** | 改造 `EBPFRemoteMetricsCollector` 接入 runner + 基线叠加；新增 `is_remote_ebpf_enabled`；工厂串联；`is_remote_ebpf_available` 加 `sudo -n` best-effort | `backend/services/metrics_collector.py` | T01, T02 | P0 |
| **T04** | QA 扩展 + 配置项文档 + 远端环境矩阵（保持 28 例全绿，新增远程 eBPF 分支用例） | `backend/tests/test_metrics_collector.py`, `config.yaml`（注），`docs/ebpf_remote_matrix.md` | T03 | P1/P2 |

> 实施顺序：T01（定义生成）→ T02（执行/解析）→ T03（编排/降级串联）→ T04（测试与文档）。T01 是单源事实基础，必须先于执行层。

---

## 6. 依赖包

- **本机侧（采集控制面）**：**无新增 PyPI 依赖**。沿用现有 `paramiko`（SSH 通道，已由 executor 提供）与标准库 `json`/`time`/`os`。
- **目标机侧（采集执行面）**：`bcc`（含 `python3-bcc`），**强制预装、平台绝不自动安装**（采纳 PRD Q1）。
- 结论：本需求**零新增 pip 依赖**，仅在目标机侧依赖既有的预装 bcc 环境。

---

## 7. 共享知识（跨文件约定）

- **`ebpf_active` 远程置位规则**：当且仅当**任一** eBPF 字段（`syscall_rate`/`cpu_percent`/`disk_*`）成功解析并叠加时置 `True`；全部失败/降级则 `False`。由 `_merge_ebpf` 返回值驱动。
- **`source` 字段语义（远程，数据来源语义）**：远程 `source="ebpf"` **仅当** `ebpf_active=True`；否则保持 `exec`（来自 `SshMetricsCollector` 基线）。——注意此语义比本机更严格（本机 `EBPFMetricsCollector` 即使全探针失败仍置 `source="ebpf"`）；远程采用「如实反映数据来源」语义，详见 §8。
- **降级优先级（三层，零回归）**：① 工厂层 `is_remote_ebpf_available` + `is_remote_ebpf_enabled` → ② 运行期二次校验（executor 连通 + 再次探测）→ ③ 指标级（脚本失败/超时/解析失败 → 该类或整体保留 `SshMetricsCollector` 基线）。任何一层失败都**返回合法 `HostMetrics`、绝不抛未捕获异常**。
- **合并脚本安全约束**：stdin 管道喂入、**不落盘**；确需落盘时 `cat > /tmp/sp_ebpf_$$.py; python3 ...; rm -f ...` 同命令内清理；**不部署 agent、不起常驻进程、不监听端口**；**绝不自动安装 bcc**；权限用 `root` 或 `sudo -n`（非交互 NOPASSWD），`sudo` 需密码则静默降级、**绝不提示输入密码**。
- **JSON 回传约定**：远端脚本输出**单行 JSON**（`json.dumps` 一行，无多余换行）；runner 逆序取最后一个 `{` 开头的行解析，抗 stderr 噪声；解析失败按指标级降级；键名严格对应 `HostMetrics` 字段（`syscall_rate`/`cpu_percent`/`disk_read_bps`/`disk_write_bps`/`disk_io_ps`/`disk_io_latency_ms`）。内存/load/磁盘空间**不走 eBPF 脚本**，由 `SshMetricsCollector` 基线经 `/proc`、`df` 提供。
- **单一事实源**：远端脚本的 C 探针文本与采样数学**唯一来源**是 `ebpf_probes.py` 的 `_BPF_TEXT` 与 `_compute_*`；**禁止**在远端手写硬编码探针（消除现状漂移）。
- **超时**：远端 eBPF 执行 `timeout=20`（与现状一致）；连通性探测 `timeout=5`、bcc 探测 `timeout=8`。
- **可观测**：远程样本如实置 `ebpf_active`/`source`；日志记目标机 `host` 与是否走 eBPF 路径，便于排障（R8/R14 前端展示同源）。

---

## 8. 待明确事项（架构层最终推荐）

> 对 PRD §5 的 Q1–Q5，架构层**采纳 PRD 推荐方案**并细化落地；另就一处语义冲突给出最终裁定。

- **Q1（bcc 环境）**：✅ **强制目标机预装 bcc，平台绝不自动安装**。`is_remote_ebpf_available` 仅做 `import bcc` 探测（best-effort + `sudo -n` 重试），不触发任何包管理器。无 bcc 直接走 SSH/shell 兜底。
- **Q2（执行方式）**：✅ **SSH 直跑合并脚本（stdin 管道，不落盘），无 agent**。优先 `python3 - <<'EOF'`；仅在个别内核拒绝 stdin 传参时回退 heredoc-then-`rm -f`（同命令内清理）。
- **Q3（采集粒度）**：✅ **默认全套 + 单个合并脚本**（1 个 BPF 对象含 `syscalls:sys_enter`+`sched:sched_switch`+`block:block_rq_*`，单次 1s 窗口，单行 JSON）；`sched:sched_switch`（CPU 探针）作 `enable_cpu` 可关项（R12），关闭时 `cpu_percent` 保留 shell 基线。内存/load 经 `/proc`、磁盘空间经 `df` 由 `SshMetricsCollector` 基线提供（非 tracing）。
- **Q4（安全/网络）**：✅ **密钥认证 + root / `sudo -n`**；`timeout=20`；不可达/超时/`exit_code≠0`/解析失败 → 降级 `SshMetricsCollector`；`sudo` 需密码静默降级，**绝不交互提示密码**；结果经既有 SSH 会话 stdout 回传，目标机无需出网、无需监听端口。
- **Q5（数据回传）**：✅ **单行 JSON over SSH stdout（无 agent）**。平滑替代现状 `EBPF_SYSCALL_RATE=` 行解析，类型更安全、易扩展。
- **⚠️ 语义裁定：`source` 远程 vs 本机不一致**。PRD R7 称「全部失败则 `source` 保持 `exec`（与本地语义对齐）」，但本机 `EBPFMetricsCollector` 实测为「即使全探针失败仍置 `source='ebpf'`」（见 `test_ebpf_all_probes_fail_sets_ebpf_active_false`）。**架构最终裁定**：远程采用**数据来源语义**——`source="ebpf"` 当且仅当 `ebpf_active=True`，否则 `exec`（更诚实、与 `ebpf_active` 自洽）。**建议后续统一本机行为**至同一语义，消除两端差异；本期不改动本机已发布行为以免回归。
- **补充裁定：`is_remote_ebpf_available` 是否探测 tracepoint 可用性**。**否**——仅探测 `bcc` 可 import；个别内核缺 tracepoint 由指标级降级（单探针加载失败 → 该类回退 shell 基线）吸收，避免过度探测增加 SSH 往返与延迟。
