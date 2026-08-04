# 技术方案设计：移除 Agent · 对话连接保活与重连 · eBPF 采集层

> 项目：service-panel-main（FastAPI 后端 + React/Vite 前端 的 Python 运维面板）
> 设计者：架构师 高见远
> 适用范围：三项需求（① 全量移除 Agent；② 对话连接 ≥30s + 断线自动重连；③ Linux eBPF 采集层重做）
> 重要约束：开发机为 Windows，**eBPF 只能在目标 Linux 主机验证/运行**；移除 Agent 后执行与采集链路必须完整（eBPF 或 SSH/exec），不得留下悬空 import。

---

## 一、实现方案 + 框架选型

### 1.1 总体架构与三项改造映射

| 需求 | 现状（已读代码确认） | 目标方案 | 影响面 |
|---|---|---|---|
| ① 移除 Agent | `backend/agent/` 含 Agent 安装/部署（`deployer.py`/`client.py`）+ SmartProxy；`get_executor` 有 `agent_status` 分支；`servers.py` 有 9 个 agent 端点；`monitor_collector.collect` 优先 Agent；`patrol.py`/`database.py`/`models.py` 均有 agent 字段 | 删除 deployer/client + 全部 agent 端点/分支；`agent` 包改名为 `smartproxy`（仅保留 SmartProxy 服务代理）；执行统一走 `LocalExecutor`/`RemoteExecutor`(SSH) | 后端 ~6 文件 + 前端 ~6 文件 |
| ② 连接保活+重连 | `routes/ai.py:run_chat_stream` 无 keepalive、无超时；前端 `AIFloatingAssistant.jsx`/`AIOps.jsx` 用 `fetch`+`ReadableStream` 且**无重连** | 后端在流中周期性发 `: ping` 心跳（间隔 15s），不主动断开（最小 30s，配置化上限）；前端抽公共 `streamChat` 工具，异常断线后**指数退避自动重连**；用 `client_msg_id` 防重 | 后端 1 文件 + 前端 1 新工具 + 2 页面改造 |
| ③ eBPF 采集 | `monitor_collector.py` 本地用 psutil、远程用 SSH shell 命令；`ws/monitor` 消费 `HostMetrics` | 新增 `MetricsCollector` 抽象层（psutil / ssh / **ebpf** / ebpf-remote 四种实现可互换），产出统一 `HostMetrics`；Linux 优先 eBPF，不可用自动降级 psutil(本机)/SSH(远程) | 后端 1~2 新文件 + 改造 monitor_collector/servers |

### 1.2 eBPF 框架选型（Python 侧）

| 方案 | 机制 | 内核/发行版要求 | 运行时依赖 | 结论 |
|---|---|---|---|---|
| **bcc（BPF Compiler Collection）** ⭐ | 运行时用 clang/LLVM 编译 BPF C；Python 绑定 `from bcc import BPF` | Linux ≥ 4.9；需内核头文件（`linux-headers-$(uname -r)`）；需 root | `bpfcc-tools` / `python3-bcc` + clang + llvm | **首选**：Python 生态最成熟、tracepoint 最丰富（sched/block/tcp），开发快 |
| libbpf + python（CO-RE） | 加载预编译 `.o`（BTF），无需运行时 clang | Linux ≥ 4.9 + BTF 可用 | `libbpf` + 预编译对象 | 运行时更轻，但需构建链与 CO-RE 对象，**列为后续升级项** |
| pyebpf | Windows eBPF | Windows | — | ❌ 不适用（目标为 Linux 主机指标） |
| ebpf-exporter / cilium | Go 生态 | — | — | ❌ 非 Python，不采用 |

**选型结论：本机 Linux 采集采用 bcc。** 理由：项目为 Python 单体、指标以 tracepoint 为主（CPU runqueue、block I/O 延迟、TCP 重传、进程级 CPU），bcc 一步到位；若后续追求低运行时开销，再平滑迁移到 libbpf CO-RE（抽象层已隔离差异）。
**Windows 开发机明确不支持**：bcc 依赖 Linux 内核与头文件，在 Windows 上无法 `import bcc`、无法运行或单测验证本机 eBPF 路径；仅能在目标 Linux 主机（生产/CI-Linux）验证。**所有 eBPF 代码必须包在可用性探测内，探测失败即降级，绝不抛 import 失败。**

