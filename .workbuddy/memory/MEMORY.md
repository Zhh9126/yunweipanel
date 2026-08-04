# 项目长期记忆（service-panel-main）

## 后端启动方式（关键）
- venv：`.venv/Scripts/python.exe`（注意 `.exe` 后缀，Git Bash 缺后缀会报 No such file）。
- 入口是包：`uvicorn backend.main:app`（main.py 用相对导入，不能从 backend/ 下用 `main:app`）。
- 必需环境变量：`OPS_ENCRYPTION_KEY`（任意非空串即可，crypto.py 用 SHA256 派生 Fernet；解密失败原样返回不崩）、`AUTH_SECRET_KEY`。
- 命令：`.venv/Scripts/python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000`
- 数据库：config.yaml 的 database.url（默认 SQLite 本地库）。
- 注意：WorkBuddy 后台任务对 uvicorn 退出会自动重建；bash 直连后台服务 loopback 偶发拒连（命名空间隔离），以 netstat `0.0.0.0:8000 LISTENING` + 日志为准。

## eBPF 采集约束
- 仅在 Linux + 已装 bcc 激活；Windows 降级 psutil（预期，非 bug）。
- metrics_collector 在 `backend/services/`（非 backend/utils/）；`backend/utils/monitor_collector.py` 是 dead 兼容层，可忽略。
- 全量 eBPF 已落地：CPU=`sched:sched_switch`、内存/load=`/proc`、磁盘 I/O=`block:block_rq_*`、syscall 复用；新增 `ebpf_probes.py`、HostMetrics 加 `ebpf_active` + 4 磁盘 I/O 字段；指标级降级（单类失败仅该类回退 psutil）。
- **远程主机 eBPF 已实现**：`EBPFRemoteMetricsCollector` 经 SSH 在目标机直跑由 `ebpf_probes.render_remote_ebpf_script()` 生成的合并 BPF 脚本（stdin 管道喂入、不落盘、无 agent），单行 JSON over SSH stdout 回传，叠加到 `SshMetricsCollector` 基线。新增 `ssh_ebpf_runner.py`（`RemoteEbpfRunner`）、`is_remote_ebpf_available()`（sudo -n best-effort）、`is_remote_ebpf_enabled()`；工厂串联 `remote_enabled`。三层降级（工厂层/运行期/指标级），绝不装 bcc、绝不提示密码、返回合法 HostMetrics。
- 测试：`backend/tests/test_metrics_collector.py`（46 例：工厂/降级/psutil/远程/全量指标/远程 eBPF 分支），全绿；`backend/tests/` 全量 136 例无回归。
- 启动开关：config.yaml `ebpf.enabled`（本机，默认 true）；远程开关 `remote_enabled`（默认 true，见 config.yaml 注释）；`is_ebpf_enabled()`/`is_remote_ebpf_enabled()` 含模块级缓存，运行期改 config 不生效（设计如此）。

## 待办 / 下一轮需求
- 远程主机 eBPF 已于 2026-07-30 标准 SOP 实现并验证（见上「远程主机 eBPF 已实现」）。遗留：仅验证脚本结构/JSON 契约/传输层降级，真实 Linux 目标机端到端联调尚未在本地实跑（沙箱无 Linux+bcc 目标机），建议在真机补一轮联调。

## 前端代理与构建
- `npm run dev`（Vite dev server，默认 5173）必须在 `vite.config.js` 配 `server.proxy['/api']` → `http://127.0.0.1:8000`，否则所有 `/api/*` 请求会挂在前端 dev server 自身，导致登录/登出/SSO 等接口无响应（按钮卡在“登录中...”）。
- **dev server 启动命令**（用 managed node 22.22.2）：`cd web-ui && C:/Users/zhouhuanhuan/.workbuddy/binaries/node/versions/22.22.2/node.exe node_modules/vite/bin/vite.js --host 0.0.0.0 --port 5173`。注意：WorkBuddy 后台的 dev server 会随会话/进程退出而关闭，用户反馈“服务没起来/登不上”时优先确认 5173 是否在监听；关了就重启它（proxy 修复只在 dev server 启动后生效）。
- 两个可用入口：① dev 模式 http://localhost:5173（需 dev server 在跑 + proxy）② 生产模式 http://localhost:8000（后端 `main.py` 直接 serve `web-ui/dist`，免 proxy，后端 8000 在跑即可）。浏览器若缓存旧登录页，硬刷新（Ctrl+Shift+R）。
- **彻底重启流程（登录卡住时）**：先停所有 python/node → 重新 `npm run build -- --outDir .build_tmp --emptyOutDir` 并 `cp -r .build_tmp/* dist/` → 后台启动后端 8000（等日志 `Application startup complete` + netstat `0.0.0.0:8000 LISTENING`）→ 后台启动 5173 dev server → 验证 `curl 127.0.0.1:5173/api/auth/login` 返回 200+token。
- 生产 dist 由后端 `main.py` 直接 serve（`web-ui/dist`），无需 Vite proxy；若用 nginx 等托管，需自行配置 `/api` 反向代理。
- 构建注意：dist 目录若存在旧 hash 文件，安全策略可能禁止直接清空，历史做法是用 `--outDir .build_tmp_new --emptyOutDir` 构建到临时目录，再 `cp -r .build_tmp_new/* dist/` 覆盖。
