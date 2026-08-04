# 增量 PRD：service-panel 本轮变更（Continued 2026-07-28）

| 项 | 内容 |
|----|------|
| 文档类型 | 增量简单 PRD（仅描述本轮变更，不重复完整架构） |
| 作者 | 许清楚（产品经理） |
| 日期 | 2026-07-28 |
| 项目 | 智能运维管理系统（service-panel，FastAPI + React18/Vite） |
| 技术栈 | 前端 React18/Vite；设计规范沿用 `--sp-*` 令牌（本轮要求：浅色 Slate+Teal 设计系统） |
| 关联文档 | `docs/prd-service-panel-bugfix-2026-07-28.md`、`docs/architecture-service-panel.md` |
| 反馈来源 | 用户新提交 **7 张截图**，收敛为 **6 大类变更**（其中「AI 运维」含 ①UI 丑陋 ②策略可配置/可开关/可本地 两点） |

> 本 PRD 代码现状已对照主线核对（见第 6 节），关键接口/文件均来自实际仓库。

---

## 1. 变更目标

修复本轮反馈中的阻断性缺陷（接管空白页、中间件日志/启停乱码、AI 巡检空态与后端隐患），补齐「接管时按已纳管主机扫描已有服务」「备份前选择文件/目录清单」两项能力，并以「可配置/可开关/可本地」的策略与 `--sp-*` 浅色设计系统重构 AI 运维、服务管理页面。

---

## 2. 用户故事（按 6 大类）

| # | 类别 | 角色 | 诉求 | 价值 |
|---|------|------|------|------|
| US-1 | 服务看板·接管 | 运维工程师 | 点「接管现有服务」能正常打开流程，而非跳空白页 | 接管入口可用 |
| US-2 | 服务看板·接管 | 运维工程师 | 在已纳管主机（ceshi / 192.168.220.150）上能扫描并展示已有服务/进程/systemd unit | 存量服务纳管自助化 |
| US-3 | 服务看板·接管 | 运维工程师 | 接管后可查看系统日志、配置 systemd 开机自启 | 接管即生产可用 |
| US-4 | 中间件·日志/启停 | 运维工程师 | 查看 test-nginx（目标 localhost）日志不再菱形乱码，中文正常 | 日志可读、排障高效 |
| US-5 | 中间件·日志/启停 | 运维工程师 | Windows/非 systemd 环境执行 systemctl 时友好提示「目标主机无 systemd，无法使用 journalctl/systemctl」，而非 exit=1 或乱码 | 跨环境不崩、提示清晰 |
| US-6 | 平台配置备份 | 运维工程师 | 备份前先勾选/填写要备份的文件和目录清单，再选目标（本地路径 或 SMB/NFS/UNC） | 备份范围可控、不误备 |
| US-7 | AI 巡检中心 | 运维工程师 | 点「运行服务巡检」不再空白/无响应；无服务时给明确引导而非假「暂无服务」 | 巡检可触达 |
| US-8 | AI 巡检中心 | 运维工程师 | 服务器巡检在异常主机上不再后端 500 | 巡检稳定 |
| US-9 | AI 运维 | 管理员 | 运维命令/AI 策略「可配置、可开关、可本地」，而非全部硬连后端 API | 灵活、可降级、合规 |
| US-10 | AI 运维 | 全体用户 | AI 运维页重构后清晰美观、对话与工具调用可读 | 专业可信 |
| US-11 | 服务管理 | 运维工程师 | 「部署与源码管理」页面按 --sp-* 浅色重构（步骤条/表单/按钮/卡片） | 降低认知负荷 |
| US-12 | 服务管理 | 运维工程师 | 重构后部署流程状态/进度清晰，可回看已部署服务 | 过程可观测 |

---

## 3. 需求池（P0 / P1 / P2）

> 优先级：**P0** 严重 Bug/空白/报错（阻断使用）｜**P1** 重要改进（本迭代应完成）｜**P2** UI 优化

### P0 — 必须修的严重 Bug

