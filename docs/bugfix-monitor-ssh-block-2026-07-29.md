# BugFix：监控/巡检循环同步 SSH 阻塞导致服务不可用

## 现象
后端启动打印 `Application startup complete` 后，HTTP 接口全部超时（HTTP 000），监听端口丢失，前端页面无法打开。

## 根因
`backend/routes/servers.py` 的 `_monitor_broadcast_loop`（在 `main.py` startup 事件中通过 `asyncio.create_task` 拉起）每轮对所有远程服务器调用 `_collect_remote_info`，其内部 `collector.collect_remote(executor)` 是 **paramiko 同步阻塞 SSH 连接**，直接在 asyncio 事件循环线程执行，把 uvicorn 冻住。`backend/routes/patrol.py` 的巡检循环存在同类隐患。对不可达主机 `192.168.220.150` 尤为致命。

## 修复
- `servers.py` ~1419：`m = collector.collect_remote(executor)` → `await asyncio.to_thread(collector.collect_remote, executor)`
- `patrol.py` ~706：`pm.get_status(...)` → `await asyncio.to_thread(pm.get_status, ...)`
- `executor.py` 经核实 `banner_timeout` 已为 10，未改。

## 验证
- 服务在 8000 稳定启动，即便存在不可达主机，接口毫秒级响应（`/docs` 200、`/api/services` 401、10x 压测零超时）。
- 前端 `/` 正常返回 HTML，页面可打开。
- 回归测试：14 passed / 5 skipped / 0 failed。

## 文件清单
- 修改：`backend/routes/servers.py`、`backend/routes/patrol.py`
