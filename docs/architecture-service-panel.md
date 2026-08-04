# Service Panel 运维面板 —— 架构设计与任务分解

> 文档版本：v1.0
> 作者：架构师（software-architect）
> 适用范围：前端全面重构（统一 Design Tokens + Sidebar/Toolbar/Tab 布局）+ 后端中间件真实部署模块（Nginx / Redis / MongoDB / MinIO）
> 唯一设计标准源：`D:\01【working】\000-【自动化运维工具】\UI_DESIGN_SPEC(1).md`

---

## 1. 实现方案 + 框架选型

### 1.1 困难点与选型

| 难点 | 选型 / 方案 | 理由 |
|------|------------|------|
| 前端配色违规（暗色玻璃拟态 + 蓝紫渐变） | **CSS 变量主题（单一来源）+ 轻量受控组件**，不引 UI 库 | 规范明确禁止 MUI/Tailwind/硬编码色；项目已用 React+Vite 轻栈，自建组件最贴合 |
| 组件一致性（按钮/输入框/弹窗/Tab） | 自建 `src/components/ui/*` 受控组件，全部引用 tokens | 复用率高、可控、零依赖 |
| 三栏布局（Sidebar+Toolbar+Tab） | 重写 `AppLayout`/`Sidebar`/`Toolbar`/`TabBar`，替换现有两栏 `App.jsx` | 对齐规范 4.2 章节 |
| 中间件真实部署 | **docker-compose 真实部署**为主路径；`get_executor` 复用执行 shell | 决策 Q1/Q3：机制用容器、支持本机/远程 |
| compose 模板参数来源 | 严格取自「脚本家园」经过实践的版本与端口（见下表） | 决策 Q2：参数照脚本家园，机制用容器 |
| 生命周期管理 | 后端 `middleware_service` 封装 compose 生成 + 启停/重启/状态/日志/删除 | router/service/model 分层，复用 executor 文件与执行能力 |
| 状态轮询 | 部署/启动后轮询 `docker ps`/`docker inspect` 直至 running 或超时 | 容器拉起为异步过程，需前端可见状态 |

### 1.2 版本与默认参数（取自脚本家园 install.py，经实践）

| 中间件 | 镜像（docker） | 默认端口 | 数据/配置目录 | 关键默认配置 | 控制台/附加 |
|--------|---------------|---------|--------------|-------------|------------|
| Nginx | `nginx:1.22` | 80 | `/usr/local/nginx/{html,conf,logs}` | conf 挂载 `/etc/nginx/conf.d` | — |
| Redis | `redis:6.2.6` | 6379 | `/usr/local/redis` | `requirepass 123456`、`bind 0.0.0.0` | — |
| MongoDB | `mongo:5.0.8` | 27017 | `/data/mongodb/{db,logs,conf}` | `bind_ip=0.0.0.0` | 脚本家园未设 auth |
| MinIO | `minio/minio:RELEASE.2022-02-05` | 9000(API) / 9001(Console) | `/mnt/data` | `MINIO_ROOT_USER=minioadmin` / `MINIO_ROOT_PASSWORD=minioadmin` | 控制台 :9001 |

> Docker 部署时将上述目录映射为宿主机 `${DATA_DIR}` 下的子目录挂载卷；`${DATA_DIR}` 默认 `/opt/service-panel/middleware/<type>-<name>`。

### 1.3 架构分层

```
前端 React18 + Vite
  ├─ theme/tokens.css         (Design Tokens 唯一来源, --sp-* 变量)
  ├─ components/ui/*          (Button/Input/Card/Modal/ConfirmDialog/StatusBadge)
  ├─ components/layout/*      (AppLayout/Sidebar/Toolbar/TabBar)
  ├─ pages/Middlewares.jsx    (新增中间件管理页)
  └─ pages/*.jsx              (存量 19 页套用 tokens)

后端 FastAPI + SQLAlchemy + Pydantic
  ├─ routes/middleware.py     (API 层, 薄)
  ├─ services/middleware_service.py (业务逻辑: compose 生成 + 生命周期)
  ├─ models.py                (MiddlewareInstance 模型, create_all 自动建表)
  ├─ schemas.py               (Pydantic: MiddlewareCreate/Response)
  ├─ utils/executor.py        (复用 get_executor(server_id, db))
  └─ main.py                  (注册 middleware router)
```

---

## 2. 文件清单（按 新建 / 修改 区分）

