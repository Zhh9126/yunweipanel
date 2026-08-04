# PRD：service-panel 运维面板优化与「中间件真实部署」模块（Simple PRD）

> 版本：v1.0（简单 PRD）　|　作者：产品经理 许清楚　|　日期：2025-07-27
> 适用范围：前端全面重构 + 后端优化 + 新增中间件真实部署模块
> 设计规范唯一标准源：`D:\01【working】\000-【自动化运维工具】\UI_DESIGN_SPEC(1).md`

---

## 0. 项目信息

| 项 | 内容 |
|----|------|
| 项目路径 | `E:\service-panel-main\service-panel-main` |
| 后端技术栈 | FastAPI (Python)，SQLAlchemy，已有 `utils/executor.py`（`LocalExecutor` / `RemoteExecutor`(SSH) / `AgentExecutor`，统一接口 `exec_sync` / `read_file` / `write_file` / `kill_process` 等） |
| 前端技术栈 | React 18 + Vite + lucide-react（已使用）；当前 `index.css` 为**暗色玻璃拟态 + 蓝紫渐变**主题（`--accent-blue:#3b82f6`），**违反规范禁止项**，需整体替换 |
| 已有功能 | 服务管理、部署管理、端口管理、移动/网络客户端、打包、系统、AI、脚本、巡检、服务器监控、代理、安全、备份、审计日志等（约 20 个前端页面、14 个后端路由） |
| 参考脚本 | `D:\脚本家园\{nginx,redis,mongo,minio}\...\install.py`（Linux 源码编译 / 二进制拷贝形态，使用 `os.system` 在宿主机真实拉起进程） |

### 原始需求复述
1. **前端全面重构**：以 `UI_DESIGN_SPEC` 为唯一视觉/交互标准，建立统一 Design Tokens 主题（Slate+Teal），落地「左侧深色侧边栏 / Toolbar / Tab 内容区」布局，全页面套用规范定义的组件样式与配色。
2. **后端优化 + 新增「中间件真实部署」模块**：在宿主机真实拉起并管理 **Nginx / Redis / MongoDB / MinIO** 四类中间件，提供 **部署、启停、状态查看、日志查看**；后端该模块应基于 `D:\脚本家园` 中经过实践的脚本思路落地真实部署。
3. 消除当前前端中规范禁止的配色（蓝紫渐变、Ant Design 蓝 `#1677ff/#1890ff`、霓虹色、纯黑 `#000000`、内联硬编码）。

---

## 1. 产品目标（Product Goals）

1. **建立统一设计体系**：以 `UI_DESIGN_SPEC` 为唯一标准源，落地 Design Tokens 主题与「Sidebar + Toolbar + Tab」三栏布局，让全站视觉/交互一致、专业、低疲劳。
2. **彻底清除违规配色与风格**：移除暗色玻璃拟态与蓝紫渐变，全站引用 Design Tokens，杜绝硬编码颜色与规范禁止色。
3. **新增中间件真实部署能力**：运维人员可在面板内对目标主机真实拉起 Nginx/Redis/MongoDB/MinIO，并对其进行启停、状态检测、日志查看，思路对齐 `脚本家园` 已验证脚本。
4. **现有功能在新设计下可用且一致**：将既有 ~20 个页面平滑迁移到新布局与组件体系，功能不退化、路由与菜单对齐。
5. **提升运维效率与可观测性**：通过统一组件、实时状态徽标、日志抽屉、二次确认与审计，降低高危操作风险，提升日常运维效率。

---

## 2. 用户故事（User Stories）

> 角色：运维人员（日常操作）、管理员（部署决策 / 权限 / 审计）。

- **登录与初始化**
  - 作为运维人员，我希望在登录后进入统一风格的运维面板，而不是风格割裂的旧界面，以便快速进入工作。
  - 作为管理员，我希望首次进入时有初始化/品牌引导（欢迎页），以便确认系统就绪。

- **日常运维导航**
  - 作为运维人员，我希望通过左侧深色侧边栏 + 顶部 Tab 在多页面间快速切换且保持上下文，以便并行处理多项任务。
  - 作为运维人员，我希望侧边栏支持搜索过滤、可收起（64px），以便在窄屏或专注模式下获得更大工作区。

- **中间件一键部署与运维**
  - 作为运维人员，我希望在「中间件」页选择类型（Nginx/Redis/MongoDB/MinIO）与目标主机后一键部署，后端按已验证脚本真实安装并启动，以便无需手敲命令。
  - 作为运维人员，我希望在实例卡片上看到运行/停止状态、端口、版本，并能一键启停、查看实时日志，以便在故障时快速定位。
  - 作为管理员，我希望对中间件部署/卸载等高危操作弹出二次确认并写入审计日志，以便事后追责与合规。

