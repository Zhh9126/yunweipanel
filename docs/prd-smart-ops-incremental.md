# 增量 PRD：智能运维管理系统（service-panel）本次变更

| 项 | 内容 |
|----|------|
| 文档类型 | 增量 PRD（仅描述本次变更，不重复完整架构） |
| 作者 | 许清楚（产品经理） |
| 日期 | 2025-07-28 |
| 项目 | service-panel（现更名为「智能运维管理系统」） |
| 技术栈 | FastAPI + React18/Vite；UI 规范见 `UI_DESIGN_SPEC(1).md`（Slate+Teal 深色侧边栏 / Toolbar / Tab） |
| 完整架构参考 | `docs/prd-service-panel-optimization.md`、`docs/architecture-service-panel.md`、`docs/architecture-middleware-native.md` |

> 本 PRD 由 8 条来自实测截图的产品反馈转化而来，并补充了「服务端纳管多机多服务」的全局约束。

---

## 1. 变更目标

将 service-panel 从「单机运维工具」明确升级为**服务端运维管理系统**：所有涉及「目标机器」的功能（中间件、端口、备份、服务部署/接管）必须支持选择「本机」或「已登记远程服务器」；补齐安装包版本自动识别；移除不再需要的「移动及客户端」模块；统一 Slate+Teal 设计系统；完成面向用户的产品更名。

---

## 2. 用户故事

| # | 角色 | 诉求 | 价值 |
|---|------|------|------|
| US-1 | 运维工程师 | 部署中间件时可选择已登记的远程服务器，而非只能装在本机 | 一台平台纳管多机，集中部署 |
| US-2 | 运维工程师 | 上传 `nginx-1.22.0.tar.gz` 后系统自动识别版本，不必手填、不必受固定版本列表限制 | 任意版本即传即用，降低出错 |
| US-3 | 运维工程师 | 端口管理可切换目标服务器，扫描/释放都针对所选机器 | 远程排障不用来回登机器 |
| US-4 | 管理员 | 平台左侧不再出现用不上的「网络与客户端 / 移动及客户端」入口 | 菜单精简、聚焦核心 |
| US-5 | 运维工程师 | 备份可指定目标为某台远程服务器（本地路径 / SMB 配置随目标而定） | 跨机容灾，备份不再只落本机 |
| US-6 | 全体用户 | 系统管理 / 安全 / 审计 / 看板 / 源码打包等页面统一为新设计规范 | 视觉一致、专业可信 |
| US-7 | 全体用户 | 登录页、浏览器标签、Logo、后端文案统一显示「智能运维管理系统」 | 产品品牌清晰、定位准确 |
| US-8 | 平台所有者 | 中间件 / 端口 / 备份 / 服务部署 都支持选已登记服务器 | 真正的多机多服务纳管 |

---

## 3. 需求清单（按优先级）

> 优先级：**P0** 必须（核心能力/阻断项）｜**P1** 应该（本迭代完成）｜**P2** 可延后（打磨/文档同步）

### P0 — 必须

| 编号 | 需求 | 说明 | 现状核对 |
|------|------|------|----------|
| R1 | 中间件部署支持远程服务器 | 部署弹窗「目标主机」可选「本机」或已登记远程服务器；后端经 `executor` 把安装包/资源派发到目标机执行 | **代码已具备**：`Middlewares.jsx` 已用 `ServerSelector`；`middleware.py` 的 `deploy`/`preflight` 已 `_resolve_executor(server_id, db)`。本次以**回归验证**为主，确认线上构建与截图差异 |
| R2 | 中间件版本按安装包自动识别 | 选类型后版本可手填/选择；上传安装包后按文件名（如 `nginx-1.22.0.tar.gz`、`redis-6.2.6.tar.gz`）自动解析版本号；8 类任意版本均支持，不写死版本列表 | **未实现**：当前 `handleTypeChange` 强制填 `defaultVersion`，`ResourceUploader` 要求先填版本才能上传。需新增文件名校验解析与回填 |
| R3 | 端口管理支持远程目标机 | 端口页「管理目标」可选本机或已登记服务器，扫描/列表/强制释放均针对所选服务器 | **代码已具备**：`Ports.jsx` 已用 `ServerSelector`；`ports.py` 已 `get_executor(server_id, db)`。本次以**回归验证**为主 |

### P1 — 应该

