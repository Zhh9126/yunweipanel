# 系统架构设计：service-panel 本轮 Bug 修复与改进（Bugfix 2026-07-28）

| 项 | 内容 |
|----|------|
| 文档类型 | 增量架构设计 + 任务分解（仅描述本轮变更） |
| 作者 | 高见远（架构师） |
| 日期 | 2026-07-28 |
| 项目 | 智能运维管理系统（service-panel） |
| 技术栈 | 后端 FastAPI + SQLAlchemy + paramiko + pydantic v2；前端 React18 + Vite + xterm.js + lucide-react；规范 Slate+Teal（`--sp-*`） |
| 关联文档 | `docs/prd-service-panel-bugfix-2026-07-28.md`、`docs/architecture-service-panel.md`、`docs/architecture-middleware-native.md` |
| 状态 | **仅设计，未实现**；监控任务（T5）**BLOCKED**，待用户确认 A/B/C 方向 |

> 本文档配套图：`docs/class-diagram-bugfix.mermaid`（类图）、`docs/sequence-diagram-bugfix.mermaid`（时序图）。

---

## 1. 实现方案 + 框架选型

### 1.1 总体原则

- **复用现有栈**，零引入非必要新框架。后端继续 FastAPI 分层（routes / services / utils / constants），前端继续 React 函数组件 + `axios` + 既有的 `ServerContext` / `Theme tokens`。
- **编码统一治理（P0-4 根因）**：在 `backend/utils/executor.py` 中所有 `stdout/stderr` 解码统一改 `decode(enc, errors="replace")`，`enc` 由新模块 `backend/utils/encoding.py` 按运行平台与 locale 推导（`utf-8` 优先，Windows 回退 `gbk`/`mbcs`）。xterm 前端声明 UTF-8 + 字体回退栈，消除 `journalctl/systemctl` 菱形乱码。
- **SSH 连接工厂化（P0-5 根因）**：抽离 `backend/utils/ssh_client.py: create_ssh_client(server)`，集中 key/password 认证、超时、`AutoAddPolicy`、明确的 `SSHConnectionError`（含 root 原因），同时服务 `ws/terminal` 与 `RemoteExecutor`。失败一律先发**错误帧**再决定是否关闭，不再直接断连。
- **systemd 可用性探测 + 友好回退（P1-3）**：部署/启停前检测 `[ -d /run/systemd/system ]` 与 `systemctl --version`；缺失时降级为 `nohup ... &` 并向前端返回可读提示（"当前环境无 systemd，已尝试直接启动"），不再硬失败。
- **监控兜底采集（P0-6 / P1-7）**：新增 `backend/services/monitor_collector.py`，在不依赖 Agent 时通过 exec/SSH 采集本机/已纳管机基础指标（CPU/内存/磁盘/网络/负载），保证监控页**至少本机可见**；SNMP/eBPF 选型确定后再升格为统一采集器（见 §9）。

### 1.2 中间件部署表单（P0-3 / P1-1~P1-5）

- **P0-3 类型只显名**：前端下拉渲染 `{t.label}`；版本完全由安装包文件名经 `parse_package_version` 识别（已有能力），`defaultVersion` 仅作后端兜底、不再展示。
- **P1-2 安装包/依赖包路径**：`DeployTarget` 新增 `package_path`（目标机已存在安装包绝对路径，优先于已上传资源）与 `dependency_package_path`（条件字段，如 python 的 rpm 依赖目录）；部署脚本消费二者。
- **P1-1 自动 systemd 自启**：`middleware_service._deploy_one` 在生成 unit 后执行 `systemctl daemon-reload && systemctl enable --now <unit>`（现有逻辑已存在，本轮加固 + 非 systemd 回退）。
- **P1-4 软件/数据路径可配**：`deploy_path`（即软件安装路径，默认 `/opt/service-panel/middleware/<type>-<name>`）与 `data_dir`（默认 `<prefix>/data`）已支持，本轮在表单显式暴露「软件安装路径」「数据目录」并给出合理默认值，后端消费 `software_path` 覆盖 `install_prefix`。
- **P1-5 对齐「脚本家园」**：复核 `middleware_templates.py` 的 8 类安装脚本与 systemd unit，与已验证的「脚本家园」`install.py` 实践对齐（解压/编译 → 独立前缀 → 直接跑二进制 → systemd 拉起），补齐依赖安装步骤。

