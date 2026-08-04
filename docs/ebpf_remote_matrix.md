# 远程主机 eBPF 环境矩阵（实现文档）

> 增量于 `backend/services/metrics_collector.py` + `backend/services/ssh_ebpf_runner.py`。
> 远程 Linux 目标机在已预装 bcc 时，经 SSH 以 stdin 管道运行由
> `backend/services/ebpf_probes.py::render_remote_ebpf_script` 生成的合并脚本，
> 单次 1s 窗口采集 syscall_rate / cpu_percent / 磁盘 I/O，单行 JSON over SSH stdout 回传。
> 与本机 `EBPFMetricsCollector` 口径对称，前端字段契约不变。详见 `docs/design_remote_ebpf.md`。

## 1. 目标机运行环境矩阵

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Linux（控制面 Windows/macOS 不受影响，import 安全不崩） |
| 内核 | 支持 tracepoint（`sched:sched_switch`、`block:block_rq_*`、`syscalls:sys_enter`），较新发行版默认支持 |
| bcc | `bcc>=0.28.0`（含 `python3-bcc`），**强制目标机预装** |
| 权限 | root，或具备 `sudo -n`（非交互 NOPASSWD）执行 `python3` 的权限 |
| 网络 | 仅复用既有 SSH 会话 stdout 回传；目标机无需出网、无需监听端口 |
| 采集面 | 无 agent、无常驻进程、脚本不落盘（stdin 管道 `python3 - <<'EOF'`） |

**绝不**在目标机自动安装 bcc；无 bcc / 不可达 / 超时一律降级 `SshMetricsCollector`。

## 2. 三层降级（零回归）

| 层级 | 触发条件 | 行为 |
| --- | --- | --- |
| ① 工厂层 / 运行期二次校验 | 目标机无 bcc / 不可达 / `ebpf.enabled` 或 `ebpf.remote_enabled` 关闭 | 直接返回 `SshMetricsCollector` 基线（source=exec） |
| ② 脚本执行失败 | exit_code≠0 / 超时 / SSH 异常 / `sudo` 需密码 | 保留 SSH 基线（指标级降级） |
| ③ JSON 解析失败 / 字段缺失 | stdout 非 JSON / 某类 eBPF 键缺失 | 该类保留 shell 基线（指标级降级） |

任一失败均返回合法 `HostMetrics`、绝不抛未捕获异常、绝不提示密码。

## 3. 字段叠加（基线 + eBPF）

- **SSH/shell 基线（SshMetricsCollector）**：`cpu_percent`(shell) / `mem_percent` / `mem_*_gb` / `disk_percent`(df) / `disk_*_gb` / `load_1m` / 主机信息。
- **eBPF 叠加**：`syscall_rate` / `cpu_percent`(sched_switch) / `disk_read_bps` / `disk_write_bps` / `disk_io_ps` / `disk_io_latency_ms`。
- `source="ebpf"` 当且仅当确有任一 eBPF 字段叠加成功，否则保持 `exec`（数据来源语义，与本机 collector 层级语义不同）。
- `ebpf_active` 任一探针成功即 True。

## 4. 配置开关（config.yaml）

```yaml
ebpf:
  enabled: true        # 本机 + 远程总开关；关闭则远程完全回退 SSH/shell
  # remote_enabled: true  # 远程独立开关，缺省继承 enabled
```
