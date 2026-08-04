# 架构设计：service-panel 本轮增量（Continued 2026-07-28）

> 架构师：高见远（software-architect）
> 输入 PRD：`docs/prd-service-panel-continued-2026-07-28.md`
> 技术栈：FastAPI + React18/Vite（既有栈复用）；设计规范 `--sp-*` 浅色令牌（Slate+Teal）
> 关键决策：AI 运维策略 **选 A（本地/离线模型）** —— 优先本地部署的开源模型，断网可用

---

## Part A：系统设计

### 1. 实现方案 + 框架选型

#### 1.1 核心难点

| 难点 | 现状核对（代码实测） | 方案 |
|------|----------------------|------|
| **P0-1 接管空白页** | `Dashboard.jsx:99-105` 用 `setShowImport(true)` 打开 `ImportModal`（**并非** `navigate` 到未注册路由）；空白页更可能源于 `ImportModal` 子组件（扫描/探测接口异常未兜底）运行时崩溃 | 让 Modal 内各步骤均做错误兜底；新增「选主机→扫描→勾选」步骤，复用既有 `/discover/*` |
| **P0-2 中间件乱码** | `executor.py` 已统一 `decode_bytes`；但 `process_manager.get_logs` 的 `systemd` 分支、`middleware_service.get_logs/start/stop` 仍直接 `journalctl`/`systemctl` 且未走 `has_systemd()` 判定 | 日志/启停统一经 `executor`（已解码）+ 声明 UTF-8；前端 xterm 字体回退 |
| **P0-3 非 systemd 降级** | `middleware_service._enable_and_start` 已对部署做 `has_systemd()` 判定；但 `start/stop/restart/refresh_status/get_logs` 仍无条件走 systemctl | 全生命周期方法统一 `has_systemd()` 守卫，缺失时返回可读提示 |
| **P0-4 巡检 500** | `patrol.py:256-272` 在 `_patrol_server_agent` 中引用**未定义的 `service` 变量**（该函数无 `service` 形参）→ `patrol_status!="healthy"` 时 NameError→500 | 为 `_patrol_server_agent` 增加可选 `service=None` 形参，归档块 `if service is not None` 守卫 |
| **P1-1 按主机扫描** | 已有 `/services/discover/paths`、`/discover/systemd`、`/discover/docker` 三个独立端点 | 新增聚合端点 `GET /services/scan-host?server_id=` 一并返回「目录/进程/systemd unit」三类 |
| **P1-2 接管后自启** | 已有 `/import/systemd` 与 `import_systemd` 路由；`ProcessManager` 有 `enable` 能力 | 接管后支持查看 unit 日志 + `systemctl enable --now`（systemd 主机） |
| **P1-3 备份清单** | `backup_manager.create_backup_zip` 写死 `BACKUP_FILES=["service_panel.db","config.yaml"]` | 入参化 `entries`；前端两步向导（内容→目标） |
| **P1-4 本地/可配/可开关（A）** | `_get_openai_client` 已用 `AsyncOpenAI(base_url, api_key)` | 抽统一 `LLMClient`：本地模式指向 Ollama OpenAI 兼容 `/v1`，`api_key="ollama"`，**零新增硬依赖** |

#### 1.2 框架选型（全复用既有栈）

- **后端**：FastAPI + SQLAlchemy + Pydantic v2（沿用）；新增仅 `backend/utils/llm_client.py`（纯 Python，复用 `openai` SDK）。
- **前端**：React18 + Vite + lucide-react（沿用）；新增共享 `StepBar`/`WizardModal` 组件 + `aiSettings.js` 辅助。
- **本地 LLM 接入**：**主路径 = OpenAI 兼容 HTTP**（Ollama `/v1`、LM Studio、vLLM 均兼容），复用既有 `openai` SDK 与 `tools` 函数调用，不改调用范式；**可选路径 = `ollama` Python SDK 原生 `/api/chat`**（仅用于非工具场景，标记可选）。
- **编码统一**：锁定 `backend/utils/encoding.py:decode_bytes` 为唯一「字节→文本」入口（PRD 已落地），本轮回填 `process_manager`/`middleware_service` 中所有遗漏路径。
- **设计系统**：复用 `web-ui/src/theme/tokens.css` 的 `--sp-*` 令牌，禁止硬编码颜色/间距。