### 2.1 前端

**新建**
- `web-ui/src/theme/tokens.css` —— Design Tokens（`:root` 下 `--sp-*` 变量，唯一色/间距/圆角/阴影/字体内源）
- `web-ui/src/theme/theme.js` —— JS 对象镜像 tokens（供需要运行时取色/动态样式的组件引用，可选但建议）
- `web-ui/src/components/ui/Button.jsx` —— 主/次/危险/文字按钮
- `web-ui/src/components/ui/Input.jsx` —— 输入框（hover/focus/error/disabled）
- `web-ui/src/components/ui/Card.jsx` —— 卡片（可选标题区）
- `web-ui/src/components/ui/Modal.jsx` —— 通用弹窗（400px 类、淡入缩放）
- `web-ui/src/components/ui/ConfirmDialog.jsx` —— 二次确认弹窗（危险操作带 error 图标）
- `web-ui/src/components/ui/StatusBadge.jsx` —— 状态徽标（running/stopped/error/deploying）
- `web-ui/src/components/layout/AppLayout.jsx` —— 三栏容器（Sidebar+Toolbar+Content）
- `web-ui/src/components/layout/Sidebar.jsx` —— 侧边栏（240/64 收展、菜单搜索、底部退出）
- `web-ui/src/components/layout/Toolbar.jsx` —— 顶部栏（品牌区+Tab+右侧图标按钮）
- `web-ui/src/components/layout/TabBar.jsx` —— Tab 页签（新建/激活/关闭/中键关闭/空欢迎页）
- `web-ui/src/pages/Middlewares.jsx` —— 中间件管理页（新增）

**修改**
- `web-ui/src/App.jsx` —— 重写为基于 AppLayout 的三栏 + 路由/Sidebar 菜单接入
- `web-ui/src/main.jsx` —— 引入 `theme/tokens.css`（如当前未引入）
- `web-ui/src/index.css` —— 清理暗色玻璃拟态/蓝紫渐变/硬编码色，改为浅色 Slate 基底 + 引用 tokens
- `web-ui/index.html` —— `<title>` 改为「Service Panel」
- 存量页面套用 tokens（移除 `var(--accent-blue)`/`glass-panel`/`linear-gradient`/`backdrop-filter`）：
  `pages/Dashboard.jsx`、`pages/Deployments.jsx`、`pages/Servers.jsx`、`pages/Settings.jsx`、`pages/Ports.jsx`、`pages/Monitor.jsx`、`pages/Packaging.jsx`、`pages/BackupManage.jsx`、`pages/AuditLogs.jsx`、`pages/Login.jsx`、`pages/AIManage.jsx`、`pages/AIOps.jsx`、`pages/Patrol.jsx`、`pages/MobileClients.jsx`、`pages/NetworkClients.jsx`、`pages/SystemManage.jsx`、`pages/DeployManage.jsx`、`pages/SecurityTab.jsx`、`components/AIFloatingAssistant.jsx`
  （共 19 个文件引用了旧样式，需迁移；详见任务 T8/T9）

### 2.2 后端

**新建**
- `backend/routes/middleware.py` —— 中间件 API 路由（薄，调用 service）
- `backend/services/__init__.py` —— 服务层包标识（空文件）
- `backend/services/middleware_service.py` —— 核心业务逻辑（compose 模板生成 + 生命周期管理）
- `backend/services/middleware_templates.py`（可选拆分）—— 各中间件 docker-compose 模板常量

**修改**
- `backend/models.py` —— 新增 `MiddlewareInstance` 模型
- `backend/schemas.py` —— 新增 `MiddlewareCreate` / `MiddlewareResponse` / `MiddlewareUpdate`
- `backend/main.py` —— 导入并注册 `middleware.router`；修复 `/api` 路由乱码（见 §9 BUG#1）
- `backend/database.py` —— （可选）在 `migrate_db` 中对新表做显式保障（实际上 `create_all` 已自动建表）

> `backend/utils/executor.py` **不修改**，直接复用 `get_executor(server_id, db)`。

---

## 3. 数据结构与接口（类图 / 表）