### 1.3 监控采集服务设计（过渡 + 演进）

- **过渡（本轮必做）**：`MonitorCollector` 以 exec/SSH 方式采集基础指标，喂给既有 `ws/monitor` 广播循环，解决空白（P0-6）与兜底（P1-7）。
- **演进（待确认）**：SNMP / eBPF 采集器以**同一 `HostMetrics` 抽象**接入，对前端零改动（见 §9）。

### 1.4 选型结论（详细见 §9）

- 监控主干**先落地 SNMP（方案 A）**统一采集；eBPF（方案 B）按用户原话「统一使用 snmp 协议吧。。可以使用 3. eBPF 内核级宿主监控」作为**深度诊断补充（方案 C 的分阶段实现）**，非强依赖，故本轮监控任务 BLOCKED 待确认。

---

## 2. 文件列表及相对路径（本轮新增 / 修改）

### 后端（Python）

| 路径 | 动作 | 关联需求 |
|------|------|----------|
| `backend/utils/encoding.py` | **新增** | 统一解码工具（P0-4） |
| `backend/utils/ssh_client.py` | **新增** | SSH 连接工厂 + 错误类型（P0-5） |
| `backend/services/monitor_collector.py` | **新增** | 基础指标采集抽象（P0-6 / P1-7 / §9） |
| `backend/schemas.py` | 修改 | `DeployTarget` 增加 `package_path`/`dependency_package_path`/`software_path`/`systemd_enabled`/`auto_start`；`MiddlewareCreate` 透传（P1-2/P1-4/P1-1） |
| `backend/constants/middleware_meta.py` | 修改 | 增加 `software_path_default`/`data_dir_default` 模板（P1-4）；`defaultVersion` 明确仅后端兜底（P0-3） |
| `backend/utils/executor.py` | 修改 | 所有解码走 `encoding.decode_bytes`；RemoteExecutor 复用 `ssh_client`（P0-4/P0-5）；增加 `has_systemd()` 探测（P1-3） |
| `backend/services/middleware_service.py` | 修改 | 消费新字段；`systemd enable --now` 加固 + 非 systemd `nohup` 回退（P1-1/P1-2/P1-3/P1-4） |
| `backend/services/middleware_templates.py` | 修改 | 对齐「脚本家园」；消费 `dependency_package_path`（P1-5/P1-2） |
| `backend/routes/middleware.py` | 修改 | `/types` 返回 `label` 为主（版本不展示，P0-3）；`/preflight` 回报新路径可用性与默认路径（P1-2/P1-4） |
| `backend/routes/servers.py` | 修改 | `ws/terminal`（868）用 ssh_client 工厂 + 错误帧 + keepalive（P0-5）；`_monitor_broadcast_loop`（1390）接入 `MonitorCollector` 兜底（P0-6/P1-7） |
| `backend/routes/services.py` | 修改 | `get_services`（416）逐条状态探测 try/except 防整体 500（P0-2 根因）；`import_from_path`/`import_systemd` 异常包裹为可读错误（P0-1） |
| `backend/models.py` | 修改 | `MiddlewareInstance` 增加 `package_path`/`dependency_package_path`/`software_path` 列（可落 `extra_config` 过渡，推荐加列 + 迁移） |

### 前端（React）