---

### 2. 文件列表（本轮新增/修改，相对仓库根）

#### 后端（新增 / 修改）
- `backend/utils/llm_client.py` ★新增 — 统一 LLM 客户端工厂（local/remote/fallback），所有 AI 调用的唯一入口
- `backend/utils/host_scan.py` ★新增 — 按 `server_id` 聚合扫描「目录项目 / 进程 / systemd unit」三类
- `backend/schemas.py` 修改 — 新增 `LLMSettingsReq`/`LLMSettingsResponse`、`BackupEntry`/`BackupEntriesReq`
- `backend/models.py` 修改 — 文档化/补充 `SystemSetting` 键（`ai_enabled`/`ai_mode`/`local_*`/`remote_*`）
- `backend/routes/ai.py` 修改 — 改用 `llm_client`；新增 `GET/POST /settings`（开关/模式/endpoint）；调用前读 `ai_enabled` 闸门
- `backend/routes/patrol.py` 修改 — P0-4 修复（`_patrol_server_agent` 增加 `service=None` 形参 + 归档守卫）；改用 `llm_client`
- `backend/routes/services.py` 修改 — 新增 `GET /services/scan-host`；`import/path`、`import/systemd` 支持接管后查看日志与 `enable --now`
- `backend/utils/process_manager.py` 修改 — `get_logs`/`start_service`/`stop_service` 对齐 `has_systemd()`；非 systemd 返回可读提示
- `backend/services/middleware_service.py` 修改 — `start/stop/restart/refresh_status/get_logs` 统一 `has_systemd()` 守卫，降级 nohup/进程探测并返回可读错误
- `backend/routes/middleware.py` 修改 — 日志/启停在无 systemd 时返回可读信封而非 `journalctl` 报错
- `backend/routes/backup.py` 修改 — `BackupSettingsReq` 增加 `entries`；`POST /run` 消费清单
- `backend/utils/backup_manager.py` 修改 — `create_backup_zip(entries)` 仅打包勾选项；预设项默认勾选「数据库+配置」
- `requirements.txt` / `requirements-prod.txt` 修改 — 声明可选 `ollama` SDK；主路径零新增硬依赖（OpenAI 兼容）

#### 前端（新增 / 修改）
- `web-ui/src/components/ui/StepBar.jsx` ★新增 — 共享 `--sp-*` 浅色步骤条（接管/备份/部署向导复用）
- `web-ui/src/components/ui/WizardModal.jsx` ★新增 — 共享弹窗容器（标题/关闭/步骤槽）
- `web-ui/src/utils/aiSettings.js` ★新增 — 拉取 AI 设置 + 按 `ai_enabled` 闸门 UI 的辅助
- `web-ui/src/pages/Dashboard.jsx` 修改 — 接管 Modal 错误兜底（P0-1）+ 新增扫描步骤（P1-1）+ systemd 自启选项（P1-2）
- `web-ui/src/components/ServerSelector.jsx` 修改 — 默认带入 `ceshi / 192.168.220.150`；连通态展示
- `web-ui/src/pages/Middlewares.jsx` 修改 — xterm 声明 UTF-8、字体回退；无 systemd 时显示可读提示
- `web-ui/src/pages/BackupManage.jsx` 修改 — 两步向导（内容清单→目标）
- `web-ui/src/pages/AIManage.jsx` 修改 — 浅色三栏布局 + 顶部策略栏（开关/模式/endpoint）
- `web-ui/src/pages/Patrol.jsx` 修改 — 区分「无服务」与「拉取失败」；引导至服务器巡检
- `web-ui/src/pages/DeployManage.jsx` 修改 — 浅色步骤条 + 卡片表单

> ★ = 本轮新增文件；其余为修改。

---

### 3. 数据结构与接口（类图 / 接口签名）