### 3.1 `MiddlewareInstance` 模型字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Integer (PK) | 主键 |
| `server_id` | Integer (nullable) | 目标主机；`null`=本机，否则复用 `RemoteServer` |
| `type` | String | `nginx` / `redis` / `mongo` / `minio` |
| `name` | String | 实例/容器名（compose project 名，全局唯一） |
| `version` | String | 部署版本（如 `1.22` / `RELEASE.2022-02-05`） |
| `port` | Integer | 主机映射端口（API/主端口） |
| `data_dir` | String | 宿主机数据目录（compose 卷挂载根） |
| `status` | String | `deploying` / `running` / `stopped` / `error` / `deleted` |
| `container_id` | String (nullable) | 容器 ID（运行后回填） |
| `compose_path` | String (nullable) | 目标机上 `docker-compose.yml` 绝对路径 |
| `extra_config` | JSON | 扩展参数（如 redis_password / mongo_user / minio_console_port） |
| `created_at` | DateTime | 创建时间 |
| `updated_at` | DateTime (onupdate) | 更新时间 |

### 3.2 API 清单（前缀 `/api/middleware`）

| 方法 | 路径 | 说明 | 请求 | 响应 |
|------|------|------|------|------|
| POST | `/api/middleware/deploy` | 真实部署（生成 compose→写目标机→`up -d`→轮询） | `MiddlewareCreate` | `MiddlewareResponse` |
| GET | `/api/middleware` | 列表（`?server_id=` 可选） | — | `MiddlewareResponse[]` |
| GET | `/api/middleware/{id}` | 详情 | — | `MiddlewareResponse` |
| POST | `/api/middleware/{id}/start` | 启动（`docker compose up -d`） | — | `MiddlewareResponse` |
| POST | `/api/middleware/{id}/stop` | 停止（`docker compose stop`） | — | `MiddlewareResponse` |
| POST | `/api/middleware/{id}/restart` | 重启（`docker compose restart`） | — | `MiddlewareResponse` |
| GET | `/api/middleware/{id}/status` | 刷新状态（解析 `docker ps`/`inspect`） | — | `MiddlewareResponse` |
| GET | `/api/middleware/{id}/logs?tail=200` | 容器日志（`docker compose logs`） | — | `{logs: string}` |
| DELETE | `/api/middleware/{id}` | 删除（`docker compose down -v` + 删库行；前端二次确认） | — | `{code:0}` |

### 3.3 类图（Mermaid）

```mermaid
classDiagram
    class MiddlewareInstance {
        +Integer id
        +Integer server_id
        +String type
        +String name
        +String version
        +Integer port
        +String data_dir
        +String status
        +String container_id
        +String compose_path
        +JSON extra_config
        +DateTime created_at
        +DateTime updated_at
        +to_dict() dict
    }

    class MiddlewareCreate {
        +String type
        +String name
        +String version
        +Integer server_id
        +Integer port
        +String data_dir
        +JSON extra_config
    }

    class MiddlewareResponse {
        +Integer id
        +Integer server_id
        +String type
        +String name
        +String version
        +Integer port
        +String data_dir
        +String status
        +String container_id
        +JSON extra_config
        +DateTime created_at
        +DateTime updated_at
    }

    class MiddlewareService {
        +deploy(db, payload) MiddlewareResponse
        +list(db, server_id) list
        +get(db, id) MiddlewareResponse
        +start(db, id) MiddlewareResponse
        +stop(db, id) MiddlewareResponse
        +restart(db, id) MiddlewareResponse
        +refresh_status(db, id) MiddlewareResponse
        +get_logs(db, id, tail) str
        +remove(db, id) None
        -_generate_compose(type, params) str
        -_resolve_executor(server_id, db) Executor
        -_poll_running(executor, compose_path, name, timeout) bool
    }

    class Executor {
        <<interface>>
        +exec_sync(cmd, timeout, cwd) dict
        +write_file(path, content) bool
        +read_file(path) str
        +is_remote() bool
    }

    class MiddlewareRouter {
        <<FastAPI APIRouter>>
        +POST /deploy
        +GET /
        +GET /{id}
        +POST /{id}/start
        +POST /{id}/stop
        +POST /{id}/restart
        +GET /{id}/status
        +GET /{id}/logs
        +DELETE /{id}
    }

    MiddlewareRouter ..> MiddlewareService : 调用
    MiddlewareService ..> MiddlewareInstance : ORM 读写
    MiddlewareService ..> Executor : get_executor()
    MiddlewareResponse ..> MiddlewareInstance : from_attributes
    MiddlewareCreate ..> MiddlewareInstance : 创建
```

---

## 4. 程序调用流程（时序图，Mermaid）