| 路径 | 动作 | 关联需求 |
|------|------|----------|
| `web-ui/src/utils/encoding.js` | **新增** | xterm/命令回显 UTF-8 辅助与字体栈常量（P0-4） |
| `web-ui/src/components/dashboard/StatCard.jsx` | **新增** | 统计卡片（总数/运行中/已停止/异常），Slate+Teal 令牌（P1-6） |
| `web-ui/src/components/dashboard/ServiceGroup.jsx` | **新增** | 按主机/状态分组折叠（P1-6） |
| `web-ui/src/pages/Dashboard.jsx` | 修改 | `fetchServices` 错误兜底+`loading` 收尾+错误条；接管错误提示（P0-1/P0-2）；套用新卡片/分组（P1-6） |
| `web-ui/src/pages/Middlewares.jsx` | 修改 | 下拉只显 `label`（P0-3）；新增安装包路径/依赖包路径/软件安装路径/数据目录字段并随 target 提交（P1-2/P1-4）；systemd 自启提示（P1-1） |
| `web-ui/src/constants/middlewareTypes.js` | 修改 | 增加 `softwarePathDefault(type)` / `dataDirDefault(type,name)` 辅助（P1-4） |
| `web-ui/src/pages/Monitor.jsx` | 修改 | 无数据时空态引导而非永久「等待数据」（P0-6） |
| `web-ui/src/pages/Servers.jsx` | 修改 | xterm 声明 UTF-8 + 字体回退（P0-4）；ws/terminal 增加重连与明确错误态（P0-5） |
| `web-ui/src/theme/tokens.css` | 修改 | 补充统计卡/分组所需状态色令牌（P1-6，若现有不足） |

> 注：`web-ui/src/utils/parseMiddlewareVersion.js` 已具备从文件名解析版本能力，**本轮不改动**，作为 P0-3 版本识别后端能力。

---

## 3. 数据结构和接口（类图 / 接口签名）

> Mermaid 源见 `docs/class-diagram-bugfix.mermaid`。

### 3.1 关键接口签名（重点：中间件部署请求体新增字段、监控采集接口）

```python
# ---- backend/schemas.py ----
class DeployTarget(BaseModel):
    host: str
    ssh_port: int = 22
    username: str
    auth_type: str = "password"
    password: Optional[str] = None
    private_key: Optional[str] = None
    deploy_path: Optional[str] = None          # 软件安装路径（覆盖 install_prefix）
    data_dir: Optional[str] = None             # 数据目录
    package_path: Optional[str] = None          # 【新增】目标机已存在安装包绝对路径（优先于已上传资源）
    dependency_package_path: Optional[str] = None  # 【新增】依赖包路径（条件字段）
    software_path: Optional[str] = None        # 【新增】软件安装路径（同 deploy_path 语义别名，二选一）
    systemd_enabled: bool = True               # 【新增】部署后 systemctl enable --now
    auto_start: bool = True                    # 【新增】是否立即启动

class MiddlewareCreate(BaseModel):
    type: MiddlewareType
    name: str
    version: Optional[str] = None
    port: Optional[int] = None
    data_dir: Optional[str] = None
    extra_config: Optional[Dict[str, Any]] = None
    targets: List[DeployTarget]

# ---- backend/utils/encoding.py ----
def decode_bytes(data: bytes, enc: str | None = None) -> str:
    """按 enc 或运行平台 locale 解码；失败 errors='replace'，杜绝菱形乱码。"""

# ---- backend/utils/ssh_client.py ----
class SSHConnectionError(Exception): ...
def create_ssh_client(host, port=22, username="root", password=None,
                      private_key=None, timeout=10, banner_timeout=30) -> paramiko.SSHClient:
    """集中认证；失败抛 SSHConnectionError(msg, cause)，含 root 原因（认证失败/超时/未知主机）。"""

# ---- backend/services/monitor_collector.py ----
@dataclass
class HostMetrics:
    server_id: int
    name: str
    host: str
    status: str                  # online / offline
    cpu_percent: float
    mem_percent: float
    disk_percent: float
    load_1m: float
    uptime: str
    hostname: str
    kernel: str
    cpu_model: str
    cpu_cores: int
    mem_total_gb: float
    mem_used_gb: float
    disk_total_gb: float
    disk_used_gb: float
    os: str
    source: str                  # agent / exec / snmp / ebpf

class MonitorCollector:
    def collect_local(self) -> HostMetrics: ...
    def collect_remote(self, executor: Executor) -> HostMetrics: ...
    def collect(self, server, db) -> HostMetrics: ...   # 优先 agent，否则 exec/SSH 兜底

# ---- backend/services/middleware_service.py ----
class MiddlewareService:
    def deploy(self, db, payload: MiddlewareCreate) -> List[MiddlewareInstance]: ...
    def _deploy_one(self, db, payload, target, name) -> MiddlewareInstance:
        # 解析 package_path / dependency_package_path / software_path / data_dir
        # 生成安装脚本 -> 写目标机 -> 执行
        # service 型：写入 unit + systemctl enable --now（或 nohup 回退）
    def _enable_and_start(self, executor, unit, prefix) -> None:
        # systemd 可用：daemon-reload + enable --now
        # 不可用：nohup <exec_start> &，记录告警
```