```mermaid
classDiagram
    %% ===== 统一 LLM 客户端（本地/远程，策略 A） =====
    class LLMSettings {
        +bool ai_enabled
        +str ai_mode
        +str remote_base_url
        +str remote_api_key
        +str remote_model
        +str local_base_url
        +str local_model
        +str local_api_key
        +int local_timeout
        +str fallback
    }
    class LLMClient {
        <<interface>>
        +chat_completion(messages, tools, stream, timeout) dict
    }
    class OpenAICompatibleClient {
        -AsyncOpenAI _client
        -str _model
        +chat_completion(messages, tools, stream, timeout) dict
    }
    class OllamaNativeClient {
        -str _base_url
        -str _model
        +chat_completion(messages, tools, stream, timeout) dict
    }
    class LLMClientFactory {
        +get_llm_client(db) LLMClient
        +from_settings(s: LLMSettings) LLMClient
    }
    LLMClient <|.. OpenAICompatibleClient
    LLMClient <|.. OllamaNativeClient
    LLMClientFactory ..> LLMClient : creates
    LLMClientFactory ..> LLMSettings : reads

    %% ===== 接管扫描（P1-1） =====
    class HostScanService {
        +scan_host(server_id, db) HostScanResult
    }
    class HostScanResult {
        +bool has_systemd
        +list~ProjectItem~ projects
        +list~ProcessItem~ processes
        +list~SystemdUnitItem~ systemd_units
    }
    class ProjectItem {
        +str path
        +str name
        +str language
        +int port
        +bool has_systemd_unit
    }
    class ProcessItem {
        +int pid
        +str name
        +int port
        +str cmdline
    }
    class SystemdUnitItem {
        +str unit_name
        +str status
        +str deploy_path
    }
    HostScanService ..> HostScanResult : returns
    HostScanResult *-- ProjectItem
    HostScanResult *-- ProcessItem
    HostScanResult *-- SystemdUnitItem

    %% ===== 备份清单（P1-3） =====
    class BackupEntry {
        +str type
        +str path
        +str label
    }
    class BackupSettings {
        +bool local_enabled
        +str local_path
        +bool network_enabled
        +str network_type
        +str network_path
        +list~BackupEntry~ entries
        +int interval_hours
    }
    class BackupManager {
        +create_backup_zip(entries, base_dir) str
        +run_backup_now(db, server_id, entries)
    }
    BackupSettings *-- BackupEntry
    BackupManager ..> BackupSettings : consumes

    %% ===== 既有领域类（参考，本轮收敛编码/降级） =====
    class ProcessManager {
        +get_logs(...) str
        +start_service(...) tuple
        +stop_service(...) bool
        +has_systemd() bool
        +list_systemd_units() list
    }
    class MiddlewareService {
        +start(db, id)
        +stop(db, id)
        +get_logs(db, id, tail) str
        +refresh_status(db, id)
    }
    class Service {
        +int id
        +str name
        +str deploy_path
        +str start_command
        +str systemd_unit
        +str source
    }
    MiddlewareService ..> ProcessManager : uses
```

#### 3.1 关键接口签名

**统一 LLM 客户端（策略 A 核心）**
```python
# backend/utils/llm_client.py
@dataclass
class LLMSettings:
    ai_enabled: bool = True
    ai_mode: str = "remote"          # "remote" | "local"
    remote_base_url: str = "https://api.openai.com/v1"
    remote_api_key: str = ""
    remote_model: str = "gpt-4o-mini"
    local_base_url: str = "http://localhost:11434/v1"   # Ollama OpenAI 兼容端点
    local_model: str = "qwen2.5:7b"
    local_api_key: str = "ollama"
    local_timeout: int = 120
    fallback: str = "none"           # "none" | "remote" | "local"

class LLMClient(Protocol):
    async def chat_completion(self, *, messages, tools=None, stream=False, timeout=60) -> Any: ...

def get_llm_client(db) -> LLMClient:
    """读 SystemSetting → 校验 ai_enabled(关闭抛 403) → 按 ai_mode 构造客户端；
    本地优先，local 不可达且 fallback='remote' 时降级远程。"""
```

**接管扫描（P1-1）**
```python
# backend/utils/host_scan.py + backend/routes/services.py
GET /api/services/scan-host?server_id=<id|null>
# 返回 HostScanResult: { has_systemd, projects[], processes[], systemd_units[] }
#   复用 services.discover_paths / discover_systemd / ProcessManager.get_network_connections
```