- **现有功能在新设计下的使用**
  - 作为运维人员，我希望服务管理、部署、端口、备份、巡检、监控等既有功能在新主题下视觉一致、按钮/输入/表格/弹窗统一，以便降低出错率。
  - 作为管理员，我希望所有页面共享同一套 Design Tokens 与组件，便于后续维护与扩展。

---

## 3. 需求池（Requirements Pool）

优先级说明：**P0 必须有 / P1 应有 / P2 可选打磨**。

### P0（Must Have）

- **P0-1 设计系统基座**：建立 Design Tokens 单一来源（建议 `src/theme/tokens.css` + JS 对象，包含规范全部 Color/Spacing/Radius/Shadow/Font Token），**禁止任何硬编码颜色**；全站 CSS 变量改为引用 Token。
- **P0-2 布局骨架**：实现「Sidebar（展开 240px / 收起 64px，深色 `#1E293B`）+ Toolbar（56px）+ 主内容区（pageBg，padding 24px，Tab 页渲染）」三栏布局，含侧边栏过渡动画（250ms ease-in-out）。
- **P0-3 中间件后端模块**：新增 `backend/routes/middleware.py` + `MiddlewareInstance` 模型 + `MiddlewareService` 部署服务，支持 **Nginx / Redis / MongoDB / MinIO** 的 **部署 / 启动 / 停止 / 重启 / 状态 / 日志 / 卸载**；**复用 `utils/executor.get_executor(server_id)`** 在目标主机（本机或远程服务器）真实执行命令。
- **P0-4 中间件前端页面**：新增 `Middlewares.jsx`（与现有 lazy 路由一致），包含实例列表、一键部署弹窗（选类型 + 目标主机 + 名称/端口）、启停/状态/日志操作入口。
- **P0-5 清除违规配色**：移除 `--accent-blue:#3b82f6`、蓝紫渐变、暗色玻璃拟态背景、纯黑 `#000000`、内联硬编码颜色；全局替换为 Slate+Teal Token。

### P1（Should Have）

- **P1-1 组件化设计系统**：将按钮（主/次/危险/文字）、输入框（focus/hover/error）、卡片、Tab 页签、侧边栏菜单项、二次确认弹窗、表格、徽标、状态标签封装为统一组件，尺寸/颜色/状态严格对齐规范第 5 章。
- **P1-2 中间件完整运维交互**：实例状态实时/定时刷新、状态徽标（running/stopped/deploying/error）、日志抽屉（`familyCode` 等宽字体、按行读取）、启停/卸载二次确认、部署失败原因展示。
- **P1-3 现有页面迁移**：将既有 ~20 个页面迁移到新布局与组件体系，路由与侧边栏菜单对齐（含 Pending 页面：AIOps、SecurityTab、NetworkClients、MobileClients、AuditLogs 等）。
- **P1-4 后端常见 BUG 修复**：梳理并修复已知/潜在问题（见 Open Questions 中的缺陷清单方向：executor 边界、deployments 部署状态、CORS 全开、静态资源缓存、调度器等），保证新模块与旧功能稳定。
- **P1-5 审计与权限接入**：中间件部署/启停/卸载写入 `AuditLog`；高危操作必须二次确认。

### P2（Nice to Have）

- **P2-1 细节打磨**：空状态欢迎页、hover 反馈、按钮/弹窗动画（150ms 淡入+缩放）、骨架屏加载。
- **P2-2 导航增强**：侧边栏搜索过滤、收起态 Tooltip、多 Tab 管理（中键关闭、关闭后相邻激活）。
- **P2-3 部署进度可视化**：实时回显 install 脚本输出、失败重试、部署耗时与历史记录。
- **P2-4 键盘快捷键**：`Ctrl+B` 收起/展开侧边栏等。

---

## 4. UI 设计稿（文字描述）

### 4.1 整体布局（对齐规范第 4 章）
- **主区域**：左侧 `Sidebar` + 顶部 `Toolbar` + 右侧 `主内容区`。
- **背景/底色**：主内容区 `pageBg (#F8FAFC)`；卡片 `cardBg (#FFFFFF)`。
- **配色**：全站主色 `primary (#0D9488)`，侧边栏 `sidebarBg (#1E293B)`，文字 `textPrimary (#0F172A)` 梯度；**无任何蓝紫渐变/纯黑**。

### 4.2 侧边栏（Sidebar）菜单项清单
深色 `#1E293B`，宽 240/64px，菜单项高 48px、图标 20px（lucide 线性风格）。顺序：