### 1.3 前端/后端框架保持不变
- 前端：**Vite + React**（现有 `web-ui/`），不引入新框架；新增一个共享 SSE 消费工具 `web-ui/src/utils/streamChat.js`。
- 后端：**FastAPI + uvicorn**（现有 `backend/`），不引入新 Web 框架；新增采集抽象层文件。

### 1.4 关键设计决策
1. **`agent` 包拆分而非整删**：`backend/agent/` 同时承载「SmartProxy 服务代理」（被 `routes/proxy.py` import，属正常运维功能）与「远程 Agent 安装」（需移除）。→ 将包**重命名**为 `backend/smartproxy/`，删除 `deployer.py`/`client.py`；`routes/proxy.py` 改 import `..smartproxy`。彻底消除 “agent” 字面量与安装逻辑。
2. **采集抽象层 `MetricsCollector`**：四种实现返回同一 `HostMetrics`，`ws/monitor` 与前端字段**零改动**（前端不感知 eBPF 存在，仅 `source` 字段值变为 `ebpf`）。
3. **SSE 心跳 + 前端退避重连**：后端兜底保活防代理/空闲断连；前端在「非正常结束（无 `done` 事件即断、网络错误）」时指数退避重连，正常 `done` 不重连。
4. **`client_msg_id` 去重**：前端每次发消息携带 `client_msg_id`（UUID）；后端若会话已存在同 id 用户消息则不再追加，避免重连导致重复用户消息。

---

## 二、文件列表（相对路径）

### 2.1 后端

| 操作 | 路径 | 说明 |
|---|---|---|
| **新增** | `backend/services/metrics_collector.py` | `MetricsCollector` 抽象 + `PsutilMetricsCollector` / `SshMetricsCollector` / `EBPFMetricsCollector` / `EBPFRemoteMetricsCollector` + `get_metrics_collector()` 工厂 + eBPF 可用性探测 |
| **新增** | `backend/requirements-ebpf.txt` | eBPF 相关可选依赖与安装说明（bcc 等，标注 Linux-only，不进主 requirements） |
| **修改** | `backend/services/monitor_collector.py` | 移除 Agent 优先分支；`MonitorCollector` 改为委托 `metrics_collector.get_metrics_collector`；保留 `HostMetrics` 数据类（契约不变） |
| **修改** | `backend/utils/executor.py` | 删除 `AgentExecutor` 类；`get_executor()` 移除 `server.agent_status=="running"` 分支，统一返回 `LocalExecutor`/`RemoteExecutor` |
| **修改** | `backend/routes/servers.py` | 删除 `from ..agent.deployer/client` 导入；删除 9 个 agent 端点与 `_should_use_agent`/`_get_agent_client_for_server`/`_auto_deploy_agent`；`_collect_remote_info` 改为经 `get_metrics_collector(remote)`；`create_server` 去掉 `auto_deploy_agent`；远程 AI 流去掉 agent 分支（统一 SSH）；导出/列表字段去掉 agent_* |
| **修改** | `backend/routes/patrol.py` | 删除两处 `srv.agent_status=="running"` 分支，统一走 SSH executor |
| **修改** | `backend/routes/ai.py` | `run_chat_stream` 增加 SSE 心跳 `: ping`、配置化时长下限 ≥30s；支持 `client_msg_id` 去重；`chat_session` 透传 `client_msg_id` |
| **修改** | `backend/models.py` | `RemoteServer` 删除 `agent_status`/`agent_port`/`agent_token` 三列 |
| **修改** | `backend/database.py` | 移除 `remote_servers` 三列 agent 的 ALTER 迁移；新增「删除三列」的轻量迁移（带存在性判断，幂等） |
| **重命名** | `backend/agent/` → `backend/smartproxy/` | 保留 `proxy.py/discovery.py/router.py/circuit_breaker.py/observability.py/settings.py/__init__.py`；**删除** `deployer.py`、`client.py`；`__init__.py` 移除 `AgentDeployer/AgentClient/get_agent_client/...` 导出 |
| **修改** | `backend/routes/proxy.py` | `from ..agent import (...)` → `from ..smartproxy import (...)` |
| **删除（随重命名）** | `backend/agent/deployer.py`、`backend/agent/client.py` | Agent 安装/HTTP 客户端，全量移除 |