| 编号 | 需求 | 说明 | 现状核对（代码） |
|------|------|------|----------|
| P0-1 | 「接管现有服务」空白页修复 | 定位接管入口导航/弹窗挂载问题（疑似点击后 `navigate` 到一个未注册的路由或弹窗未挂载），修复为正常打开接管流程；后端 `/api/services/import/*` 配合验证无 500 | 前端 `Dashboard.jsx:104/143/1059` 接管入口；弹窗逻辑 `:1117-1691`；需确认是否 `<Link>`/`navigate` 到不存在路由 |
| P0-2 | 中间件日志/启停菱形乱码修复 | 后端 `executor` 输出统一按 UTF-8 解码（`errors='replace'`/`backslashreplace`），xterm/命令回显声明 UTF-8、字体回退，消除 ◇ 乱码 | `journalctl`/`systemctl` 回显经 executor；`middleware.py` 调用 `process_manager.get_logs/start/stop`；编码兜底待核 |
| P0-3 | 非 systemd / Windows 环境 systemctl 友好降级 | 执行前检测 systemd 可用性（如 `[ -d /run/systemd/system ]` 或 `is_windows()`），缺失时返回可读提示「目标主机无 systemd，无法使用 journalctl/systemctl」，不直接抛 exit=1 或乱码；统一命令层对失败给出可读错误 | `process_manager.py:11 is_windows()`、`get_logs:189`(systemd 分支仍会调 journalctl)、`unit_exists:247`(已对 Windows/remote 返回 False，但 start/stop/get_logs 未完全对齐)；`middleware.py` 在 localhost(Windows) 上仍走 systemd 分支 |
| P0-4 | AI 巡检「运行服务巡检」空态/后端异常修复 | ① 区分「无服务」与「拉取失败」：dashboard 拉取异常时显示错误而非假「暂无服务」；② 后端 `_patrol_server_agent` 在 `patrol_status != "healthy"` 时引用了**未定义的 `service` 变量**（`patrol.py:258` 调 `_ai_should_archive(patrol, service, db)`），异常主机会 500，需修复 | 前端 `Patrol.jsx:57` 空态；`fetchDashboard` 的 `catch(e){}` 吞错；后端 `patrol.py:256-272`（NameError 隐患） |

### P1 — 重要改进

| 编号 | 需求 | 说明 | 关联 |
|------|------|------|------|
| P1-1 | 接管流程支持按已纳管主机扫描已有服务 | 新增/扩展后端接口：按 `server_id` 扫描目标主机的「目录项目 / 运行进程 / systemd unit」三类已有服务并结构化返回；前端接管弹窗新增「选择主机 → 扫描 → 勾选」步骤（默认带入 ceshi/192.168.220.150） | US-2；承 P0-1 |
| P1-2 | 接管后查看系统日志 + 配置 systemd 自启 | 接管 systemd 服务后支持查看 unit 日志（journalctl 走 P0-2/P0-3 编码与降级），并支持 `systemctl enable --now` 设置开机自启 | US-3；已有 `import_systemd` 路由 `services.py:409` |
| P1-3 | 备份新增「选择要备份的文件/目录」步骤 | 新增 `backup_entries`（清单：类型 file/dir + 路径）配置；前端改为两步向导：① 选备份内容（可勾选预设项：数据库/配置/上传目录 + 自定义路径）② 选目标（本地路径 / SMB/NFS/UNC）；后端 `backup_manager.run_backup_now` 消费清单 | US-6 |
| P1-4 | AI 运维策略「可配置/可开关/可本地」骨架 | 新增全局开关与配置项（见 Open Question A/B/C）：至少本轮落地「总开关（C）」+「远端 endpoint 可配置（B）」骨架；`ai.py` 在调用前先读开关，关闭时前端隐藏 AI 入口/后端拒绝调用 | US-9 |

### P2 — UI 优化（重构，按 --sp-* 浅色）

| 编号 | 需求 | 说明 |
|------|------|------|
| P2-1 | AI 运维页面重构 | `AIManage.jsx` 套用 --sp-* 浅色：重做会话/服务列表、对话流、工具调用（execute_command）折叠卡片、知识库展示；去除硬核黑底/旧风 |
| P2-2 | 服务管理·部署与源码管理重构 | `DeployManage.jsx` 套用 --sp-* 浅色：顶部步骤条（源码拉取→构建→部署→校验）、卡片式表单、统一按钮/状态徽标 |
| P2-3 | 接管弹窗 / 备份向导统一浅色步骤条 | 接管弹窗、备份向导顺带统一 --sp-* 浅色与步骤条组件，保持设计一致性 |

---

## 4. UI/UX 设计稿要点

### 4.1 接管现有服务流程（修复空白页 + 扫描）
- **入口**：服务看板「接管已有服务」按钮 → 打开接管向导弹窗（不再跳转空白路由）。
- **Step 1 选择主机**：ServerSelector 选择已纳管主机，默认 `ceshi / 192.168.220.150`；展示连通状态。
- **Step 2 扫描已有服务**：后端按主机返回三类卡片视图（Tab 切换）：
  - 目录项目（基于 deploy_root/workspace 扫描可识别项目）
  - 运行进程（按端口/进程名）
  - systemd unit（`list-systemd-units` 风格，标注状态）
  - 每项可勾选；非 systemd 主机提示「该主机无 systemd，仅可目录/进程接管」。