### 4.1 部署流程（前端 Middlewares 页 → 真实拉起容器）

```mermaid
sequenceDiagram
    actor U as 用户
    participant P as Middlewares.jsx
    participant R as middleware_router
    participant S as MiddlewareService
    participant DB as Database
    participant E as Executor(get_executor)
    participant H as 目标主机(本机/远程)

    U->>P: 填写参数，点击「部署」
    P->>R: POST /api/middleware/deploy (MiddlewareCreate)
    R->>S: deploy(db, payload)
    S->>DB: 写入 MiddlewareInstance(status=deploying)
    DB-->>S: instance(id)
    S->>S: _generate_compose(type, params) → yaml
    S->>E: _resolve_executor(server_id, db)
    E-->>S: Executor 实例
    S->>E: write_file(compose_path, yaml)
    E->>H: 落盘 docker-compose.yml
    S->>E: exec_sync("docker compose -f <path> up -d")
    E->>H: docker compose up -d
    H-->>E: exit_code / stdout
    E-->>S: {exit_code, stdout, stderr}
    loop 轮询(最长 ~120s)
        S->>E: exec_sync("docker ps --filter name=<name>")
        E->>H: docker ps
        H-->>E: 容器列表
        E-->>S: 解析状态
    end
    S->>DB: 更新 status/container_id
    DB-->>S: ok
    S-->>R: MiddlewareResponse(running/error)
    R-->>P: {code:0, data: MiddlewareResponse}
    P-->>U: 展示实例状态 + 容器日志入口
```

### 4.2 启停 / 状态 / 日志 / 删除（概览）

```mermaid
sequenceDiagram
    participant P as Middlewares.jsx
    participant R as middleware_router
    participant S as MiddlewareService
    participant DB as Database
    participant E as Executor
    participant H as 目标主机

    P->>R: POST /{id}/start|stop|restart
    R->>S: start/stop/restart(db, id)
    S->>DB: 取 instance(compose_path, server_id)
    S->>E: get_executor(server_id, db)
    S->>E: exec_sync("docker compose -f <path> <verb>")
    E->>H: docker compose verb
    S->>DB: 更新 status
    S-->>R: MiddlewareResponse

    P->>R: GET /{id}/status
    R->>S: refresh_status(db, id)
    S->>E: exec_sync("docker ps --filter name=<name>")
    S->>DB: 更新 status
    S-->>R: MiddlewareResponse

    P->>R: GET /{id}/logs?tail=200
    R->>S: get_logs(db, id, 200)
    S->>E: exec_sync("docker compose -f <path> logs --tail=200")
    S-->>R: {logs: ...}

    P->>R: DELETE /{id}  (前端已二次确认)
    R->>S: remove(db, id)
    S->>E: exec_sync("docker compose -f <path> down -v")
    S->>DB: 删除 instance 行(status=deleted 或直接 DELETE)
    S-->>R: {code:0}
```

---

## 5. 任务列表（有序、含依赖、验收点）

> 说明：任务按实现顺序排列，前端 T1→T3 打底，后端 T4→T6 并行推进，前端 T7 接入，T8/T9 全站迁移与清理，T10 后端 BUG 与自测。

### T1 — 建立 Design Tokens 主题（前端地基）
- **涉及文件**：`src/theme/tokens.css`(新)、`src/theme/theme.js`(新)、`src/main.jsx`(改，引入 tokens.css)、`src/index.css`(改，清违规样式，改为浅色 Slate 基底)
- **依赖**：无
- **验收**：`tokens.css` 用 `--sp-*` 命名完整定义规范全部色/间距/圆角/阴影/字体；`index.css` 移除 `glass-panel`/`linear-gradient`/`accent-blue`/`backdrop-filter`；页面默认背景为 `var(--sp-page-bg)`。

### T2 — 实现 UI 基础组件
- **涉及文件**：`src/components/ui/{Button,Input,Card,Modal,ConfirmDialog,StatusBadge}.jsx`(新)
- **依赖**：T1
- **验收**：6 个组件全部引用 tokens，无任何硬编码色；`ConfirmDialog` 宽 400px、危险操作带 error 图标、150ms 淡入+缩放；`Button` 支持 primary/default/danger/text 四态。