### 2.2 前端

| 操作 | 路径 | 说明 |
|---|---|---|
| **新增** | `web-ui/src/utils/streamChat.js` | 公共 SSE 消费工具：fetch + ReadableStream 解析 + **指数退避自动重连** + `client_msg_id` 去重辅助 |
| **修改** | `web-ui/src/components/AIFloatingAssistant.jsx` | 用 `streamChat` 替换内联 fetch 流读取，接入重连 |
| **修改** | `web-ui/src/pages/AIOps.jsx` | 同上 |
| **修改** | `web-ui/src/pages/Servers.jsx` | 删除「自动部署 Agent」勾选、`部署Agent`/`卸载Agent`/`批量部署` 按钮、`agent/deploy|uninstall|batch-deploy` 调用、`EventSource` 部署流、`agent_status` 徽标（Agent/SSH 标签 → 仅显示在线/离线） |
| **修改** | `web-ui/src/pages/Monitor.jsx` | 去除「…并部署 Agent」提示文案，改为「通过 SSH 纳管」 |
| **修改** | `web-ui/src/pages/Dashboard.jsx`、`Deployments.jsx`、`Ports.jsx`、`Middlewares.jsx` | 去除残留 `[Agent]` 标签、`AI Agent 长连接` 等文案，统一为「SSH/运维助手」（仅文本/徽标，无接口调用） |

---

## 三、数据结构与接口（类图 + JSON Schema）

### 3.1 类图（Mermaid）

```mermaid
classDiagram
    class HostMetrics {
        +int server_id
        +str name
        +str host
        +str status
        +float cpu_percent
        +float mem_percent
        +float disk_percent
        +float load_1m
        +str uptime
        +str hostname
        +str kernel
        +str cpu_model
        +int cpu_cores
        +float mem_total_gb
        +float mem_used_gb
        +float disk_total_gb
        +float disk_used_gb
        +str os
        +str source  %% exec | ebpf | snmp
        +to_dict() dict
    }

    class MetricsCollector {
        <<abstract>>
        +collect() HostMetrics
        +available() bool*
        +get_metrics_collector(scope, executor) MetricsCollector*
    }

    class PsutilMetricsCollector {
        +collect() HostMetrics  %% 本机 psutil
    }
    class SshMetricsCollector {
        +collect(executor) HostMetrics  %% 远程 SSH shell
    }
    class EBPFMetricsCollector {
        +collect() HostMetrics  %% 本机 Linux eBPF
        -_open_bpf()
        -_poll() dict
    }
    class EBPFRemoteMetricsCollector {
        +collect(executor) HostMetrics  %% 远程 Linux eBPF(best-effort)
    }

    MetricsCollector <|-- PsutilMetricsCollector
    MetricsCollector <|-- SshMetricsCollector
    MetricsCollector <|-- EBPFMetricsCollector
    MetricsCollector <|-- EBPFRemoteMetricsCollector

    class Executor {
        <<abstract>>
        +exec_sync(cmd, timeout) dict
        +exec_async(cmd, timeout) dict
    }
    class LocalExecutor
    class RemoteExecutor

    Executor <|-- LocalExecutor
    Executor <|-- RemoteExecutor
    %% AgentExecutor 已删除

    MetricsCollector ..> HostMetrics : produces
    SshMetricsCollector ..> RemoteExecutor : uses
    EBPFRemoteMetricsCollector ..> RemoteExecutor : uses(ssh probe)
    get_metrics_collector ..> MetricsCollector : factory
```

### 3.2 `HostMetrics` JSON Schema（契约不变，前端零改动）