- **Step 3 确认接管参数**：路径、启动命令（自动探测回填）、是否立即启动、是否设置开机自启（systemd 主机可用）。
- **Step 4 结果**：toast 成功/失败（复用 `submitting` 状态）；错误态给出可读原因。
- **规范**：全程引用 `--sp-*` 令牌，步骤条组件复用 P2-3。

### 4.2 平台配置备份选择流程（两步向导）
- **Step 1 选择备份内容**：
  - 预设可勾选项：数据库（service_panel.db）、配置文件（config.yaml / 加密设置）、上传目录、密钥/证书。
  - 自定义：添加「文件」或「目录」路径（可调用现有 `/api/system/fs/browse` 浏览选择）。
  - 保存为 `backup_entries` 清单。
- **Step 2 选择备份目标**：复用现有「本地备份 / 网络备份」配置（本地路径 或 SMB/WebDAV/UNC），显示已启用目标。
- **执行**：「立即备份」调用 `/api/backup/run`，后端按 `backup_entries` 仅打包勾选项。

### 4.3 AI 运维布局（浅色 --sp-*）
- **三栏布局**：左=会话/服务列表（历史排障会话、知识库入口）；中=对话流（用户输入 + AI 回复，工具调用 `execute_command` 以可折叠卡片展示命令与输出）；右=上下文（当前服务信息、环境基座 source/docker、GitHub 代理池）。
- **顶部策略栏**：AI 功能总开关 + 模式切换（远端 API / 本地模型）+ endpoint 配置入口（P1-4）。
- **空态/错误态**：未配置 API Key、AI 关闭时给出明确引导，而非报错。

### 4.4 服务管理·部署与源码管理布局（浅色 --sp-*）
- **顶部步骤条**：① 源码拉取 ② 构建 ③ 部署 ④ 校验，当前步高亮、已完成步打勾。
- **卡片式表单**：源码地址/分支/凭证、构建命令、部署目标主机（ServerSelector）、启动命令、端口等分区卡片。
- **统一组件**：按钮（`btn-primary`/`btn-outline`）、状态徽标（`badge-success/warning/error`）、进度条复用 `--sp-*` 令牌。

---

## 5. 待确认问题（Open Questions）

### 5.1 AI 运维「弄个开个的」（可配置/可开关/可本地）3 种语义 A / B / C（重点）

用户原话：当前所有运维命令都必须接通后端 API，认为不灵活，希望支持「可配置/可开关/可本地」策略。语义待确认，列出 3 种可能并给出建议：

| 选项 | 方案语义 | 适用 | 优势 | 风险 / 成本 |
|------|----------|------|------|-------------|
| **A** | **本地模型 / offline 模式**：AI 推理与运维命令走本地（本机部署的模型或本地直连执行），不依赖远端 LLM API | 内网隔离、数据不出域、断网环境 | 数据合规、零外部依赖、可控 | 需本地算力/模型部署；命令执行通道仍需后端 agent，成本最高 |
| **B** | **远程 API endpoint 可配置**：`llm_base_url` / `model` / 运维命令后端地址可在设置页填写切换 | 多环境（测试/生产不同网关）、换供应商 | 灵活、实现简单（现有 `llm_base_url` 已支持） | 仅解决「可配置」，不解决离线/合规 |
| **C** | **总开关启用/禁用 AI 功能**：全局 `ai_enabled` 一键关闭 AI 运维/巡检，关闭后页面隐藏入口、后端拒绝调用 | 临时停用、降本、合规兜底 | 零风险、最快落地、满足「可开关」 | 仅为开关，不涉执行通道 |

> 补充歧义：「可本地」可能指 **(a) 本地模型推理（=A）**，也可能指 **(b) 本地直接执行运维命令而非走后端 API**（=执行通道问题）。两者含义不同，需用户澄清。

**建议（PM 推荐）**：分阶段落地，**本轮先实现 C（总开关）+ B（endpoint 可配置）骨架**——二者改动小、风险低、直接满足「可开关 + 可配置」诉求；**A（本地模型/offline）与 (b) 本地执行通道**作为后续迭代，待用户签字确认语义后再拆任务。即优先级：C（必做，零风险）> B（建议做）> A / (b)（待确认后做）。

### 5.2 其他待确认
1. **Q2（P1-1）**：「扫描已有服务」需覆盖哪几类？建议三类全做（目录 / 进程 / systemd unit），非 systemd 主机隐藏 unit 视图。
2. **Q3（P1-3）**：备份清单默认项是否全选？建议默认勾选「数据库 + 配置文件」，用户可增删；全量/自定义二选一待确认。
3. **Q4（P0-4）**：「运行服务巡检」在确无服务时，是否引导跳转「服务器巡检」或提示先部署/接管？建议双引导（部署/接管 + 直接服务器巡检）。
4. **Q5（P0-1）**：接管空白页根因需抓一次前端路由表与点击处 `navigate` 目标确认（是否指向未注册路由）。