### 3.2 类图（节选，完整见 mermaid 文件）

- `DeployTarget` ◀─* `MiddlewareCreate.targets`
- `MiddlewareService` → 使用 `MiddlewareTemplates`（生成脚本/unit）、`MonitorCollector`（无关，监控独立）、`Executor`（执行）
- `Executor` ◀|-- `LocalExecutor` / `RemoteExecutor` ◀|-- `AgentExecutor`
- `RemoteExecutor` 复用 `create_ssh_client`（ssh_client）
- `MonitorCollector` 使用 `Executor` 采集
- 前端 `DashboardPage` / `MiddlewaresPage` / `MonitorPage` / `ServersTerminal` 分别消费对应后端路由

---

## 4. 程序调用流程（时序图）

> Mermaid 源见 `docs/sequence-diagram-bugfix.mermaid`。三张图覆盖了三个重点流程：**中间件部署→systemd 自启**、**SSH WebSocket**、**监控采集兜底**。

### 4.1 中间件部署 → systemd 自启（含新增路径字段、非 systemd 回退）

```
前端 MiddlewaresPage --POST /api/middleware/deploy--> 路由 middleware.py
路由 --> MiddlewareService.deploy
MiddlewareService.deploy --> _deploy_one
_deploy_one --> 解析 target.package_path / dependency_package_path / software_path / data_dir
_deploy_one --> MiddlewareTemplates.build_install_script (消费依赖包路径)
_deploy_one --> Executor.write_file(install.sh) + Executor.exec_sync(bash install.sh)
_deploy_one --> (service 型) MiddlewareTemplates.build_systemd_unit
_deploy_one --> Executor.has_systemd()
alt systemd 可用
  _deploy_one --> Executor.exec_sync("systemctl daemon-reload && systemctl enable --now <unit>")
else 不可用（Windows/容器）
  _deploy_one --> Executor.exec_sync("nohup <exec_start> &")  + 记录告警提示
end
_deploy_one --> refresh_status --> 返回实例（status=running/stopped/error）
```

### 4.2 SSH 远程终端 WebSocket

```
前端 Servers.jsx(xterm+AttachAddon) --WebSocket /api/servers/{id}/ws/terminal--> 路由 servers.py:ws_terminal
ws_terminal --> create_ssh_client(server)  [ssh_client.py]
alt 连接失败
  create_ssh_client 抛 SSHConnectionError
  ws_terminal --> 发送错误帧(JSON {type:"error", message:"SSH 连接失败: <root原因>"})  # 不直接 close
  ws_terminal --> 关闭 channel/client/ws
else 成功
  ws_terminal --> channel = client.invoke_shell(term="xterm-256color")
  ws_terminal --> channel.set_keepalive(30)
  loop 双向转发
    前端按键 --> ws --> channel.send(raw)
    channel.recv --> ws.send_text(decode_bytes(data))   # UTF-8 解码
  end
end
```