```json
{
  "type": "object",
  "properties": {
    "server_id":  {"type": "integer"},
    "name":       {"type": "string"},
    "host":       {"type": "string"},
    "status":     {"type": "string", "enum": ["online", "offline"]},
    "cpu_percent":{"type": "number"},
    "mem_percent":{"type": "number"},
    "disk_percent":{"type": "number"},
    "load_1m":    {"type": "number"},
    "uptime":     {"type": "string"},
    "hostname":   {"type": "string"},
    "kernel":     {"type": "string"},
    "cpu_model":  {"type": "string"},
    "cpu_cores":  {"type": "integer"},
    "mem_total_gb":{"type": "number"},
    "mem_used_gb": {"type": "number"},
    "disk_total_gb":{"type": "number"},
    "disk_used_gb": {"type": "number"},
    "os":         {"type": "string"},
    "source":     {"type": "string", "enum": ["exec", "ebpf", "snmp"]}
  }
}
```

> eBPF 采集器额外产出可选 `extras`（不进契约，前端忽略则零改动）：`{ "top_processes": [...], "tcp_retrans": int, "disk_latency_p95_ms": float, "net_rx_bps": int, "net_tx_bps": int }`，由 `ws/monitor` 一并下发，前端可按需渲染。

### 3.3 SSE 事件契约（`/api/ai/sessions/{id}/chat`）

| 事件 | 语义 | 示例 |
|---|---|---|
| `: ping` | 心跳注释（SSE 注释行，前端解析器忽略），保活 | `: ping\n\n` |
| `data: {"content": "…"}` | 助手流式 token | |
| `data: {"action": "执行命令: df -h"}` | 工具动作提示 | |
| `data: {"action_result": "STDOUT:…"}` | 工具结果 | |
| `data: {"action_data": "<json字符串>"}` | 结构化动作数据（离线指标卡） | |
| `data: {"error": "…"}` | 错误（含重试提示） | |
| `data: {"done": true}` | **正常结束**（前端据此不重连） | |

请求体新增字段：`{ "message": str, "server_id": int|null, "client_msg_id": str }`。

---

## 四、程序调用流程（时序图）

### 4.1 本机 Linux eBPF 采集（含降级）

```mermaid
sequenceDiagram
    participant Loop as _monitor_broadcast_loop
    participant Fac as get_metrics_collector("local")
    participant E as EBPFMetricsCollector
    participant P as PsutilMetricsCollector
    participant WS as ws/monitor 客户端

    Loop->>Fac: get_metrics_collector("local")
    alt sys.platform==linux 且 import bcc 成功 且 euid==0 且内核>=4.9
        Fac-->>Loop: EBPFMetricsCollector
        Loop->>E: collect()
        E->>E: _open_bpf() 挂载 sched/block/tcp tracepoint
        E->>E: _poll() 读 eBPF map + /proc 聚合
        E-->>Loop: HostMetrics(source="ebpf")
    else eBPF 不可用
        Fac-->>Loop: PsutilMetricsCollector
        Loop->>P: collect()
        P-->>Loop: HostMetrics(source="exec")
    end
    Loop->>WS: send_json({type:"overview", data:[...]})
```

### 4.2 远程主机采集（eBPF-remote best-effort + SSH 降级）

```mermaid
sequenceDiagram
    participant Loop as _collect_remote_info
    participant Fac as get_metrics_collector("remote", executor)
    participant R as EBPFRemoteMetricsCollector
    participant S as SshMetricsCollector
    participant EX as RemoteExecutor(SSH)

    Loop->>Fac: get_metrics_collector("remote", executor)
    Fac->>R: available(executor)? 经 SSH 探测 python3 -c "import bcc" 且 uid==0
    alt 远程具备 eBPF
        Fac-->>Loop: EBPFRemoteMetricsCollector
        Loop->>R: collect(executor)
        R->>EX: exec_sync("python3 ebpf_collect.py --json")
        EX-->>R: 远程 eBPF 指标(JSON)
        R-->>Loop: HostMetrics(source="ebpf")
    else 远程无 eBPF（**不安装**）
        Fac-->>Loop: SshMetricsCollector
        Loop->>S: collect(executor)
        S->>EX: exec_sync(_REMOTE_COLLECT_CMD)
        EX-->>S: KEY=VALUE 文本
        S-->>Loop: HostMetrics(source="exec")
    end
```

### 4.3 对话 SSE 保活 + 前端退避重连