| 编号 | 需求 | 说明 | 现状核对 |
|------|------|------|----------|
| R4 | 移除「移动及客户端」模块 | 从左侧菜单、路由、导航完全移除「网络与客户端 / 移动及客户端」入口及页面 | **未实现**：`menu.jsx` 仍有 `network` 项；`App.jsx` 仍有 `/network`、`/mobile` 路由；`main.py` 仍 `include_router(mobile_clients.router)` |
| R5 | 备份管理支持远程目标 | 备份目标可选「本机」或已登记远程服务器；本地路径、SMB/网络备份配置均可指定目标服务器 | **未实现**：`BackupManage.jsx` 仅本地/网络两类开关，无 `ServerSelector`；`backup.py` 无 `server_id` 维度 |
| R6 | 未优化页面按 UI 规范重做 | `SystemManage`、`SecurityTab`、`AuditLogs`、`Dashboard`、`Packaging`（源码打包）、`BackupManage` 统一使用规范颜色变量（`--sp-bg-primary`、`--sp-bg-secondary`、`--sp-text-primary`、`--sp-teal-*`）、卡片/Tab/Toolbar 样式，去除灰黑旧风与硬编码 `rgba()` | **部分未达标**：上述页面仍有 `rgba(15,23,42,…)` 旧样式（如 `BackupManage.jsx`）；中间件/端口/部署已应用新规范 |
| R7 | 产品更名「智能运维管理系统」 | 登录大标题、浏览器标签、Logo 旁文字、后端 `/api` 默认文案、`config.yaml` 的 `app.name`，以及所有面向用户的「Service Panel」文案统一替换 | **未实现**：Login `运行管理中心`、Toolbar/AppLayout `Service Panel`、`index.html` `<title>Service Panel</title>`、`config.yaml app.name: "Service Panel"`、`main.py`、`middleware_templates.py` 等仍待替换 |
| R8 | 服务端纳管多机多服务（全局约束） | 所有涉及「目标机器」的模块必须支持选择已登记服务器；作为贯穿性约束写入验收标准 | **中间件/端口/部署已满足**；仅**备份（R5）**待补 |

### P2 — 可延后

| 编号 | 需求 | 说明 |
|------|------|------|
| R9 | 文档/脚本文案同步 | `README.md`、`deploy.sh`、`upgrade.sh`、`package-lock.json` 中的 `Service Panel` 文案同步更名（非运行期，可随迭代顺带） |
| R10 | 副标题/英文文案 | 登录副标题 `Operations Management Center` 是否一并汉化或保留，待定 |

---

## 4. 受影响的页面 / 模块 / 后端路由清单

### 4.1 前端

| 文件 | 模块 | 变更类型 | 关联需求 | 现状 |
|------|------|----------|----------|------|
| `src/pages/Middlewares.jsx` | 中间件部署弹窗 | 改造：版本自动回填、版本可手填 | R2 | 已含 ServerSelector（R1 已具备） |
| `src/components/middleware/ResourceUploader.jsx` | 安装包上传 | 改造：选文件即解析文件名→版本，回传父组件 | R2 | 当前要求先填版本 |
| `src/constants/middlewareTypes.js` | 类型元数据 | 改造：去掉 `defaultVersion` 强制回填；保留为占位提示 | R2 | 当前 `handleTypeChange` 用 `defaultVersion` |
| `src/pages/Ports.jsx` | 端口管理 | 验证：管理目标 ServerSelector 已存在 | R3 | 已具备，验证即可 |
| `src/pages/BackupManage.jsx` | 备份管理 | 新增：备份目标 ServerSelector；按目标拆分本地/网络配置；UI 重做 | R5, R6 | 未支持远程；旧样式 |
| `src/config/menu.jsx` | 全局菜单 | 移除 `network` 项；清理 `PATH_LABEL['/network']`、`['/mobile']` | R4 | 仍含 network |
| `src/App.jsx` | 路由 | 移除 `/network`、`/mobile` 路由与 `NetworkClients` 懒加载；删除 `MobileClients`/`NetworkClients` 引用 | R4 | 仍含 |
| `src/pages/MobileClients.jsx`、`src/pages/NetworkClients.jsx` | 待删页面 | 删除文件 | R4 | 待删 |
| `src/pages/Login.jsx` | 登录页 | 大标题 `运行管理中心` → `智能运维管理系统` | R7 | 待改 |
| `src/components/layout/Toolbar.jsx` | 顶部 Toolbar | Logo 旁 `Service Panel` → `智能运维管理系统` | R7 | 待改（line 42） |
| `src/components/layout/AppLayout.jsx` | 主布局 | 欢迎语 `欢迎使用 Service Panel` → `欢迎使用 智能运维管理系统` | R7 | 待改（line 98） |
| `src/index.html` | HTML 模板 | `<title>Service Panel</title>` → `智能运维管理系统` | R7 | 待改 |
| `src/theme/tokens.css`、`src/theme/theme.js`、`src/index.css` | 主题/样式 | 清理残留 `Service Panel` 注释/文案 | R7, R9 | 待核对 |
| `src/pages/SystemManage.jsx`、`SecurityTab.jsx`、`AuditLogs.jsx`、`Dashboard.jsx`、`Packaging.jsx` | 旧风页面 | UI 重做：套用 Slate+Teal 设计系统 | R6 | 旧灰黑风格 |