### 4.3 监控采集（Agent 优先，exec/SSH 兜底）

```
Monitor.jsx --WebSocket /api/servers/ws/monitor--> 路由 servers.py:ws_monitor
ws_monitor --> 启动 _monitor_broadcast_loop (每 5s)
_monitor_broadcast_loop --> 遍历 servers
  alt server.agent_status == running
    _monitor_broadcast_loop --> AgentExecutor 拉指标 (source=agent)
  else 无 Agent
    _monitor_broadcast_loop --> MonitorCollector.collect(server)  # exec/SSH 兜底
    MonitorCollector --> Executor.exec_sync("top/free/df/uptime/uname") 解析为 HostMetrics
  end
_monitor_broadcast_loop --> 广播 {type:"overview", data:[HostMetrics...]} 给所有 ws 客户端
Monitor.jsx 渲染卡片/详情；无数据时空态引导（非永久「等待数据」）
```

---

## 5. 待澄清 / 不明确项（Anything UNCLEAR）

> **状态（2026-07-28）**：Q2/Q3/Q4 与监控选型已由产品经理定稿并写入 PRD 第 5 节，本设计与之完全一致，无需返工。仅 Q5（P0-5 日志）、P2-3（历史存储）、DB 迁移为工程实现期事项。

1. **Q2（P0-1/P0-2 是否同一根因）—— 已确认同源（PRD §5）**：`get_services` 列表接口对单条服务的状态探测未做异常隔离，一旦某条（如失败接管的记录）探测抛异常即整体 500，前端 `fetchServices` 在旧版无 `finally` 时永久「加载中」。本轮设计为**双保险**（后端列表逐条 try/except + 前端 `finally setLoading(false)` 且加错误条）。**实现 T1 时先抓一次真实后端日志确认确切异常点**（疑似 `parse_systemd_unit` 对 `FragmentPath` 为空或 `detect_project_language` 异常）。
2. **Q3（P1-2 安装包/依赖路径语义）—— 已确认采用 (a)（PRD §5）**：用户填写**目标机已存在的绝对路径**，后端 `DeployTarget.package_path` / `dependency_package_path` 直接 consume，优先于已上传资源。细化：① 安装包路径可选——填写则直接用目标机已有包部署（版本可由路径/文件名解析或手填），留空回退已上传资源（版本按文件名自动识别，承 P0-3/R2）；② 依赖包路径可选，供需依赖中间件指向目标机依赖包，由部署脚本消费。本设计默认即为 (a)，**无需修改**。
3. **软件安装路径默认值冲突（PRD vs 现有约定）**：PRD P1-4 写默认 `/opt/<type>`，而现有 `install_prefix = /opt/service-panel/middleware/<type>-<name>`（多实例隔离）。本设计**保留现有多实例前缀约定**作为 `software_path` 默认值（更安全），并在表单注释说明；如需严格按 PRD `/opt/<type>`，实现时改 `middleware_meta.software_path_default` 一处即可。
4. **Q4（P1-5 脚本家园脚本可访问性）—— 已确认按兜底推进（PRD §5）**：PM 侧无法核实 `D:\脚本家园` 可访问性/授权。采纳本设计建议：本轮以现有 `backend/services/middleware_templates.py` 已验证脚本为基线做差异补齐（假设已对齐核心形态），T2 据此对齐；若运维后续确认可访问，再补脚本级比对。已标为「假设/风险」。
5. **Q5（P0-5 失败的精确原因）**：`192.168.220.150:22` 失败是依赖缺失（paramiko 已装）、认证失败还是后端 ws 异常？本设计已让 `create_ssh_client` 抛出含 root 原因的错误帧，实现后由前端提示即可定位。
6. **监控指标历史存储（P2-3）**：本轮仅做实时兜底采集，**不引入时序库**；历史/趋势/阈值告警作为确认选型后的独立迭代。
7. **DB 迁移**：`MiddlewareInstance` 新增列需迁移；若暂不能跑 Alembic，先用 `extra_config` 过渡存储新路径，后续补列。