**备份请求体（P1-3）**
```python
# backend/schemas.py
class BackupEntry(BaseModel):
    type: Literal["file", "dir"]
    path: str
    label: Optional[str] = None

class BackupSettingsReq(BaseModel):
    local_enabled: bool
    local_path: str
    network_enabled: bool
    network_type: str
    network_path: str
    network_username: str = ""
    network_password: str = ""
    interval_hours: int
    entries: List[BackupEntry] = []     # ★新增：勾选的备份内容清单
```

**AI 设置（P1-4）**
```python
# backend/schemas.py
class LLMSettingsReq(BaseModel):
    ai_enabled: bool
    ai_mode: str                       # "remote" | "local"
    remote_base_url: str = "https://api.openai.com/v1"
    remote_api_key: str = ""           # 加密存储
    remote_model: str = "gpt-4o-mini"
    local_base_url: str = "http://localhost:11434/v1"
    local_model: str = "qwen2.5:7b"
    local_api_key: str = "ollama"
    local_timeout: int = 120
    fallback: str = "none"

# 路由
GET  /api/ai/settings   -> LLMSettingsResponse
POST /api/ai/settings   -> {message}
```

---

### 4. 程序调用流程（时序图）

#### 4.1 接管扫描 → 远程 SSH 发现已有服务（P0-1 / P1-1）

```mermaid
sequenceDiagram
    participant U as 用户
    participant D as Dashboard.jsx(ImportModal)
    participant SS as ServerSelector
    participant API as services.py /scan-host
    participant HS as HostScanService
    participant EX as Executor(get_executor)
    participant PM as ProcessManager
    U->>D: 点击「接管已有服务」
    D->>D: setShowImport(true) 打开向导弹窗(错误兜底)
    U->>SS: 选择主机(默认 ceshi/192.168.220.150)
    U->>D: 点击「扫描已有服务」
    D->>API: GET /api/services/scan-host?server_id=X
    API->>HS: scan_host(server_id, db)
    HS->>EX: get_executor(server_id, db)
    HS->>EX: has_systemd()
    alt 有 systemd
        HS->>PM: list_systemd_units()
    end
    HS->>EX: discover_paths() 目录项目
    HS->>EX: get_network_connections() 进程/端口
    HS-->>API: HostScanResult{projects,processes,systemd_units,has_systemd}
    API-->>D: 200 {code:0,data,message}
    D->>D: Tab 卡片展示三类 + 可勾选(has_systemd=false 隐藏 unit 视图)
    U->>D: 勾选 + 确认参数(路径/启动命令/开机自启)
    D->>API: POST /api/services/import/path | /import/systemd
    API-->>D: Service 对象
    D->>D: toast 成功(可读错误态兜底)
```

#### 4.2 本地 LLM 运维对话流程（策略 A）

```mermaid
sequenceDiagram
    participant U as 用户
    participant FE as AIManage.jsx
    participant S as aiSettings.js
    participant API as ai.py
    participant LC as LLMClientFactory
    participant LLM as OpenAICompatibleClient
    participant OL as 本地 Ollama(/v1)
    U->>FE: 打开 AI 运维页
    FE->>S: GET /api/ai/settings
    S-->>FE: {ai_enabled, ai_mode:"local", local_base_url, local_model}
    alt ai_enabled=false
        FE->>FE: 隐藏 AI 入口 / 显示引导
    else ai_enabled=true
        U->>FE: 发起会话 + 发送消息
        FE->>API: POST /api/ai/sessions(service_id)
        API->>LC: get_llm_client(db)
        LC->>LC: 读 ai_enabled → false 抛 403 拒绝调用
        LC->>LC: ai_mode="local" → OpenAICompatibleClient(local_base_url,"ollama",local_model)
        API-->>FE: {session_id}
        FE->>API: POST /api/ai/sessions/{id}/chat (SSE)
        API->>LLM: chat.completions.create(model,messages,tools,stream)
        LLM->>OL: POST /v1/chat/completions(函数调用)
        OL-->>LLM: 流式 tokens + tool_calls
        LLM-->>API: 流式内容
        API-->>FE: SSE data:{content}/action/action_result
        FE->>FE: 渲染对话流 + 可折叠 execute_command 卡片
    end
```