### 4.2 后端

| 文件 / 路由 | 模块 | 变更类型 | 关联需求 | 现状 |
|-------------|------|----------|----------|------|
| `backend/routes/middleware.py`（`/api/middleware/deploy`、`/preflight`、`/resources`） | 中间件 | 增强：上传支持「文件名解析版本」兜底；`server_id` 已支持 | R2（部分）、R1 | deploy/preflight 已支持 server_id |
| `backend/routes/ports.py` | 端口 | 验证：已支持 `server_id` | R3 | 已具备 |
| `backend/routes/deployments.py` | 服务部署/接管 | 验证：已支持 `server_id`/`get_executor`（`Deployments.jsx` 已含 ServerSelector） | R8 | 已具备 |
| `backend/routes/backup.py`（`/api/backup/settings`、`/run`、`/restore`） | 备份 | 增强：请求/存储增加 `target_server_id`（nullable=本机）；`run`/`restore` 在目标机 executor 执行 | R5 | 无 server 维度 |
| `backend/routes/mobile_clients.py` + `main.py` | 移动客户端 | **移除**：`main.py` 删除 `import mobile_clients` 与 `include_router(mobile_clients.router)`；可删除路由文件 | R4 | 仍注册 |
| `backend/main.py` | 应用入口 | 改名：`FastAPI(title="Service Panel API")` → `智能运维管理系统 API`；`/api` 返回文案更新 | R7 | 待改 |
| `backend/services/middleware_templates.py`（line 303） | 模板 | 文案 `Service Panel Middleware …` → `智能运维管理系统 …` | R7 | 待改 |
| `config.yaml` | 配置 | `app.name: "Service Panel"` → `智能运维管理系统` | R7 | 待改 |

---

## 5. 关键交互说明

### 5.1 中间件部署弹窗（R1 + R2）

- **目标主机**：保留现有 `ServerSelector`（可选「本机」/已登记服务器）。选中远程服务器后，预检（`/middleware/preflight?server_id=`）与目标机 systemd 状态提示随之针对该机。
- **类型**：下拉选中后仅填充端口等默认值，**版本不再强制写死**（`defaultVersion` 仅作占位/提示）。
- **版本识别（新增）**：
  1. 用户在「版本」输入框可自由输入或留空；
  2. 选择安装包文件后，`ResourceUploader` 立即按**文件名正则**解析版本（见下表），并调用父组件 `onVersionParsed(version)` 回填「版本」字段；
  3. 解析成功则高亮提示「已识别版本 x.y.z」；解析失败则保留手填并提示「未能从文件名识别，请手动输入」。
- **上传前置**：沿用现有「安装包已上传可部署」校验；因版本可被文件名改写，`checkResource` 在每次版本变化后重新查询。

| 类型 | 文件名示例 | 解析正则（示例） | 提取版本 |
|------|-----------|------------------|----------|
| nginx | `nginx-1.22.0.tar.gz` | `/nginx-([\d.]+)/` | 1.22.0 |
| redis | `redis-6.2.6.tar.gz` | `/redis-([\d.]+)/` | 6.2.6 |
| mongo | `mongodb-linux-x86_64-5.0.8.tgz` | `/mongodb-linux-x86_64-([\d.]+)/` | 5.0.8 |
| minio | `minio`（RELEASE.2022-02-05） | `/(RELEASE\.[\d-]+)/` | RELEASE.2022-02-05 |
| tomcat | `apache-tomcat-10.0.23.tar.gz` | `/apache-tomcat-([\d.]+)/` | 10.0.23 |
| jdk | `jdk-11.0.13_linux-x64.tar.gz` | `/jdk-([\d._]+)/` → 规整为 `11.0.13` | 11.0.13 |
| nodejs | `node-v16.14.0-linux-x64.tar.xz` | `/node-v([\d.]+)/` | 16.14.0 |
| python | `Python-3.10.2.tgz` | `/Python-([\d.]+)/` | 3.10.2 |

> 后端 `POST /api/middleware/resources` 在 `version` 缺省时，亦应尝试按 `filename` 兜底解析，保证前后端一致。

### 5.2 端口管理目标选择（R3，已具备·验证）