### T3 — 重写三栏布局并接入路由
- **涉及文件**：`src/components/layout/{AppLayout,Sidebar,Toolbar,TabBar}.jsx`(新)、`src/App.jsx`(改)
- **依赖**：T1、T2
- **验收**：Sidebar 240/64 收展(250ms ease-in-out)、含菜单搜索栏与底部「退出系统」；Toolbar 高 56px、品牌区随 Sidebar 联动、右侧 3 图标按钮；Tab 支持新建/激活/关闭/中键关闭/空欢迎页；系统名「Service Panel」。

### T4 — 中间件后端数据层（模型 + Schema + 建表）
- **涉及文件**：`backend/models.py`(改，新增 `MiddlewareInstance`)、`backend/schemas.py`(改，新增 `MiddlewareCreate/Response/Update`)
- **依赖**：无（与前端并行）
- **验收**：服务启动后 `middleware_instances` 表由 `create_all` 自动创建；字段齐全；`MiddlewareResponse` 可正常序列化（含 `from_attributes`）。

### T5 — 中间件生命周期服务（compose 模板 + 启停/状态/日志/删除）
- **涉及文件**：`backend/services/__init__.py`(新)、`backend/services/middleware_service.py`(新)
- **依赖**：T4
- **验收**：`_generate_compose` 按 type 产出合规 compose.yml（版本/端口/目录/鉴权严格取自脚本家园）；复用 `get_executor(server_id, db)` 写文件并执行 `up -d`；`_poll_running` 轮询至 running 或超时；`get_logs` 返回容器日志；`remove` 执行 `down -v`；所有 `exec_sync` 校验 `exit_code`。

### T6 — 中间件路由 + 注册
- **涉及文件**：`backend/routes/middleware.py`(新)、`backend/main.py`(改，注册 router)
- **依赖**：T4、T5
- **验收**：§3.2 全部 9 个 API 可用；统一响应信封 `{code,data,message}`；参数/状态错误返回 4xx；`main.py` 正确 `include_router`。

### T7 — 前端中间件管理页 + 路由接入
- **涉及文件**：`src/pages/Middlewares.jsx`(新)、`src/App.jsx`(改，路由 + Sidebar 菜单)、`src/components/layout/Sidebar.jsx`(改，新增菜单项)
- **依赖**：T3、T6
- **验收**：页面可列出实例、部署（参数可编辑：端口/数据目录/版本）、启停/重启、查看日志、删除（带二次确认）；调用 §3.2 API。

### T8 — 存量页面迁移套用 tokens
- **涉及文件**：19 个存量 page/component 文件（见 §2.1 修改清单）
- **依赖**：T2（使用 UI 组件）、T3（布局）
- **验收**：全部移除 `var(--accent-blue)`/`glass-panel`/`linear-gradient`/`backdrop-filter`；按钮/输入框/卡片/徽标改用 `components/ui/*` 或 tokens 变量；视觉统一为 Slate+Teal。

### T9 — 全站配色清理与一致性收尾
- **涉及文件**：`src/index.css`(改，收尾清理)、`web-ui/index.html`(改，title=Service Panel)
- **依赖**：T1、T8
- **验收**：全局无蓝紫渐变/霓虹/纯黑硬编码残留；`index.html` 标题为「Service Panel」；`lucide-react` 图标色继承文字色（无单独硬编码）。

### T10 — 后端 BUG 扫描与修复 + 中间件模块自测
- **涉及文件**：`backend/main.py`(改，去乱码)、`docs/backend-bugs.md`(新，BUG 清单)
- **依赖**：T4、T5、T6
- **验收**：§9 BUG#1 乱码修复；输出 BUG 清单供 QA；中间件 9 个 API 冒烟通过（本机 docker 可用前提下）。

---

## 6. 依赖包列表

### 6.1 前端
- **新增依赖：0**。继续复用现有 `react` / `react-dom` / `react-router-dom` / `lucide-react` / `axios`。
- 不引入 MUI / Tailwind / Ant Design（规范要求，且 Q10 已定）。
- 主题机制为纯 CSS 变量（无运行时样式库）。

### 6.2 后端
- **新增依赖：0**。`pyyaml>=6.0` 已在 `requirements.txt`/`requirements-prod.txt` 中，直接使用生成 compose；`get_executor` 已具备 shell 执行能力（subprocess 调宿主 `docker`，不引 docker SDK）。
- 远程部署复用 `paramiko`/`httpx`（已存在）经 `executor.py`。
- 架构预留扩展点：后续可加 `pull_image(image)` 离线预拉取（本轮不实现）。

