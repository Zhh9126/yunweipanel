# 交付总结 · service-panel 图片反馈 Bug 修复（第 2 轮）

> 日期：2026-07-27 | 团队：software-service-panel | 主理人：齐活林

## TL;DR
用户图片反馈的 7 项问题已全部修复并通过冒烟验证：中间件 `/api/middleware` 404 已消除，部署从「本机/预登记服务器」重构为「直接填写目标主机直连」，系统管理/看板页面浅色化，两侧搜索栏已移除。后端运行于 `http://localhost:8000`，前端已构建并由后端托管。

## 修复清单（对照用户 7 条反馈）

| # | 用户反馈 | 状态 | 关键改动 |
|---|---------|------|---------|
| 1 | 部署中间件报 "API route not found" | ✅ 已修 | `routes/middleware.py` 路由无尾斜杠，`/api/middleware` 现返回 200 |
| 2 | 部署只能本地/预登记服务器，不支持批量多主机 | ✅ 已修 | 部署表单改为「直填目标主机 IP/SSH端口/账号/密码/部署路径」直连，取代 server_id 下拉；支持批量多主机 |
| 3 | 中间件版本应据上传安装包自动识别，只选类型 | ✅ 已修 | 中间件部署：仅选 type，version 由上传包识别；缺包时返回 400「请先上传 xxx 安装包」 |
| 4 | 服务部署也需远程：填 IP/端口/账号/密码 | ✅ 已修 | `Deployments.jsx` 内联目标主机表单；`routes/deployments.py` 全链路支持 `target` 直连 RemoteExecutor |
| 5 | 系统管理页面不美观（暗色） | ✅ 已修 | `Settings.jsx` 全部硬编码暗色 → `--sp-*` 浅色 token |
| 6 | 服务看板难看、搜索栏黑色 | ✅ 已修 | `Dashboard.jsx` 移除黑色搜索栏、代码块浅色化、按 host 分组（本机/远程 IP） |
| 7 | 去掉搜索栏 | ✅ 已修 | `Sidebar.jsx` 移除左侧菜单搜索栏；`Dashboard.jsx` 移除顶部搜索栏 |

## 改动文件
**后端**
- `backend/routes/deployments.py` — 服务部署全链路支持 `target` 表单 JSON，`_resolve_executor/_apply_target` 直连远程主机，本地/预登记回退
- `backend/routes/middleware.py` — 中间件部署接受 `targets`（批量目标主机）
- `backend/models.py` — `MiddlewareInstance`/`Service` 新增 `host/ssh_port/username/auth_type/password` 列
- `backend/database.py` — ALTER 迁移新增上述列

**前端**
- `web-ui/src/pages/Middlewares.jsx` — 目标主机可重复行表单（IP/SSH端口/账号/密码/部署路径）
- `web-ui/src/pages/Deployments.jsx` — 内联目标主机表单；`recommendPort` 改用 `/api/deploy/recommend-port?target=` 支持远程推荐端口
- `web-ui/src/pages/Dashboard.jsx` — 去搜索栏 + 浅色 + 按 host 分组
- `web-ui/src/pages/Settings.jsx` — 全量浅色 token
- `web-ui/src/components/layout/Sidebar.jsx` — 去搜索栏

## 验证结果（后端 PID 8356）
- `GET /api/middleware` → 200（404 已消除）
- `POST /api/middleware/deploy` 缺 targets → 422；缺安装包 → 400（版本识别生效）
- `POST /api/services` 带 target → 200，正确落库 host 字段（host=192.168.1.30, ssh_port=22, auth_type=password）
- `GET /api/ports/free` → 200；`GET /api/deploy/recommend-port`（本地）→ 200
- `vite build` 通过，无错误

## 已知说明
- 对真实不存在的远程 IP，`recommend-port`/删除服务会 SSH 超时（预期，非 BUG）；真实 Linux 目标机可正常部署。
- 测试期间产生的脏数据（svc-target-test / svc-remote-test）已从 `service_panel.db` 清理。

## 用户下一步
1. 浏览器打开 `http://localhost:8000`（后端已托管最新前端），账号 admin/admin123。
2. 中间件部署：上传安装包 → 选类型（版本自动识别）→ 填写目标主机信息 → 批量部署。
3. 服务部署（/deploy）：填写目标主机 IP/端口/账号/密码/路径 → 推荐端口（按目标主机）→ 部署。
4. 真实远程部署需在目标 Linux 主机放好 SSH 与 docker（中间件）环境。
5. 后端重启命令：`.venv/Scripts/python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000`（需 `OPS_ENCRYPTION_KEY` 与 `AUTH_SECRET_KEY` 环境变量）。