1. 菜单搜索输入栏（过滤菜单，非导航）
2. 服务看板 `Dashboard` — `LayoutDashboard`
3. 服务管理 `Services`（含部署/打包）— `ServerCog`
4. 中间件 `Middlewares`（**新增**）— `Database` / `Boxes`
5. 端口管理 `Ports` — `Network`
6. 远程服务器 `Servers` — `Server`
7. 系统监控 `Monitor` — `BarChart3`
8. 网络与客户端 `NetworkClients`（移动端/网络/安全）— `Wifi`
9. 备份管理 `Backup` — `Database`
10. 巡检 `Patrol` — `ClipboardCheck`
11. AI 运维 `AIManage`/`AIOps` — `Bot`
12. 系统管理 `SystemManage`/`Settings` — `Settings`
13. 审计日志 `AuditLogs` — `ScrollText`
14. 退出系统（**固定在侧边栏底部**）— `LogOut`

> 菜单结构为初步映射，最终清单以「待确认问题 Q8」拍板为准。

### 4.3 Toolbar 构成（对齐规范 4.2.2）
- 高度 56px，底色 `cardBg`，底部 `1px solid borderBase`。
- **左·品牌区**：宽度随侧边栏联动（240/64px），含 logo（32×32）+ 系统名（如「运维管理面板」）。
- **中·Tab 栏**：占据剩余宽度，点击菜单后在 Tab 区打开/激活页签（高 36px，激活底色 `pageBg`，右侧 `×` 关闭，支持中键关闭）。
- **右·3 个图标按钮**（32×32，间距 8px，hover 底色 `pageBg`）：锁屏/暂停、快速设置、退出系统。

### 4.4 关键页面区块排布

**A. Dashboard（服务看板）**
- 顶部统计卡片行（`card` 阴影）：服务总数 / 运行中 / 异常 / 今日部署次数（等宽数字 `sizeXxl`）。
- 中部：服务状态列表（表格组件）+ 最近部署/巡检时间线。
- 底部：快捷入口（一键进入中间件 / 部署 / 监控）。

**B. 中间件部署页（Middlewares，新增）**
- 顶部操作条：主按钮「+ 部署中间件」、目标主机选择器（复用 `ServerSelector`）、类型筛选。
- 实例卡片网格（`card`，`radius.lg`，`shadow.card`）：
  - 卡片头：图标 + 名称 + 类型徽标 + 状态徽标（running/stopped/deploying/error，对应 success/warning/...）。
  - 卡片体：版本、安装路径、端口、目标主机、PID、配置路径、日志路径。
  - 卡片操作：启动 / 停止 / 重启 / 查看日志（抽屉）/ 卸载（危险按钮 + 二次确认）。
- 部署弹窗（`Confirm Modal` 风格，宽 400~520px）：选择类型（Nginx/Redis/MongoDB/MinIO）、目标主机、实例名称、端口（带默认值）、高级参数（可选）；主按钮「开始部署」。
- 日志抽屉：右侧滑出，等宽字体 `familyCode`，按行展示 `status`/错误日志，支持滚动与刷新。

---

## 5. 中间件模块后端设计要点（参考实现，供架构师评估）

### 5.1 数据模型（新增 `MiddlewareInstance`）
字段建议：`id, name, type(nginx|redis|mongo|minio), server_id, version, install_path, status(deploying|running|stopped|error), port, config_path, log_path, pid, extra(JSON), created_at, updated_at`。遵循现有模型风格（含 `server_id` 指向 `RemoteServer`，复用 `EncryptedColumn` 存储敏感参数）。

### 5.2 路由（新增 `/api/middleware/*`）
- `GET  /api/middleware/types` — 支持类型元信息（版本、默认端口、默认安装路径）。
- `GET  /api/middleware/instances?server_id=` — 实例列表（含实时状态）。
- `POST /api/middleware/deploy` — 部署（`{server_id, type, name, port, params}`）。
- `POST /api/middleware/{id}/start|stop|restart` — 启停/重启。
- `GET  /api/middleware/{id}/status` — 状态检测（复用脚本 `detect()` 思路：`ps -ef|grep <process>`）。
- `GET  /api/middleware/{id}/logs?lines=` — 读取 `log_path`（如 mongo `/data/mongodb/logs/mongodb.log`、minio `/var/log/minio/minio.log`、nginx `/usr/local/nginx/logs/error.log`）。
- `DELETE /api/middleware/{id}` — 卸载（高危，二次确认 + 审计）。

### 5.3 部署实现思路（对齐 `脚本家园` 脚本）
后端 `MiddlewareService` 通过 `get_executor(server_id)` 在目标主机执行等价命令（**不照搬 `os.system` 脚本，而是将安装步骤结构化、参数化、可观测**）：