---

## 6. 受影响文件 / 接口速览（供架构师/工程师参考）

### 前端
| 文件 | 关联需求 | 说明 |
|------|----------|------|
| `web-ui/src/pages/Dashboard.jsx`（:104/:143/:1059 接管入口；:1117-1691 接管弹窗） | P0-1、P1-1、P1-2、P2-3 | 空白页导航定位；新增「选主机→扫描→勾选」步骤；systemd 自启选项 |
| `web-ui/src/pages/BackupManage.jsx`（:28/40/54 接口；本地/网络区块 :120-175） | P1-3、P2-3 | 新增「备份内容清单」步骤（两步向导） |
| `web-ui/src/pages/Patrol.jsx`（:13-137 ServicePatrolTab；:57 空态；:139-336 ServerPatrolTab） | P0-4 | 区分无服务/拉取失败；引导到服务器巡检 |
| `web-ui/src/pages/AIManage.jsx` | P2-1、P1-4 | 浅色重构；顶部策略开关栏 |
| `web-ui/src/pages/DeployManage.jsx` | P2-2 | 浅色重构；步骤条/卡片表单 |
| `web-ui/src/components/ServerSelector.jsx` | P1-1、P1-3 | 接管/备份选主机复用 |

### 后端
| 文件 / 路由 | 关联需求 | 说明 |
|-------------|----------|------|
| `backend/routes/services.py`（接管/import：`/import/path:310`、`/import/systemd:409`、`/import/docker:758`） | P0-1、P1-1、P1-2 | 新增「按 server_id 扫描主机已有服务」接口；接管后日志查看与 enable --now |
| `backend/routes/middleware.py` | P0-2、P0-3 | test-nginx（localhost）日志/启停走统一编码与 systemd 检测；Windows 下改 subprocess 分支 |
| `backend/routes/backup.py`（`BackupSettingsReq:17`；`/settings` `/run` `/restore`） | P1-3 | 新增 `backup_entries` 字段；`run_backup_now` 消费清单 |
| `backend/utils/backup_manager.py`（`get_backup_settings` / `run_backup_now`） | P1-3 | 按 `backup_entries` 仅打包勾选项 |
| `backend/utils/executor.py` | P0-2 | UTF-8 解码 `errors='replace'`，消除 ◇ 乱码 |
| `backend/utils/process_manager.py`（`:11 is_windows()`、`:189 get_logs`、`:247 unit_exists`、`:311 list_systemd_units`、start/stop） | P0-3 | start/stop/get_logs 对齐 systemd 检测；缺失时返回可读提示 |
| `backend/routes/patrol.py`（`/dashboard:932`、`_patrol_server_agent:43`、`:256-272` 未定义 `service` 隐患） | P0-4 | 修复 NameError/500；空态数据源 |
| `backend/routes/ai.py`（`_get_openai_client:24` 读 `llm_base_url/api_key/model`；`/system/sessions:99` 等） | P1-4 | 调用前读 `ai_enabled` 总开关；endpoint 可配置骨架 |
| `backend/models.py` / `SystemSetting` 表 | P1-3、P1-4 | 新增 `ai_enabled`、`ai_mode` 等设置键（命名空间隔离） |

---

## 7. 验收标准（摘要）
- [ ] 点「接管现有服务」正常打开向导，不再空白页（P0-1）
- [ ] 接管向导可在 ceshi/192.168.220.150 扫描并展示已有服务/进程/unit，可勾选接管（P1-1）
- [ ] 接管后支持查看系统日志与配置 systemd 开机自启（P1-2）
- [ ] test-nginx 日志/启停无菱形乱码（P0-2）
- [ ] Windows/非 systemd 环境执行 systemctl 友好提示，不抛 exit=1/乱码（P0-3）
- [ ] 备份新增「文件/目录清单」选择步骤，执行仅备勾选项（P1-3）
- [ ] 点「运行服务巡检」不再空白/假「暂无服务」；服务器巡检异常主机不再 500（P0-4）
- [ ] AI 运维策略总开关 + endpoint 可配置骨架落地（P1-4）
- [ ] AI 运维页、服务管理·部署与源码管理页按 --sp-* 浅色重构（P2-1、P2-2）
- [ ] AI 运维「可配置/可开关/可本地」语义 A/B/C 由用户签字确认（5.1）