---

## 6. 依赖包列表

| 包 | 版本/说明 | 用途 | 范围 |
|----|-----------|------|------|
| `paramiko` | 已依赖 | SSH 连接（P0-5 复用） | 既有 |
| `pydantic` v2 | 已依赖 | 请求体校验（新增字段） | 既有 |
| `xterm` / `@xterm/xterm` + addons | 已依赖 | 终端 UTF-8 渲染（P0-4） | 既有 |
| `psutil` | 已依赖 | 本机指标（MonitorCollector 复用） | 既有 |
| **`pysnmp`** | 新增（仅监控任务 T5 用） | SNMP 采集器（方案 A/C） | **待确认后引入** |
| **`libbpf` / `bcc`** | 新增（仅监控任务 T5 用，Linux） | eBPF 探针（方案 B/C） | **待确认后引入** |
| 无新增前端依赖 | — | 复用现有 React/Vite/xterm | 既有 |

> 本轮 **P0-1~P0-5 / P1-1~P1-7 均零新增依赖**；仅监控采集演进（T5）按选型引入 `pysnmp` 或 `bcc/libbpf`，且严格限定在监控模块，不影响其他任务。

---

## 7. 任务列表（有序、含依赖、按实现顺序）

> 说明：T0 为**共享基础设施层**（编码工具 / SSH 工厂 / 监控采集抽象），被 T1~T5 依赖；T1~T5 对应 PRD 的 5 大类。每任务覆盖 ≥3 个文件（见 §2）。监控 T5 **BLOCKED**。