#### 4.3 备份两步向导流程（P1-3）

```mermaid
sequenceDiagram
    participant U as 用户
    participant BM as BackupManage.jsx
    participant API as backup.py
    participant BK as backup_manager
    participant FS as 本地/网络存储
    U->>BM: 打开备份页
    BM->>API: GET /api/backup/settings
    API-->>BM: {entries(预设默认勾选库+配置), local_enabled, network_enabled...}
    U->>BM: Step1 勾选/增删备份内容(文件/目录)
    BM->>API: GET /api/system/fs/browse (自定义路径)
    U->>BM: Step2 选择目标(本地路径 / SMB/NFS/UNC)
    U->>BM: 点击「立即备份」
    BM->>API: POST /api/backup/run {entries:[...]}
    API->>BK: run_backup_now(db, server_id, entries)
    BK->>BK: create_backup_zip(entries) 仅打包勾选项
    BK->>FS: push_backup(zip, settings)
    BK-->>API: 成功
    API-->>BM: {message:"Backup executed successfully"}
    BM->>BM: toast 成功
```

#### 4.4 巡检 500 修复（P0-4）— 关键改动点

```mermaid
sequenceDiagram
    participant Caller as trigger_server_patrol / stream
    participant Agent as _patrol_server_agent
    participant DB as DB
    participant LLM as LLMClient
    Caller->>Agent: _patrol_server_agent(server_id, name, executor, db, triggered_by, service=None)
    Agent->>LLM: 巡检推理(异常主机)
    Agent->>DB: 写入 ServerPatrol(patrol_status="critical")
    alt patrol_status != "healthy"  (旧代码此处引用未定义 service → 500)
        Note over Agent: 修复：if service is not None: 才执行归档
        Agent->>Agent: service is None(服务器巡检无 Service) → 跳过归档
    end
    Agent-->>Caller: ServerPatrol (200, 不再 500)
```

---

### 5. 待明确事项（Anything UNCLEAR）

1. **P0-1 根因待抓运行时**：当前代码 `setShowImport(true)` 打开 `ImportModal`，并非 `navigate` 到未注册路由；空白页更可能源于 Modal 子组件（如 `ImportByPath` 扫描/探测）运行时崩溃。建议实现时抓一次前端 console 确认，并在 Modal 内对所有步骤加错误兜底（设计已含）。
2. **`_patrol_service` 疑似缺失定义**：`patrol.py` 中 `trigger_patrol`(630) 与 `patrol_loop`(539) 调用 `_patrol_service`，但全文件无其定义（仅 `_patrol_server_agent` 存在）。本轮**仅按 PRD 修复 server-agent 的 `service` 未定义**；服务巡检入口的 `_patrol_service` 缺失建议另行排查（是否应在 `services.py` 定义并导入）。
3. **Q3（P1-3）默认勾选项**：建议默认勾选「数据库(service_panel.db) + 配置文件(config.yaml)」，用户可增删；全量/自定义二选一待确认（设计默认「自定义清单、预勾库+配置」）。
4. **本地模型函数调用兼容性**：部分小模型不支持 `tools`；推荐 Qwen2.5 / Llama3.1+ / DeepSeek-V2/V3 等支持函数调用的模型。若模型不支持 tools，execute_command 工具调用会失效（仅文本建议）。
5. **「可本地」歧义 (b) 执行通道**：用户选 A（推理本地化），**本轮不涉及**「本地直接执行运维命令而非走后端 API」的 (b) 通道；命令执行仍经后端 executor/Agent（与现有 AI 运维一致）。

---

## Part B：任务分解

### 6. 依赖包列表（Required Packages）