| 中间件 | 安装路径 | 启动命令 | 停止 | 默认端口 | 状态检测 |
|--------|----------|----------|------|----------|----------|
| Nginx | `/usr/local/nginx` | `/usr/local/nginx/sbin/nginx` | `-s stop` / `kill` | 80 | `ps -ef\|grep nginx` |
| Redis | `/usr/local/redis` | `redis-server /usr/local/redis/redis.conf` | `redis-cli shutdown` | 6379（bind 0.0.0.0, requirepass 123456） | `ps -ef\|grep redis` |
| MongoDB | `/usr/local/mongo` | `mongod --config /data/mongodb/conf/mongodb.conf` | `--shutdown` | 27017（bind 0.0.0.0） | `ps -ef\|grep mongod` |
| MinIO | `/usr/bin/minio` | `nohup minio server /mnt/data --console-address ":9001"` | `kill` | 9000/9001（minioadmin/minioadmin） | `ps -ef\|grep minio` |

> ⚠️ 源码编译依赖宿主机存在对应 **tarball / rpm 包 / 二进制**（如 `nginx-1.22.0.tar.gz`、`redis-6.2.6.tar.gz`、mongo tgz、minio binary）及编译环境（gcc 等）。资产来源与离线支持见 Q1/Q5。

---

## 6. 待确认问题（Open Questions）

1. **中间件部署形态（关键）**：是（a）后端**结构化复刻** `脚本家园` 源码编译逻辑，还是（b）直接把 `install.py` 及配套 tarball/rpm 资源上传到目标主机后 `python install.py` 执行，还是（c）改为 Docker / docker-compose 部署？三者对资产分发、离线支持、可维护性影响很大。
2. **安装资产来源**：源码编译所需的 tarball/rpm/二进制从何而来？面板内置分发、用户自行上传、还是目标主机需联网下载？离线/内网环境如何处理？
3. **部署目标范围**：中间件仅部署在「本机」（`LocalExecutor`），还是支持指定「远程服务器」（`RemoteServer` + SSH/Agent）？建议支持远程（复用 `get_executor`），需确认。
4. **前端是否展示/可编辑部署脚本内容**：仅展示状态与日志，还是允许用户查看并自定义 install 命令/参数？
5. **日志采集**：Redis 默认无独立日志文件（daemonize 后台、日志到 stdout），nginx/mongo/minio 各有路径；是否统一约定日志落盘路径，或允许自定义？
6. **权限模型**：现有 `User` 仅有单用户 `is_active`，是否引入角色/权限（如运维/管理员）以约束中间件部署等高危操作？二次确认 + 审计已可兜底，但权限分级待定。
7. **品牌与 Logo 适配**：规范源自「oracle-dev-client」桌面端（`database.png` + “Oracle Dev Client” 命名），service-panel 为 Web 运维面板，需确认系统名（建议「运维管理面板 / Service Panel」）与 logo 来源/替换方案。
8. **最终左侧菜单结构**：第 4.2 节为初步映射（13 项 + 搜索 + 退出），是否分组（如「运维」「数据」「系统」分区）或精简？需与现有页面一一确认。
9. **是否保留暗色模式**：规范要求浅色 Slate+Teal 内容区 + 深色侧边栏；是否提供暗/亮切换，还是固定为规范单一主题？
10. **Design Tokens 实现方式**：采用 CSS 变量（`tokens.css`）+ JS 对象，还是引入 Tailwind / MUI？当前为原生 CSS 变量，建议沿用 CSS 变量 + 轻量组件封装，需确认。
11. **后端已知缺陷清单**：需明确「后端常见 BUG 修复（P1-4）」的具体范围（如 executor 异常边界、deployments 状态机、CORS 全开、静态资源缓存策略、调度器并发等），请架构师/团队在本 PRD 评审时列出。
12. **兼容性与移植成本**：当前部分页面（如 `Settings.orig.jsx` 旧版）与 `App.jsx` 直接硬编码菜单/颜色，重构是否允许一次性重写 `App.jsx` 与公共布局，还是需保留灰度切换？

---

## 7. 验收口径（简要）

- P0 完成判定：全站无规范禁止色（自动化扫描 CSS/JSX 无 `#1677ff/#1890ff/#3b82f6`、无 `linear-gradient(...blue)`、无 `#000000` 硬编码）；Design Tokens 文件存在且被全站引用；中间件四类均可一键部署并在目标主机真实拉起、可启停/看状态/看日志。
- P1 完成判定：既有页面 100% 迁移至新布局与组件；中间件运维交互完整；审计覆盖高危操作。
- P2 完成判定：欢迎页、动画、快捷键、搜索过滤等体验项上线且无明显卡顿。