| TaskID | 任务名 | 来源文件（§2） | 依赖 | 优先级 |
|--------|--------|----------------|------|--------|
| **T0** | 共享基础设施层：编码工具 + SSH 连接工厂 + 监控采集抽象 | `utils/encoding.py`(新)、`utils/ssh_client.py`(新)、`services/monitor_collector.py`(新) | 无 | P0（地基） |
| **T1** | Dashboard 看板：接管报错修复 + 加载卡死修复 + Slate+Teal 重构 | `routes/services.py`、`pages/Dashboard.jsx`、`components/dashboard/StatCard.jsx`(新)、`components/dashboard/ServiceGroup.jsx`(新)、`theme/tokens.css` | T0 | P0（P0-1/P0-2/P1-6） |
| **T2** | 中间件部署表单：类型只显名 + 安装包/依赖/软件/数据路径 + systemd 自启 + 脚本家园对齐 | `schemas.py`、`constants/middleware_meta.py`、`services/middleware_service.py`、`services/middleware_templates.py`、`routes/middleware.py`、`pages/Middlewares.jsx`、`constants/middlewareTypes.js`、`models.py` | T0 | P0+P1（P0-3/P1-1~P1-5） |
| **T3** | 命令执行编码修复 + 非 systemd/Windows 友好回退 | `utils/executor.py`、`services/middleware_service.py`、`utils/encoding.js`(新)、`pages/Servers.jsx`(xterm UTF-8) | T0 | P0（P0-4/P1-3） |
| **T4** | SSH 远程终端 WebSocket 修复 | `routes/servers.py`(ws/terminal)、`utils/ssh_client.py`(T0)、`pages/Servers.jsx`(重连+错误态) | T0 | P0（P0-5） |
| **T5** | 系统监控：exec/SSH 兜底采集 + 空态引导（SNMP/eBPF 选型 **BLOCKED**） | `routes/servers.py`(_monitor_broadcast_loop)、`services/monitor_collector.py`(T0)、`pages/Monitor.jsx` | T0 | P0+P2（P0-6/P1-7/**P2-1 BLOCKED**） |

**依赖关系图**：`T0 → {T1, T2, T3, T4, T5}`（T1~T5 互不依赖，可并行由不同工程师认领）。

**实现顺序建议**：T0（地基）→ 并行 T1/T3/T4（P0 阻断性 Bug，快速止血）→ T2（表单改进，含 P0-3）→ T5（监控兜底，BLOCKED 部分待确认）。

---

## 8. 共享知识（跨文件约定）

- **编码解码统一**：所有 shell 输出解码走 `backend/utils/encoding.py:decode_bytes`（优先 `utf-8`，Windows 回退 `mbcs/gbk`，`errors="replace"`）。禁止在 `executor.py` 等处散落 `decode("utf-8", ...)`。前端 xterm 初始化声明 UTF-8、`fontFamily` 含 `'Cascadia Code','Microsoft YaHei',monospace` 回退栈。
- **executor 抽象约定**：`LocalExecutor` / `RemoteExecutor` / `AgentExecutor` 统一返回 `{"stdout","stderr","exit_code"}`；调用方**必须显式校验 `exit_code`**（沿用 `MiddlewareService._run` 精神）。新增 `Executor.has_systemd()` 探测 systemd 可用性。
- **SSH 连接统一入口**：禁止在 `routes/servers.py` 与 `executor.py` 各自 `paramiko.SSHClient()`；一律经 `ssh_client.create_ssh_client(...)`，失败抛 `SSHConnectionError`（含 root 原因），便于前端精准提示。
- **错误信封**：中间件路由已用 `{code,data,message}` 信封；其他路由（services/servers）保持既有格式，但**业务异常必须转可读 message**，禁止把 traceback 直接抛给前端。
- **监控指标模型统一**：无论 Agent / exec / SNMP / eBPF，最终都归一为 `HostMetrics`（`monitor_collector.py`），前端 `ws/monitor` 的 `overview` 条目字段保持稳定（cpu_percent/mem_percent/disk_percent/status…），保证前端零改动接入新采集器。
- **路径约定**：软件安装路径默认 `<install_prefix> = /opt/service-panel/middleware/<type>-<name>`（多实例隔离）；数据目录默认 `<install_prefix>/data`；systemd 单元名 `sp-mw-<type>-<name>.service`（runtime 型无 unit）。
- **WebSocket 错误帧约定**：终端类 ws 失败先 `send_text(JSON {type:"error",message})` 再关闭，不让前端只看到「连接已断开」。

---

## 9. 监控方案 A/B/C 专项

> 用户原话：「统一使用 snmp 协议吧。。可以使用 3. eBPF 内核级宿主监控」→ **倾向 SNMP 为主、eBPF 做深度诊断**。

### 9.1 方案 A —— 统一 SNMP

- **架构**：新增 `backend/services/snmp_collector.py`（基于 `pysnmp` 异步），每机维护 SNMP 配置（community / 端口 161 / v2c 或 v3）。采集 MIB：
  - CPU：`UCD-SNMP-MIB::ssCpuRaw*` 或 `hrProcessorLoad`
  - 内存：`UCD-SNMP-MIB::mem*`（`memTotalReal`/`memAvailReal`）
  - 磁盘：`UCD-SNMP-MIB::dskTable`（`dskPercent`）
  - 网络：`IF-MIB::ifTable`（流量/丢包）
  - 主机信息：`system` 组（sysDescr/sysName/sysUpTime）
  - 产出统一 `HostMetrics`，接入既有 `ws/monitor`。
- **依赖**：`pysnmp`（仅监控模块）；**目标机需开启 `snmpd` 并配置 community**（平台可下发配置模板/一键开启）。
- **落地工作量**：中（采集器 ~1 人周 + 每机 SNMP 配置引导 + 指标模型 + 轻量历史起点）。
- **风险/成本**：指标粒度较粗（分钟级轮询）；进程级/内核级深度指标不足；Windows 需启用 SNMP Service 或走 WMI 桥接；目标机需开放 UDP 161 且配 community（安全需 v3）。
- **适用**：含 Windows 的混合环境、求快速见效。

### 9.2 方案 B —— 统一 eBPF

- **架构**：新增 `backend/services/ebpf_collector.py` + C/CO-RE 探针（基于 `bcc` 或 `libbpf`），内核级采集进程/IO/网络/调度。仅 Linux，需内核 ≥4.9（推荐 5.x+）。
- **依赖**：`bcc`/`libbpf` + 内核头（仅监控模块，仅 Linux）；需安全评估（加载内核探针的权限与稳定性）。
- **落地工作量**：高（探针开发 + CO-RE 兼容 + 安全评估，~3+ 人周）。
- **风险/成本**：**仅 Linux**，Windows 不支持；内核版本门槛；开发复杂度高；生产环境加载探针需谨慎。
- **适用**：Linux 服务器为主、有内核级排障诉求。

### 9.3 方案 C —— SNMP 常规 + eBPF 深度诊断结合

- **架构**：常规监控走 SNMP（覆盖全量主机）；深度排障按需挂载 eBPF 探针（进程级火焰图、IO 延迟、网络重传等）。双栈共用 `HostMetrics` 模型与统一告警。
- **依赖**：`pysnmp` + `bcc`/`libbpf`（均仅监控模块）。
- **落地工作量**：高（双栈，~4+ 人周）。
- **风险/成本**：双栈运维成本高；eBPF 仍受 Linux 限制；需统一指标模型与告警。
- **适用**：兼顾覆盖与深度、可渐进落地。

### 9.4 推荐结论

> **状态（2026-07-28）**：本推荐（SNMP(A) 主干 + eBPF(C) 分阶段）已被 PM 采纳为 PRD 暂定结论；T5 在选型签字前仅做 P1-7 exec/SSH 兜底（解决空白），标 BLOCKED。

**推荐：以方案 A（SNMP）为当前迭代落地主干，预留方案 C 的 eBPF 扩展点（分阶段）**。

- 理由：用户明确「统一使用 snmp 协议」，SNMP 无侵入、跨平台（含 Windows）、实现成熟、改造成本最低，能最快解决 P0-6 监控空白并满足 P2-1「统一可观测、降低纳管成本」。
- eBPF 按用户「可以使用 3. eBPF 内核级宿主监控」定位为**深度诊断补充**（方案 C 的精神），在 SNMP 主干稳定后作为**按需挂载**的增强，而非本轮强依赖——避免双栈同时上线的运维与安全风险。
- **本轮（T5）只做 exec/SSH 兜底采集（P0-6/P1-7）解决空白**，SNMP/eBPF 采集器作为确认后的独立迭代（独立 PRD/任务），且因 `HostMetrics` 抽象，前端零改动。

> **BLOCKED 声明**：T5 的 SNMP/eBPF 演进部分**待用户确认方向（A / B / C 或本推荐 A+预留C）后**再进入实现。当前 T5 仅含「exec/SSH 兜底 + 空态引导」可先行。

---

## 10. 验收映射（对应 PRD §7）

| 验收项 | 对应任务 |
|--------|----------|
| 接管不报错（P0-1） | T1 |
| 看板不卡「加载中」（P0-2） | T1 |
| 类型下拉只显名（P0-3） | T2 |
| 输出无菱形乱码（P0-4） | T3 |
| SSH 终端稳定（P0-5） | T4 |
| 监控不空白（P0-6） | T5（兜底先行） |
| 部署后 systemctl enable --now（P1-1） | T2 |
| 表单含安装包/依赖/软件/数据路径（P1-2/P1-4） | T2 |
| 非 systemd/Windows 友好（P1-3） | T2+T3 |
| 脚本对齐脚本家园（P1-5） | T2 |
| 看板套 Slate+Teal（P1-6） | T1 |
| 监控架构选型落地（P2-1） | T5（BLOCKED，待确认） |