- 右上角「管理目标」使用 `ServerSelector`，切换即带 `?server_id=` 重新拉取：
  - 列表 `GET /api/ports?server_id=`；
  - 强制释放 `DELETE /api/ports/{port}?server_id=`；
  - 查找空闲 `GET /api/ports/free?…&server_id=`。
- 目标机 `agent_status` 在线（Agent）/SSH 模式状态徽标保留。
- **验收重点**：确认线上构建中「管理目标」下拉确实出现已登记服务器（与截图「仅本机」差异需排查）。

### 5.3 备份目标选择（R5，新增）

- 备份页顶部新增「备份目标」`ServerSelector`（本机 / 已登记服务器）。
- 本地路径、网络类型（SMB/WebDAV）、目标 URL/UNC、账号密码等配置**按目标服务器分别保存**（数据结构由「单一全局配置」改为「按 `target_server_id` 维度」）。
- 「立即备份」「本地上传恢复」操作在所选目标机的 `executor` 上执行；本机（null）沿用 `LocalExecutor`。
- 旧的全局配置需在迁移时按「本机」维度初始化，避免数据丢失。

### 5.4 产品更名（R7）落地清单

| 位置 | 旧文案 | 新文案 |
|------|--------|--------|
| 登录页大标题（`Login.jsx`） | 运行管理中心 | 智能运维管理系统 |
| 浏览器标签（`index.html`） | `<title>Service Panel</title>` | `<title>智能运维管理系统</title>` |
| Toolbar Logo 旁（`Toolbar.jsx`） | Service Panel | 智能运维管理系统 |
| 主布局欢迎语（`AppLayout.jsx`） | 欢迎使用 Service Panel | 欢迎使用 智能运维管理系统 |
| `config.yaml` | `app.name: "Service Panel"` | `app.name: "智能运维管理系统"` |
| `main.py` FastAPI title / `/api` 文案 | Service Panel API / 运维管理面板 API v2.0 | 智能运维管理系统 API / 智能运维管理系统 API |
| `middleware_templates.py` Description | Service Panel Middleware … | 智能运维管理系统 … |

---

## 6. 待确认问题（Open Questions）

1. **Q1（R1/R3 现状差异）**：用户截图显示部署/端口的「目标」仅「本机」，但当前代码已集成 `ServerSelector` 且后端已支持 `server_id`。需确认：是**线上构建未更新**，还是**服务器列表为空**导致下拉无远程项？直接决定本次是否需改代码还是仅重新构建/补数据。
2. **Q2（R5 备份语义）**：「远程目标备份」究竟指（a）在目标机本地执行备份、产物存于该机/SMB；还是（b）把目标机数据拉回平台本机存储？语义不同将显著影响后端执行位置与产物落盘路径设计。
3. **Q3（R2 解析兜底）**：文件名无法匹配版本时，是仅保留手动输入即可，还是需弹窗请用户二次确认？建议保留手填即可。
4. **Q4（R4 路由处置）**：移除「网络与客户端」后，原 `/network`、`/mobile` 路由访问应返回 404，还是重定向至看板？后端 `mobile_clients` 路由是否彻底删除（需确认安全/审计无依赖）？
5. **Q5（R7 资产同步）**：更名是否需同步 Windows 编译图标、`database.png` Logo（规范当前为 Oracle Dev Client 占位 Logo，命名待定）及托盘文案？
6. **Q6（R8 范围延伸）**：`Packaging`（源码打包）页面本次仅做 UI 重做（R6），还是也需按「多机纳管」补「目标服务器」选择？若需，将扩大 R6 范围。

---

## 7. 验收标准（摘要）

- [ ] 中间件部署弹窗可选本机/远程服务器，远程部署经 executor 派发成功（R1）
- [ ] 上传 8 类任一版本安装包，版本号自动回填，可自由覆盖（R2）
- [ ] 端口管理切换目标服务器后，扫描/释放均作用于该机（R3）
- [ ] 左侧菜单与全部路由不再出现「网络与客户端 / 移动及客户端」；后端 `mobile_clients` 路由已注销（R4）
- [ ] 备份可指定目标服务器，本地/SMB 配置按目标保存并在目标机执行（R5）
- [ ] 系统管理/安全/审计/看板/源码打包/备份页面视觉统一于 Slate+Teal 规范，无灰黑旧风与硬编码 `rgba()`（R6）
- [ ] 登录页、标签、Logo、后端文案、`config.yaml` 的 `app.name` 全部为「智能运维管理系统」（R7）
- [ ] 中间件/端口/备份/服务部署 四项均支持「选择已登记服务器」（R8）