---

## 7. 共享知识（跨文件约定）

1. **CSS 变量命名**：统一前缀 `--sp-`（Service Panel），定义在 `src/theme/tokens.css` 的 `:root`；映射规范 token，例如：
   `--sp-primary:#0D9488; --sp-primary-hover:#0F766E; --sp-primary-light:#CCFBF1; --sp-primary-bg:#F0FDFA; --sp-sidebar-bg:#1E293B; --sp-sidebar-hover:#334155; --sp-sidebar-active:#0D9488; --sp-sidebar-text:#CBD5E1; --sp-sidebar-text-muted:#64748B; --sp-page-bg:#F8FAFC; --sp-card-bg:#FFFFFF; --sp-input-bg:#FFFFFF; --sp-text-primary:#0F172A; --sp-text-secondary:#475569; --sp-text-muted:#94A3B8; --sp-text-on-dark:#F1F5F9; --sp-border-base:#E2E8F0; --sp-border-strong:#CBD5E1; --sp-success:#059669; --sp-success-light:#D1FAE5; --sp-warning:#D97706; --sp-warning-light:#FEF3C7; --sp-error:#DC2626; --sp-error-light:#FEE2E2; --sp-info:#0D9488;` 以及间距 `--sp-space-xs:4px … --sp-space-xxl:48px`、圆角 `--sp-radius-sm:4px … --sp-radius-xl:12px`、阴影 `--sp-shadow-card/modal/sidebar`、字号 `--sp-font-xs:12px … --sp-font-xxl:24px`。
2. **组件 Props 约定**：
   - `Button`：`{variant:'primary'|'default'|'danger'|'text', size?:'standard'|'compact', icon?, disabled?, loading?, onClick, children}`
   - `Input`：`{label?, error?, value, onChange, type?, placeholder?, disabled?}`
   - `Card`：`{title?, actions?, children, padding?}`
   - `Modal`：`{open, title, onClose, width?, children, footer?}`
   - `ConfirmDialog`：`{open, title, message, danger?, confirmText?, cancelText?, onConfirm, onCancel}`（danger=true 带 error 图标）
   - `StatusBadge`：`{status:'running'|'stopped'|'error'|'deploying'|'deleted', text?}`
3. **API 统一响应信封**：成功 `{code:0, data:<payload>, message:"ok"}`；失败 `{code:<非零>, data:null, message:"<人类可读>"}`；HTTP 状态码与 `code` 一致（4xx/5xx）。中间件路由强制遵循，推动存量路由收敛。
4. **日志路径约定**：容器日志经 `docker compose logs` 读取（实时）；落盘日志挂载 `${DATA_DIR}/logs`。`${DATA_DIR}` 默认 `/opt/service-panel/middleware/<type>-<name>`（本机与远程同约定）。
5. **二次确认交互约定**：所有删除/停止/重启/退出等破坏性操作必须经 `ConfirmDialog`（`danger=true` 时左侧带 error 图标），150ms 淡入+缩放；点击遮罩或按 `Esc` 视为取消。
6. **中间件类型与默认版本**：`nginx`→`1.22`、`redis`→`6.2.6`、`mongo`→`5.0.8`、`minio`→`RELEASE.2022-02-05`；默认端口/鉴权见 §1.2。
7. **远程部署约定**：`server_id` 为空=本机；非空=复用 `get_executor(server_id, db)`（需传入 `db` 会话）。
8. **compose 落盘约定**：路径 `<data_dir>/docker-compose.yml`；容器/compose project 名全局唯一（`<type>-<name>`），避免同主机冲突。

---

## 8. 待明确事项（架构层仍无法定，非 PRD 已决项）

1. **MinIO/Mongo 鉴权默认策略**：脚本家园 MinIO 用 `minioadmin/minioadmin`（默认开启）；Mongo 未设 auth。是否默认开启 Mongo 鉴权（可选 root 用户/密码）？当前设计默认 Mongo 不开启 auth、MinIO 用 minioadmin/minioadmin，待确认。
2. **落盘日志 vs 仅 `docker logs`**：本轮以 `docker compose logs` 为主，是否额外需要把容器日志重定向落盘为文件（如 `${DATA_DIR}/logs/<name>.log`）？建议保持容器日志，落盘可选。
3. **目标机 docker 前置依赖探测**：本机/远程均须安装 `docker` 与 `docker compose` v2。建议在 `deploy` 前先 `docker --version` 探测，失败时返回明确错误（而非超时）。是否纳入本轮？建议纳入 service 层。
4. **版本热升级语义**：编辑版本后如何升级——本轮按「删除旧实例 + 用新版本重新 deploy」；是否需原地 `up -d` 升级？建议先不实现原地升级。
5. **离线预拉取镜像机制**：决策 Q2 允许后续扩展「直接派发脚本家园 install.py 源码编译模式」，本轮仅 docker 路径，预拉取 `pull_image()` 接口预留但不实现。