```mermaid
sequenceDiagram
    participant FE as 前端 streamChat(util)
    participant BE as run_chat_stream(SSE)
    participant LLM as LLM(OpenAI 兼容)

    FE->>BE: POST /chat {message, client_msg_id}
    BE-->>FE: : ping (每15s 心跳，防空闲断连)
    BE->>LLM: stream=True
    loop 每收到 chunk / 每 15s
        BE-->>FE: data: {"content":"…"}
        BE-->>FE: : ping (keepalive)
    end
    alt 模型生成完毕
        BE-->>FE: data: {"done":true}
        FE->>FE: 结束，不重连
    else 异常断开(无 done / 网络错)
        FE->>FE: 指数退避重试 [1s,2s,4s,8s…≤30s]，重发同 client_msg_id
        BE->>BE: 按 client_msg_id 去重用户消息，续生成
    end
```

---

## 五、有序任务列表（含依赖关系与实现顺序）

> 依赖：T1（后端去 Agent）→ T3（eBPF 采集，依赖采集抽象）+ T4（SSE 保活，独立）；T2（前端去 Agent）随 T1；T5（前端重连）依赖 T4；T6 验证贯穿。

| Task | 名称 | 源文件（主要） | 依赖 | 优先级 |
|---|---|---|---|---|
| **T1** | 后端全量移除 Agent | `executor.py`, `servers.py`, `patrol.py`, `monitor_collector.py`, `models.py`, `database.py`, `agent/`→`smartproxy/`, `routes/proxy.py` | 无 | P0 |
| **T2** | 前端移除 Agent 残留 UI | `Servers.jsx`, `Monitor.jsx`, `Dashboard/Deployments/Ports/Middlewares.jsx` | T1 | P0 |
| **T3** | eBPF 采集抽象层 + 实现 | `services/metrics_collector.py`(新), `monitor_collector.py`, `servers.py`(_collect_remote_info) | T1 | P0 |
| **T4** | 后端 SSE 保活 + client_msg_id 去重 | `routes/ai.py` | 无（可与 T1 并行） | P0 |
| **T5** | 前端公共 streamChat + 指数退避重连 | `utils/streamChat.js`(新), `AIFloatingAssistant.jsx`, `AIOps.jsx` | T4 | P1 |
| **T6** | 编译/导入冒烟 + 降级验证 | 全部（尤其 `smartproxy` 重命名后 `routes/proxy.py` 导入） | T1–T5 | P1 |

**实现顺序建议**：T1 → T2 → T3 → T4（可更早并行）→ T5 → T6。
**关键门禁**：T1 完成后必须 `python -c "import backend.main"` 通过（验证无悬空 agent import，尤其 `smartproxy` 重命名与 `routes/proxy.py` 同步）；T3 完成后 `ws/monitor` 在 Linux 目标机用 eBPF、Windows 开发机自动降级 psutil 且不报错。

---

## 六、依赖包列表

### 6.1 主依赖（保持不变）
`fastapi, uvicorn, sqlalchemy, psutil, pydantic, openai, httpx, paramiko, …`（见 `requirements.txt`）。

### 6.2 eBPF 新增依赖（**仅目标 Linux 主机，开发/CI-Windows 不安装、不可验证**）
> 写入独立文件 `backend/requirements-ebpf.txt` 并在文档标注，**不**并入 `requirements.txt`/`requirements-prod.txt`，以免 Windows 开发机 `pip install -r requirements.txt` 失败。

```
# 仅在目标 Linux 主机（需 root、内核 >= 4.9、已装内核头文件）安装：
bcc>=0.29.0          # python3-bcc / bpfcc-tools；提供 from bcc import BPF
# 运行时系统依赖（非 pip）：clang, llvm, linux-headers-$(uname -r), libelf-dev, zlib1g-dev
```

### 6.3 安装约束（务必标注）
- **开发机（Windows）**：**禁止** `pip install bcc`（不可装/不可跑）；eBPF 代码全部包在 `is_ebpf_available()` 探测内，探测失败即降级，开发机永远走 psutil/SSH 分支。
- **目标 Linux 主机**：由运维手动预装 bcc 与内核头文件；面板**不负责安装**（契合「不许装任何东西」）。远程 eBPF 为 best-effort：仅当远程已具备 bcc 才用，否则 SSH shell 降级，**绝不自动 pip install**。

---

## 七、共享知识（跨文件约定）