**后端（Python）**
```
fastapi                  # 既有 Web 框架
sqlalchemy               # 既有 ORM
pydantic>=2.0            # 既有 schema
openai>=1.0.0            # 既有；本地模型主路径复用其 OpenAI 兼容客户端（零新增硬依赖）
httpx>=0.27.0            # 既有；LLM 客户端异步 HTTP
ollama                   # 可选：仅 Ollama 原生 /api/chat 路径使用（默认不装，主路径走 openai 兼容）
psutil / paramiko        # 既有；进程/SSH 探测
```
> 说明：策略 A 主路径 = 本地 Ollama 暴露的 OpenAI 兼容 `/v1` 端点，`AsyncOpenAI(base_url="http://host:11434/v1", api_key="ollama")` 即可，**无需新增任何硬依赖**。`ollama` SDK 仅作为可选的 Native 适配器。

**前端（Node）**
```
react / react-dom        # 既有
vite                     # 既有构建
lucide-react             # 既有图标
（无新增 npm 依赖；仅新增本地共享组件 StepBar / WizardModal / aiSettings.js）
```

---

### 7. 任务列表（有序、含依赖、按实现顺序）

> 规则：≤5 任务；每任务≥3 文件；首个任务=项目基础设施；按功能模块分组；尽量仅依赖 T01。

#### T01 — 共享基础层：统一 LLM 客户端 + AI 设置模型 + 前端公共步骤条/设置组件 + 依赖声明  ⭐基础设施
- **Source Files**：
  - `backend/utils/llm_client.py` ★新增
  - `backend/schemas.py` 修改（`LLMSettingsReq`/`LLMSettingsResponse`/`BackupEntry`/`BackupEntriesReq`）
  - `web-ui/src/components/ui/StepBar.jsx` ★新增
  - `web-ui/src/utils/aiSettings.js` ★新增
  - `requirements.txt` / `requirements-prod.txt` 修改（声明可选 `ollama`）
- **Dependencies**：无（基础设施，最先做）
- **Priority**：P0
- **说明**：所有 AI 调用与浅色向导的共享底座；定义 `LLMSettings`/`LLMClient` 契约、`StepBar` 组件、`aiSettings` 闸门辅助。

#### T02 — 中间件日志/启停编码统一 + 非 systemd 友好降级（P0-2 / P0-3）
- **Source Files**：
  - `backend/utils/process_manager.py` 修改（`get_logs`/`start_service`/`stop_service` 对齐 `has_systemd()`；非 systemd 返回可读提示）
  - `backend/services/middleware_service.py` 修改（`start/stop/restart/refresh_status/get_logs` 统一守卫 + nohup 降级 + 可读错误）
  - `backend/routes/middleware.py` 修改（无 systemd 时返回可读信封）
  - `web-ui/src/pages/Middlewares.jsx` 修改（xterm 声明 UTF-8、字体回退、无 systemd 提示）
- **Dependencies**：无（依赖既有 `backend/utils/encoding.py:decode_bytes`，不依赖 T01）
- **Priority**：P0

#### T03 — 接管流程修复 + 按主机扫描已有服务 + systemd 自启（P0-1 / P1-1 / P1-2）
- **Source Files**：
  - `backend/utils/host_scan.py` ★新增（`scan_host` 聚合三类）
  - `backend/routes/services.py` 修改（`GET /scan-host`；`import/path`、`import/systemd` 支持日志查看与 `enable --now`）
  - `web-ui/src/pages/Dashboard.jsx` 修改（Modal 错误兜底 + 扫描步骤 + 自启选项）
  - `web-ui/src/components/ServerSelector.jsx` 修改（默认 `ceshi / 192.168.220.150`）
- **Dependencies**：[T01]（复用 `StepBar`）
- **Priority**：P0（P0-1）/ P1（P1-1/P1-2）

#### T04 — 备份两步向导：选择内容清单 + 选择目标（P1-3 / P2-3）
- **Source Files**：
  - `backend/routes/backup.py` 修改（`BackupSettingsReq.entries`；`POST /run` 消费清单）
  - `backend/utils/backup_manager.py` 修改（`create_backup_zip(entries)` 仅打包勾选项；预设默认勾选库+配置）
  - `web-ui/src/pages/BackupManage.jsx` 修改（两步向导：内容→目标）
- **Dependencies**：[T01]（复用 `StepBar`；`BackupEntriesReq` 契约来自 T01）
- **Priority**：P1