---

## 9. 后端 BUG 扫描发现的问题点（供工程师/QA 修复参考）

> 以下为基于源码静态评审发现的明显问题，标记为「需核实」的请以运行时实测为准。

1. **【明确】`main.py` L79 返回乱码**：`return {"message": "杩愯岀＄悊涓蹇 API v2.0"}` 为 UTF-8/GBK 编码错乱，应为「运维管理面板 API v2.0」之类。属源文件编码/复制错误，需修正。（T10 修复）
2. **【明确】`database.py` `migrate_db` 异常吞噬**：外层 `try/except Exception` 将任何迁移错误静默吞掉，仅在 `except` 分支做 admin 重置；表结构迁移失败不会被显式暴露，真实库结构与用户初始化逻辑被错误耦合。建议将「迁移」与「admin 兜底初始化」拆为独立 try，迁移失败显式告警/上报。
3. **【明确】API 响应信封不统一**：存量路由部分直接 `return` dict/model，部分使用 `{code,data,message}` 信封。建议中间件模块强制统一信封（见 §7.3），并逐步收敛存量路由。
4. **【明确】`get_executor` 远程分支依赖 `db` 但未强制校验**：`server_id` 非空时内部 `db.query(RemoteServer)`，若调用方漏传 `db` 会抛 `AttributeError`。`middleware_service` 须显式传 `db` 并对 `server_id` 合法性校验（不存在返回 4xx）。
5. **【明确】CORS 全开**：`main.py` `allow_origins=["*"]` + `allow_credentials=False`，内部运维工具可接受，生产环境建议收敛为具体前端源。
6. **【需核实】`RemoteServer.agent_status` 与 executor 判定不一致**：模型默认 `"none"`，executor 仅在 `== "running"` 时走 Agent；若 `servers.py` 写入其他值（如 `"online"`）会静默降级 SSH。需核对 `servers.py` 的写入值与约定保持一致。
7. **【需核实】错误处理缺失**：多个存量路由对 `executor.exec_sync` 返回的 `exit_code != 0` 未检查，直接解析 stdout，失败时易抛异常或无提示。`middleware_service` 须显式检查 `exit_code` 并转 `HTTPException`。
8. **【隐患】`migrate_db` 中 `new_tables` DDL 使用 `AUTOINCREMENT`**：SQLite 下合法，但若后端切换 PostgreSQL 不支持该语法（应 `SERIAL`/`GENERATED`）。属可移植性隐患，建议在注释/约定中标注。

---

## 附录：docker-compose 模板要点（取自脚本家园参数）

**Nginx 1.22**（`nginx:1.22`）：`ports: "${PORT}:80"`；`volumes: ${DATA_DIR}/html:/usr/share/nginx/html, ${DATA_DIR}/conf:/etc/nginx/conf.d, ${DATA_DIR}/logs:/var/log/nginx`。

**Redis 6.2.6**（`redis:6.2.6`）：`command: redis-server --requirepass ${REDIS_PASSWORD} --bind 0.0.0.0`；`ports: "${PORT}:6379"`；`volumes: ${DATA_DIR}/data:/data`。（默认密码 `123456` 对齐脚本家园）

**MongoDB 5.0.8**（`mongo:5.0.8`）：`ports: "${PORT}:27017"`；`volumes: ${DATA_DIR}/db:/data/db`；默认不开启 auth（脚本家园行为），可选 `MONGO_INITDB_ROOT_USERNAME/PASSWORD`。

**MinIO RELEASE.2022-02-05**（`minio/minio:RELEASE.2022-02-05`）：`command: server /data --console-address ":9001"`；`environment: MINIO_ROOT_USER=minioadmin, MINIO_ROOT_PASSWORD=minioadmin`；`ports: "${PORT}:9000", "${CONSOLE_PORT}:9001"`；`volumes: ${DATA_DIR}:/data`。