1. **`HostMetrics` 字段契约**：所有采集器（psutil/ssh/ebpf/ebpf-remote）产出完全一致字段；`source ∈ {exec, ebpf, snmp}`。前端只读这些字段 → 切换采集实现**零前端改动**。
2. **采集器抽象层**：`get_metrics_collector(scope: "local"|"remote", executor=None) -> MetricsCollector`，调用方（`monitor_collector` / `servers._collect_remote_info`）只依赖抽象，不感知具体实现。
3. **eBPF 可用性探测统一函数** `is_ebpf_available()`（本机）与 `is_remote_ebpf_available(executor)`（远程），返回 bool；任何 eBPF 路径必须在探测通过后才进入，否则降级。
4. **SSE 心跳约定**：后端每 `SSE_KEEPALIVE_INTERVAL=15s` 发送 `: ping\n\n`；`SSE_MIN_DURATION=30s`（下限，绝不早于 30s 主动断开），`SSE_MAX_DURATION`（上限，默认 600s，防失控）；响应头保持 `Cache-Control: no-cache, X-Accel-Buffering: no, Connection: keep-alive, media_type: text/event-stream`。
5. **`client_msg_id` 去重约定**：前端每次发消息生成 UUID 随请求体下发；后端 `run_chat_stream` 在追加用户消息前检查会话是否已有同 `client_msg_id` 的 user 消息，有则跳过 → 重连不重复。
6. **执行器层次（移除 Agent 后）**：`get_executor(server_id=None)` → 无 id 返 `LocalExecutor`；有 id 且数据库存在该 `RemoteServer` 返 `RemoteExecutor`(SSH)。**无 `AgentExecutor`、无 `agent_status` 分支**。
7. **优雅降级总原则**：eBPF 不可用 → psutil(本机)/SSH(远程)；远程 eBPF 不可用 → SSH shell；不安装、不抛未捕获异常、不阻断监控与对话。

---

## 八、待明确事项（需用户拍板 / 风险点）

1. **`agent` 包重命名 vs 仅删模块**：本文定为「重命名 `agent/`→`smartproxy/` 并删 deployer/client」以彻底消除 “agent” 字面量且保留 SmartProxy 服务代理功能。若团队希望**最小化改动**，可改为「保留 `agent/` 目录名、仅删 `deployer.py`/`client.py` 与对应 `__init__` 导出」——请确认取向。
2. **eBPF 对内核版本/发行版要求**：bcc 需内核 ≥4.9 + 头文件 + root。请确认目标 Linux 主机内核版本与是否可预装 bcc（面板不自动安装）。若内核过旧（<4.9）或不具备 root，则这些主机长期走 SSH 降级——是否符合预期？
3. **远程 eBPF 是否必须**：远程 eBPF 需目标机已装 bcc（best-effort，不安装）。若目标 Linux 主机普遍未预装 bcc，则「Linux 采集改用 eBPF」实际仅在本机（若本机即 Linux）生效，远程仍为 SSH。是否接受此范围？或要求提供「目标机预装 bcc」的运维手册？
4. **对话 3 秒断连根因**：代码内 `run_chat_stream` 无显式 3s 超时（LLM 客户端超时 120s，SSE 无超时）。3s 断连疑似**环境侧**（反向代理无 keepalive、或首 token 延迟被中间层判定超时）。本方案以「后端心跳 + 前端退避重连」彻底规避，但不保证 100% 复现修复——若用户侧仍有断连，请提供复现环境（是否经 nginx/反代？本地直连还是远程访问？）以便精确定位。
5. **`client_msg_id` 落库**：去重依赖会话 messages 中携带 `client_msg_id`。现有 `AITroubleshootingSession.messages` 为 JSON，可附加该字段；是否需要在 DB 层做迁移或仅运行时去重即可？（建议运行时去重，无需迁移。）
6. **数据库三列删除**：`agent_status/agent_port/agent_token` 删除后，已有数据行中这些列将随 DDL 删除。是否接受（历史 agent 部署记录不再需要）？本文按「可接受」设计（幂等 DROP COLUMN）。

---

> 设计交付物：本文件 `docs/system_design.md`；另导出 `docs/class-diagram.mermaid`、`docs/sequence-diagram.mermaid` 供单独渲染。