#### T05 — AI 运维本地模型接入 + 巡检 500 修复 + 浅色 UI 重构（P0-4 / P1-4 / P2-1 / P2-2）
- **Source Files**：
  - `backend/routes/ai.py` 修改（改用 `llm_client`；`GET/POST /settings`；调用前 `ai_enabled` 闸门）
  - `backend/routes/patrol.py` 修改（P0-4：`_patrol_server_agent` 加 `service=None` 形参 + 归档守卫；改用 `llm_client`）
  - `web-ui/src/pages/AIManage.jsx` 修改（浅色三栏 + 顶部策略栏）
  - `web-ui/src/pages/Patrol.jsx` 修改（区分无服务/拉取失败；引导服务器巡检）
  - `web-ui/src/pages/DeployManage.jsx` 修改（浅色步骤条 + 卡片表单）
- **Dependencies**：[T01]（复用 `llm_client` + `aiSettings` + `StepBar`）
- **Priority**：P0（P0-4）/ P1（P1-4）/ P2（P2-1/P2-2）

---

### 8. 共享知识（跨文件约定，Shared Knowledge）

1. **编码统一封装（唯一入口）**：所有「字节→文本」必须经由 `backend/utils/encoding.py:decode_bytes`，禁止在 `process_manager`/`middleware_service` 等处散落 `decode("utf-8", errors="replace")`。日志/命令回显经 `executor` 已解码；前端 xterm 必须声明 `UTF-8` 且配置等宽字体回退。
2. **统一 LLM 客户端（策略 A）**：所有 AI 推理（ai.py、patrol.py）**必须**经 `backend/utils/llm_client.py:get_llm_client(db)`，不得再各自 `AsyncOpenAI(...)`。本地模式 = `base_url` 指向 Ollama/LM Studio/vLLM 的 OpenAI 兼容 `/v1`，`api_key="ollama"`。调用前 `llm_client` 校验 `ai_enabled`（关闭抛 403，前端隐藏入口）。
3. **systemd 可用性守卫**：任何 `journalctl`/`systemctl` 调用前必须 `executor.has_systemd()`（或 `ProcessManager` 模式判定）；缺失时返回可读提示「目标主机无 systemd，无法使用 journalctl/systemctl」，禁止 exit=1/乱码。
4. **响应信封**：middleware 路由沿用 `{code, data, message}`；其他路由沿用 FastAPI 默认 `{detail:...}`；备份/巡检返回普通 JSON。AI 对话走 SSE（`data: {content/action/action_result/done}`）。
5. **设计令牌**：全站仅用 `web-ui/src/theme/tokens.css` 的 `--sp-*` 变量；向导类页面统一复用 `StepBar`/`WizardModal`，禁止硬编码颜色/间距。
6. **设置命名空间**：备份配置按 `server_id` 前缀隔离（`backup_` / `backup_{id}_`）；AI 设置键 `ai_enabled`/`ai_mode`/`local_*`/`remote_*` 存 `SystemSetting`（key-value JSON，无需改表结构）。
7. **日期/编码**：所有日期存 ISO 8601；API Key 等敏感字段经 `EncryptedString` 加密落库。

---

### 9. 任务依赖图（Task Dependency Graph）

```mermaid
graph TD
    T01["T01 共享基础层<br/>(LLM客户端+设置模型+StepBar+依赖)"]
    T02["T02 中间件编码/降级<br/>(P0-2/P0-3)"]
    T03["T03 接管扫描+自启<br/>(P0-1/P1-1/P1-2)"]
    T04["T04 备份两步向导<br/>(P1-3/P2-3)"]
    T05["T05 AI本地模型+巡检修复+浅色UI<br/>(P0-4/P1-4/P2-1/P2-2)"]

    T01 --> T03
    T01 --> T04
    T01 --> T05
    T02 -.独立.-> T02

    classDef infra fill:#CCFBF1,stroke:#0D9488,color:#0F172A;
    classDef p0 fill:#FEE2E2,stroke:#DC2626,color:#0F172A;
    classDef p1 fill:#FEF3C7,stroke:#D97706,color:#0F172A;
    classDef p2 fill:#D1FAE5,stroke:#059669,color:#0F172A;
    class T01 infra;
    class T02,T03 p0;
    class T04,T05 p1;
```
