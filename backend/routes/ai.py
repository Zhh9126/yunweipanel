from fastapi import APIRouter, Depends, HTTPException, Request, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
import asyncio
import json
import logging
import time
from pydantic import BaseModel
from typing import Optional

logger = logging.getLogger(__name__)

from ..database import get_db
from ..models import Service, ServiceLog, SystemSetting, AITroubleshootingSession, RemoteServer
from ..schemas import LLMSettingsReq, LLMSettingsResponse
from ..utils.executor import get_executor, LocalExecutor
from ..utils.crypto import decrypt_value, is_encrypted

router = APIRouter(prefix="/api/ai", tags=["AI Agent"])

# ===================== SSE 心跳保活 / 断线重连（T4） =====================
# 后端每 SSE_KEEPALIVE_INTERVAL 秒向 SSE 流发送注释行 `: ping`，
# 避免代理（nginx 等）因“空闲”断连（原 3s 断连根因）。
# 单次连接最短保持 SSE_MIN_DURATION（避免过快关闭触发前端重连），
# 最长不超过 SSE_MAX_DURATION（兜底保护，防止异常挂死）。
SSE_KEEPALIVE_INTERVAL = 15.0
SSE_MIN_DURATION = 5.0
SSE_MAX_DURATION = 600.0

# client_msg_id 运行时去重（不做 DB 迁移）：同一 (session, client_msg_id)
# 正在处理中时，后续重复请求直接忽略，避免前端指数退避重连导致消息重复追加。
_client_msg_ids: set[str] = set()
_client_msg_lock = asyncio.Lock()


async def _is_duplicate_client_msg(session_id: int, client_msg_id: str) -> bool:
    """返回 True 表示 client_msg_id 正在处理（重复），False 表示首次（并记录）。"""
    key = f"{session_id}:{client_msg_id}"
    async with _client_msg_lock:
        if key in _client_msg_ids:
            return True
        _client_msg_ids.add(key)
        return False


def _forget_client_msg(session_id: int, client_msg_id: str) -> None:
    _client_msg_ids.discard(f"{session_id}:{client_msg_id}")


class ChatMessage(BaseModel):
    message: str
    client_msg_id: str = ""

class ResolveRequest(BaseModel):
    status: str # "resolved" or "unresolved"

async def _get_openai_client(db: Session):
    """返回 (OpenAI 兼容原始客户端, model)。

    统一改用 T01 的 LLMClientFactory：
    - ai_enabled=false → 抛 403（中文提示）
    - 否则按 ai_mode（local / remote）构造 OpenAI 兼容客户端，支持 fallback
    返回 raw_client() 以兼容既有调用点（client.chat.completions.create）。
    """
    from ..utils.llm_client import LLMClientFactory
    factory_client = LLMClientFactory.get_llm_client(db)
    cfg = LLMClientFactory.get_config(db)
    return factory_client.raw_client(), cfg.model()


def _upsert_setting(db: Session, key: str, value):
    """插入或更新一条 SystemSetting（key 为字符串主键）。"""
    s = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if s:
        s.value = value
    else:
        db.add(SystemSetting(key=key, value=value))


@router.get("/settings")
def get_ai_settings(db: Session = Depends(get_db)):
    """读取 AI / LLM 配置（远程 API Key 已脱敏，仅回报是否已设置）。"""
    from ..utils.llm_client import LLMClientFactory
    cfg = LLMClientFactory.get_config(db)
    remote_key_row = db.query(SystemSetting).filter(SystemSetting.key == "remote_key").first()
    raw_remote_key = remote_key_row.value if remote_key_row else ""
    if isinstance(raw_remote_key, str) and is_encrypted(raw_remote_key):
        remote_key_set = True
    else:
        remote_key_set = bool(raw_remote_key)
    return LLMSettingsResponse(
        ai_enabled=cfg.ai_enabled,
        ai_mode=cfg.ai_mode,
        local_endpoint=cfg.local_endpoint,
        local_model=cfg.local_model,
        local_timeout=cfg.local_timeout,
        remote_endpoint=cfg.remote_endpoint,
        remote_model=cfg.remote_model,
        fallback=cfg.fallback,
        remote_key_set=remote_key_set,
    )


@router.put("/settings")
def save_ai_settings(req: LLMSettingsReq, db: Session = Depends(get_db)):
    """保存 AI / LLM 配置。

    - remote_key 仅在非空时覆盖（加密存储）；空串表示保留已有 key。
    - 其余字段直接写入 SystemSetting（ai_enabled 存为 true/false 文本）。
    """
    from ..utils.crypto import encrypt_value
    mapping = {
        "ai_enabled": "true" if req.ai_enabled else "false",
        "ai_mode": req.ai_mode,
        "local_endpoint": req.local_endpoint,
        "local_model": req.local_model,
        "local_key": req.local_key,
        "local_timeout": str(req.local_timeout),
        "remote_endpoint": req.remote_endpoint,
        "remote_model": req.remote_model,
        "fallback": req.fallback,
    }
    for k, v in mapping.items():
        _upsert_setting(db, k, v)
    if req.remote_key:
        _upsert_setting(db, "remote_key", encrypt_value(req.remote_key))
    db.commit()
    return {"message": "AI 设置已保存"}
async def create_session(service_id: int, env_mode: str = Query("source", description="排障环境基座: source or docker"), db: Session = Depends(get_db)):
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")
        
    # Build historical knowledge context
    past_sessions = db.query(AITroubleshootingSession).filter(
        AITroubleshootingSession.service_id == service_id,
        AITroubleshootingSession.status == "resolved"
    ).all()
    
    knowledge_context = ""
    if past_sessions:
        knowledge_context = "【知识库：该服务历史常见故障与解决办法】\n"
        for ps in past_sessions[-5:]: # Include last 5 resolved sessions
            if ps.summary:
                knowledge_context += f"- {ps.summary}\n"
    
    env_instruction = ""
    if env_mode == "docker" or service.install_mode == "docker":
        env_instruction = "【重要提示】用户声明该项目基于 Docker 容器环境部署。请强制使用 `docker ps`, `docker logs`, `docker inspect`, `docker compose` 等容器生态原生命令进行排障，绝对不要使用常规的 systemctl 查日志！"
    else:
        env_instruction = "【提示】该项目基于常规宿主机环境部署（如 systemd），请基于 systemctl, pip, npm 等常规命令进行排障。"

    proxy_setting = db.query(SystemSetting).filter(SystemSetting.key == "github_proxies").first()
    github_proxies = proxy_setting.value if proxy_setting and proxy_setting.value else "https://gh-proxy.org, https://hk.gh-proxy.org, https://cdn.gh-proxy.org"

    system_prompt = f"""你是一个高级AIOps系统排障助手。当前服务的名称是 {service.name}，部署路径是 {service.deploy_path}，启动命令是 {service.start_command}。{env_instruction}
【网络加速与 GitHub 代理池】
若你需要克隆仓库、下载脚本或依赖，请**优先使用**以下加速代理前缀池（从中任选一个即可）：
{github_proxies}
如果国内拉取 Docker Hub 镜像缓慢或超时，请尝试通过执行命令修改 `/etc/docker/daemon.json` 配置国内镜像源（如 `https://docker.mirrors.sjtug.sjtu.edu.cn` 等）并重启 docker 服务 (`systemctl restart docker`) 来解决加速问题。

你的任务是根据日志帮助用户排查启动或运行时的错误。你可以使用 `execute_command` 工具在服务器上执行命令，例如安装缺少的依赖、修改配置文件等。但是，绝对不要修改业务源码逻辑（如.py, .js等代码逻辑文件）。如果是源码问题，请以Markdown格式给出修复建议和代码段，让用户自己修改。请将你的思考过程和执行动作实时输出。
{knowledge_context}
"""

    logs = db.query(ServiceLog).filter(ServiceLog.service_id == service_id).order_by(ServiceLog.id.desc()).limit(20).all()
    log_text = "\n".join([f"{l.timestamp}: [{l.action}] {l.reason}" for l in reversed(logs)])

    initial_messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"以下是该服务最近的日志：\n{log_text}\n请帮我排查并尝试解决该服务的问题。"}
    ]

    session = AITroubleshootingSession(
        service_id=service_id,
        messages=initial_messages,
        status="active"
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    
    return {"session_id": session.id}

@router.post("/system/sessions")
async def create_system_session(db: Session = Depends(get_db)):
    # Build historical knowledge context for system ops
    past_sessions = db.query(AITroubleshootingSession).filter(
        AITroubleshootingSession.service_id == 0,
        AITroubleshootingSession.status == "resolved"
    ).all()
    
    knowledge_context = ""
    if past_sessions:
        knowledge_context = "【系统知识库：历史系统维护经验】\n"
        for ps in past_sessions[-5:]:
            if ps.summary:
                knowledge_context += f"- {ps.summary}\n"
    
    proxy_setting = db.query(SystemSetting).filter(SystemSetting.key == "github_proxies").first()
    github_proxies = proxy_setting.value if proxy_setting and proxy_setting.value else "https://gh-proxy.org, https://hk.gh-proxy.org, https://cdn.gh-proxy.org"

    system_prompt = f"""你是一个高级AIOps底层系统运维专家。你的任务是根据用户的需求，帮助维护这台服务器(Linux/Windows)的底层系统健康、安装全局依赖、清理磁盘、监控网络安全等。
【网络加速与 GitHub 代理池】
若你需要克隆仓库或下载脚本，请**优先使用**以下加速代理前缀池（从中任选一个即可）：
{github_proxies}
如果需要在系统级安装或操作 Docker，遇到国内网络导致拉取缓慢时，请主动通过执行命令修改 `/etc/docker/daemon.json` 配置国内镜像源并重启 docker 服务解决网络限制。

你可以使用 `execute_command` 工具在服务器上执行底层命令（例如 df -h, free -m, top, apt install, docker run 等）。注意：你的权限极高，请在执行破坏性命令（如 rm -rf, mkfs 等）前务必谨慎并告知用户风险。
{knowledge_context}
"""

    initial_messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "您好，系统运维助手已就绪。请下达您的运维指令。"}
    ]

    session = AITroubleshootingSession(
        service_id=0,
        messages=initial_messages,
        status="active"
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    
    return {"session_id": session.id}

@router.get("/system/sessions")
async def list_system_sessions(db: Session = Depends(get_db)):
    sessions = db.query(AITroubleshootingSession).filter(AITroubleshootingSession.service_id == 0).order_by(AITroubleshootingSession.id.desc()).all()
    return sessions

@router.get("/sessions/{service_id}")
async def list_sessions(service_id: int, db: Session = Depends(get_db)):
    sessions = db.query(AITroubleshootingSession).filter(AITroubleshootingSession.service_id == service_id).order_by(AITroubleshootingSession.id.desc()).all()
    return sessions

@router.get("/sessions/detail/{session_id}")
async def get_session_detail(session_id: int, db: Session = Depends(get_db)):
    session = db.query(AITroubleshootingSession).filter(AITroubleshootingSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session

@router.get("/system-metrics")
def system_metrics_snapshot(db: Session = Depends(get_db)):
    """离线系统指标快照（只读，不依赖大模型），供前端/调试直接获取。"""
    from ..utils.system_collector import collect_system_metrics
    return collect_system_metrics()


async def run_chat_stream(session_id: int, db: Session, request: Request, user_message: str = None,
                         server_id: int = None, client_msg_id: str = None):
    """对话 SSE 流（含心跳保活与 client_msg_id 去重）。

    - 后端每 ``SSE_KEEPALIVE_INTERVAL`` 秒发送 ``: ping`` 注释行，避免代理空闲断连。
    - 单次连接最短保持 ``SSE_MIN_DURATION``、最长 ``SSE_MAX_DURATION``（兜底）。
    - ``client_msg_id`` 用于前端重连去重：重复编号直接忽略，避免消息重复追加。
    """
    # T4：client_msg_id 运行时去重（不做 DB 迁移）
    if client_msg_id and await _is_duplicate_client_msg(session_id, client_msg_id):
        logger.info("忽略重复 client_msg_id=%s（会话 %s）", client_msg_id, session_id)
        yield f"data: {json.dumps({'ignored': True, 'client_msg_id': client_msg_id, 'done': True})}\n\n"
        return

    queue: "asyncio.Queue" = asyncio.Queue()
    sentinel = object()
    meta: dict = {"offline": False}  # 离线兜底标记：命中则跳过最短保活，立即返回

    async def _keepalive() -> None:
        try:
            while True:
                await asyncio.sleep(SSE_KEEPALIVE_INTERVAL)
                await queue.put(": ping\n\n")
        except asyncio.CancelledError:
            return

    gen_task = asyncio.create_task(
        _run_chat_stream_core(session_id, db, request, user_message, server_id, queue, sentinel, meta)
    )
    ka_task = asyncio.create_task(_keepalive())
    start = time.monotonic()
    try:
        while True:
            item = await queue.get()
            if item is sentinel:
                break
            yield item
            if await request.is_disconnected():
                break
            if time.monotonic() - start > SSE_MAX_DURATION:
                logger.warning("SSE 超过最大时长 %ss，强制结束（会话 %s）", SSE_MAX_DURATION, session_id)
                break
    finally:
        gen_task.cancel()
        ka_task.cancel()
        # 最短保持时间，避免过快关闭触发前端重连（离线兜底除外，快速返回）
        elapsed = time.monotonic() - start
        if not meta.get("offline") and elapsed < SSE_MIN_DURATION:
            await asyncio.sleep(SSE_MIN_DURATION - elapsed)
    if client_msg_id:
        _forget_client_msg(session_id, client_msg_id)
    yield f"data: {json.dumps({'done': True})}\n\n"


async def _run_chat_stream_core(session_id: int, db: Session, request: Request, user_message: str,
                                server_id: int, queue: "asyncio.Queue", sentinel: object,
                                meta: dict | None = None) -> None:
    """run_chat_stream 的核心生成逻辑：分块写入 queue，结束/异常时推送 sentinel。

    逻辑与原先一致，仅把 ``yield`` 改为 ``await queue.put(...)``，结束改为推送 sentinel。
    """
    try:
        session = db.query(AITroubleshootingSession).filter(AITroubleshootingSession.id == session_id).first()
        if not session:
            await queue.put(f"data: {json.dumps({'error': 'Session not found'})}\n\n")
            return

        executor = get_executor(server_id, db) if server_id else LocalExecutor()
        if not server_id and session.service_id and session.service_id > 0:
            service = db.query(Service).filter(Service.id == session.service_id).first()
            if service and service.server_id:
                executor = get_executor(service.server_id, db)
                server_id = service.server_id

        # TASK FIX：先把用户消息写入会话并落库，确保即使后续大模型不可用（AI 停用 / Ollama 离线 / 调用异常），
        # 用户消息也不会“发了就没了”。后续无论是正常回复还是离线兜底，都会在此基础上追加助手消息。
        messages = list(session.messages)  # Copy from JSON
        if user_message:
            # T4 重连幂等：若会话末尾已存在相同用户消息（首次连接已落库 / 重连重复发送），
            # 不再重复追加，避免前端指数退避重连导致用户消息重复入库。
            _last_user_content = None
            for _m in reversed(messages):
                if _m.get("role") == "user":
                    _last_user_content = _m.get("content", "")
                    break
            if _last_user_content != user_message:
                messages.append({"role": "user", "content": user_message})
                session.messages = messages
                try:
                    db.commit()
                    logger.info("用户消息已持久化到会话 %s: %s", session_id, user_message[:60])
                except Exception as e:  # noqa: BLE001
                    # 不再静默吞掉：明确记录异常，并回滚使会话回到一致状态，
                    # 以免后续离线兜底 / 在线路径的 commit 因 session 处于异常态而连带失败
                    # （这正是“用户消息消失”的根因之一）。
                    logger.warning("持久化用户消息失败（会话 %s）: %s", session_id, e)
                    try:
                        db.rollback()
                    except Exception:  # noqa: BLE001
                        pass

        # 尝试获取 LLM 客户端；任何失败（AI 未启用 403 / 远程缺 Key 400 / 初始化异常 / Ollama 离线构造异常）
        # 都降级到离线规则库，给出可见回复而不是让消息消失。
        offline_reason = None
        try:
            client, model = await _get_openai_client(db)
        except HTTPException as e:
            offline_reason = e.detail
        except Exception as e:  # noqa: BLE001
            logger.warning("获取 LLM 客户端失败，降级到离线规则库: %s", e)
            offline_reason = f"大模型客户端初始化失败: {e}"

        if offline_reason is not None:
            if meta is not None:
                meta["offline"] = True
            async for chunk in _offline_reply(messages, offline_reason, session, db, user_message, server_id):
                await queue.put(chunk)
            return

        tools = [
            {
                "type": "function",
                "function": {
                    "name": "execute_command",
                    "description": "在宿主机上执行一个shell命令。注意：谨慎使用，仅用于环境修复、配置修改等。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "command": {
                                "type": "string",
                                "description": "要执行的bash命令"
                            }
                        },
                        "required": ["command"]
                    }
                }
            }
        ]

        while True:
            if await request.is_disconnected():
                break

            stream_success = False
            tool_calls = []
            assistant_content = ""

            for attempt in range(5):
                try:
                    stream = await client.chat.completions.create(
                        model=model,
                        messages=messages,
                        tools=tools,
                        stream=True,
                        max_tokens=8192
                    )

                    async for chunk in stream:
                        if await request.is_disconnected():
                            break

                        if not chunk.choices:
                            continue

                        delta = chunk.choices[0].delta
                        if delta.content:
                            assistant_content += delta.content
                            await queue.put(f"data: {json.dumps({'content': delta.content})}\n\n")

                        if delta.tool_calls:
                            for tc in delta.tool_calls:
                                while len(tool_calls) <= tc.index:
                                    tool_calls.append({"id": None, "type": "function", "function": {"name": "", "arguments": ""}})

                                if tc.id:
                                    tool_calls[tc.index]["id"] = tc.id
                                if tc.function:
                                    if tc.function.name:
                                        tool_calls[tc.index]["function"]["name"] = tc.function.name
                                    if tc.function.arguments:
                                        tool_calls[tc.index]["function"]["arguments"] += tc.function.arguments

                    stream_success = True
                    break  # 成功，跳出重试循环

                except Exception as e:
                    if attempt < 4:
                        await queue.put(f"data: {json.dumps({'error': f'AI 提供商服务异常 ({str(e)})，5秒后自动进行第 {attempt+2} 次重试...'})}\n\n")
                        await asyncio.sleep(5)
                        # 重试前重置当前生成状态
                        assistant_content = ""
                        tool_calls = []
                    else:
                        # 5 次重试仍失败（如 Ollama 离线 / 远程 API 不可达）：降级到离线规则库，
                        # 而非让消息消失或仅返回一个不可见的错误。
                        logger.warning("AI 请求失败已达上限，降级到离线规则库: %s", e)
                        if meta is not None:
                            meta["offline"] = True
                        async for chunk in _offline_reply(
                            messages, f"AI 请求失败已达5次上限: {e}", session, db, user_message, server_id
                        ):
                            await queue.put(chunk)
                        return

            if not stream_success or await request.is_disconnected():
                break

            if assistant_content or tool_calls:
                msg_to_append = {"role": "assistant"}
                if assistant_content:
                    msg_to_append["content"] = assistant_content
                if tool_calls:
                    if not assistant_content:
                        msg_to_append["content"] = None
                    msg_to_append["tool_calls"] = tool_calls
                messages.append(msg_to_append)

                if tool_calls:
                    for tc in tool_calls:
                        func_name = tc["function"]["name"]
                        args_str = tc["function"]["arguments"]
                        try:
                            args = json.loads(args_str)
                        except Exception:
                            args = {}

                        if func_name == "execute_command":
                            cmd = args.get("command", "")
                            use_sudo = args.get("use_sudo", False)
                            await queue.put(f"data: {json.dumps({'action': f'执行命令: {cmd}'})}\n\n")
                            result = None
                            for _cmd_attempt in range(3):
                                try:
                                    result = await executor.exec_async(cmd, timeout=30, use_sudo=use_sudo)
                                    if result.get("exit_code", -1) != -1:
                                        break
                                    if "命令超时" in result.get("stderr", "") and _cmd_attempt < 2:
                                        await queue.put(f"data: {json.dumps({'content': f'\\n⏳ 命令超时，第{_cmd_attempt+2}次重试...\\n'})}\n\n")
                                        await asyncio.sleep(2)
                                        continue
                                    break
                                except Exception as e:
                                    if _cmd_attempt < 2:
                                        await asyncio.sleep(2)
                                        continue
                                    result = {"stdout": "", "stderr": str(e), "exit_code": -1}
                            if result is None:
                                result = {"stdout": "", "stderr": "执行失败", "exit_code": -1}
                            output = f"STDOUT:\n{result['stdout']}\nSTDERR:\n{result['stderr']}\nCode: {result['exit_code']}"

                            await queue.put(f"data: {json.dumps({'action_result': output})}\n\n")
                            messages.append({
                                "role": "tool",
                                "tool_call_id": tc["id"],
                                "name": func_name,
                                "content": output
                            })
            else:
                break

            session.messages = messages
            try:
                db.commit()
            except Exception as e:  # noqa: BLE001
                logger.warning("在线对话轮次持久化失败（会话 %s）: %s",
                               getattr(session, "id", "?"), e)
                try:
                    db.rollback()
                except Exception:  # noqa: BLE001
                    pass

        session.messages = messages
        try:
            db.commit()
        except Exception as e:  # noqa: BLE001
            logger.warning("最终对话持久化失败（会话 %s）: %s",
                           getattr(session, "id", "?"), e)
            try:
                db.rollback()
            except Exception:  # noqa: BLE001
                pass
    finally:
        # 无论正常结束还是异常（如断开），都推送 sentinel 结束 SSE 流
        await queue.put(sentinel)


def _ensure_user_message_present(messages: list, user_text: str) -> None:
    """确认 messages 中已包含“本次用户真实消息”（role=user 且 content==user_text）。

    若缺失（上游 run_chat_stream 的用户消息持久化因异常被吞 / 尚未落库），
    则在其末尾补一条，确保刷新或重新拉取会话后用户消息不会“消失”。
    已存在相同内容则跳过，避免重复追加。
    """
    for m in messages:
        if m.get("role") == "user" and m.get("content") == user_text:
            return
    messages.append({"role": "user", "content": user_text})


async def _offline_reply(messages: list, reason: str, session, db: Session, user_text: str = None, server_id: int = None):
    """离线兜底：当大模型不可用时，用规则库生成一条可见的助手回复并落库。

    若命中规则的动作类型（``system_metrics`` / ``basic_patrol``），则调用离线
    采集器执行真实只读动作，将结构化结果组装进回复（前缀 ``[离线模式]``），
    并通过 ``action_data`` 事件附带结构化数据，供前端渲染动作卡片。

    关键：用户消息已由 run_chat_stream 先行 commit 落库（根治丢库），此处
    仅追加助手回复并 commit，确保刷新后不丢。

    Args:
        user_text: 本次用户实际发送的消息（优先用于规则匹配）。若不传则回退到
        会话中最近的一条 user 消息（注意会话初始可能自带一条种子 user 消息，
        因此不能简单取“最后一条 user 消息”，否则会误命中种子问候语）。
    """
    from ..utils.ai_rulebook import match_rule_with_action

    # 优先使用本次真实用户消息；缺失时再回退到会话中最近一条 user 消息
    if not user_text:
        for m in reversed(messages):
            if m.get("role") == "user":
                user_text = m.get("content", "") or ""
                break

    matched = match_rule_with_action(user_text or "", db)
    action_type = matched.get("action_type", "none")
    rule_reply = matched.get("reply", "")

    # 动作类型白名单校验：未知类型一律按 none（仅回复），避免离线引擎无对应分支而「吞掉」动作。
    _ALLOWED = ("none", "system_metrics", "basic_patrol", "execute_command")
    if action_type not in _ALLOWED:
        action_type = "none"

    action_payload = None  # 供前端渲染动作卡片的结构化数据
    if action_type == "system_metrics":
        from ..utils.system_collector import collect_system_metrics, evaluate_health
        try:
            metrics = collect_system_metrics()
            health = evaluate_health(metrics)
            lines = [rule_reply, "【已执行：系统指标采集】"]
            lines.append(f"CPU 使用率：{metrics['cpu']:.1f}%")
            lines.append(f"内存使用率：{metrics['memory']:.1f}%")
            lines.append(f"磁盘使用率：{metrics['disk']:.1f}%")
            lines.append(f"监听端口数：{len(metrics['ports'])}")
            lines.append(f"健康结论：{health['health_label']}")
            lines.append(f"原因：{health['conclusion']}")
            offline_text = "[离线模式] " + "\n".join(lines)
            action_payload = {
                "type": "system_metrics",
                "data": {
                    **metrics,
                    "health_status": health["health_status"],
                    "health_label": health["health_label"],
                    "conclusion": health["conclusion"],
                },
            }
        except Exception as e:  # noqa: BLE001
            # 采集异常时降级为仅回复，不让整条离线回复「消失」（根治「制定了规则却没回复」的观感）
            logger.warning("离线系统指标采集失败，降级为纯文本回复: %s", e)
            offline_text = f"[离线模式] {rule_reply}\n（指标采集异常：{e}）"
    elif action_type == "basic_patrol":
        from ..utils.system_collector import run_basic_patrol
        try:
            patrol = run_basic_patrol()
            lines = [rule_reply, "【已执行：基础巡检】"]
            lines.append(f"健康评分：{patrol['health_score']}（{patrol['status']}）")
            for f in patrol["findings"]:
                lines.append(f"- {f}")
            offline_text = "[离线模式] " + "\n".join(lines)
            action_payload = {"type": "basic_patrol", "data": patrol}
        except Exception as e:  # noqa: BLE001
            logger.warning("离线基础巡检失败，降级为纯文本回复: %s", e)
            offline_text = f"[离线模式] {rule_reply}\n（基础巡检异常：{e}）"
    elif action_type == "execute_command":
        from ..utils.ai_rulebook import execute_rule_command

        cmd = matched.get("command", "")
        action_payload = {"type": "execute_command", "command": cmd}
        if not cmd:
            lines = [rule_reply, "【执行命令】未配置要执行的命令，请在「规则库」为该规则填写命令内容。"]
            offline_text = "[离线模式] " + "\n".join(lines)
            action_payload["allowed"] = False
            action_payload["reason"] = "未配置命令"
        else:
            exec_result = execute_rule_command(cmd, db=db, server_id=server_id, timeout=30)
            action_payload["allowed"] = exec_result.get("allowed", False)
            action_payload["reason"] = exec_result.get("reason", "")
            action_payload["data"] = {
                "command": exec_result.get("command", cmd),
                "stdout": exec_result.get("stdout", ""),
                "stderr": exec_result.get("stderr", ""),
                "exit_code": exec_result.get("exit_code", -1),
            }
            if exec_result.get("allowed"):
                lines = [
                    rule_reply,
                    f"【已执行命令】{cmd}",
                    "STDOUT:",
                    exec_result.get("stdout", "") or "(空)",
                    "STDERR:",
                    exec_result.get("stderr", "") or "(空)",
                    f"退出码: {exec_result.get('exit_code', -1)}",
                ]
                offline_text = "[离线模式] " + "\n".join(lines)
            else:
                lines = [
                    rule_reply,
                    "【命令被安全策略拒绝执行】",
                    exec_result.get("reason", "该命令被安全策略拒绝。"),
                ]
                offline_text = "[离线模式] " + "\n".join(lines)
    else:
        offline_text = f"[离线模式] {rule_reply}"

    # 匹配诊断：离线回复尾部附上命中规则与关键词，便于排查「规则制定了却不命中」类问题。
    rule_id = matched.get("rule_id")
    keyword = matched.get("keyword")
    name = matched.get("name")
    diag_parts = []
    if rule_id is not None:
        diag_parts.append(f"命中规则 #{rule_id}")
        if name:
            diag_parts.append(f"「{name}」")
        if keyword:
            diag_parts.append(f"关键词「{keyword}」")
    if diag_parts:
        offline_text = offline_text + "\n\n[离线诊断] " + " · ".join(diag_parts)

    # 以助手消息流式返回（前端按 role=assistant 正常渲染）
    yield f"data: {json.dumps({'content': offline_text})}\n\n"

    # 附带结构化动作数据（JSON 字符串），前端可据此渲染卡片
    if action_payload is not None:
        yield f"data: {json.dumps({'action_data': json.dumps(action_payload, ensure_ascii=False, default=str)})}\n\n"

    # 兜底加固：确保 DB 中的 messages 已包含“本次用户真实消息”。
    if user_text:
        _ensure_user_message_present(messages, user_text)

    # 持久化助手回复（含 action 数据），确保刷新/重新拉取会话后消息不丢失
    assistant_msg = {"role": "assistant", "content": offline_text}
    if action_payload is not None:
        assistant_msg["action"] = action_payload
    messages.append(assistant_msg)
    session.messages = messages
    try:
        db.commit()
        logger.info("离线回复已持久化到会话 %s", getattr(session, "id", "?"))
    except Exception as e:  # noqa: BLE001
        logger.warning("离线回复持久化失败（会话 %s），尝试回滚后重试: %s",
                       getattr(session, "id", "?"), e)
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        session.messages = messages
        try:
            db.commit()
        except Exception as e2:  # noqa: BLE001
            logger.error("离线回复二次持久化仍失败（会话 %s）: %s",
                         getattr(session, "id", "?"), e2)

    yield f"data: {json.dumps({'done': True})}\n\n"


@router.post("/sessions/{session_id}/chat")
async def chat_session(session_id: int, request: Request, db: Session = Depends(get_db)):
    try:
        body = await request.json()
        user_message = body.get("message", "")
        server_id = body.get("server_id", None)
        client_msg_id = body.get("client_msg_id", "") or ""
    except Exception:  # noqa: BLE001
        user_message = ""
        server_id = None
        client_msg_id = ""

    return StreamingResponse(
        run_chat_stream(session_id, db, request, user_message, server_id, client_msg_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        }
    )

async def _generate_session_summary(session: AITroubleshootingSession, db: Session) -> str:
    """生成知识库摘要，失败时抛出异常供上层重试。"""
    client, model = await _get_openai_client(db)
    summary_messages = list(session.messages or [])
    summary_messages.append({
        "role": "user",
        "content": "请用一到两句话简要总结这个问题的根本原因以及最终的解决办法。这将作为知识库提供给未来的你参考。不要有多余的废话。"
    })
    last_err = None
    for attempt in range(3):
        try:
            resp = await client.chat.completions.create(
                model=model,
                messages=summary_messages,
                stream=False,
                max_tokens=2048
            )
            content = (resp.choices[0].message.content or "").strip()
            if content:
                return content
            last_err = "模型返回空摘要"
        except Exception as e:
            last_err = str(e)
            if attempt < 2:
                await asyncio.sleep(2 * (attempt + 1))
    raise RuntimeError(last_err or "生成摘要失败")


@router.post("/sessions/{session_id}/resolve")
async def resolve_session(session_id: int, req: ResolveRequest, db: Session = Depends(get_db)):
    session = db.query(AITroubleshootingSession).filter(AITroubleshootingSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    session.status = req.status
    
    if req.status == "resolved":
        try:
            session.summary = await _generate_session_summary(session, db)
        except Exception as e:
            session.summary = f"问题已解决，但在生成摘要时出错: {str(e)}"
            
    db.commit()
    return {"status": "ok", "summary": session.summary}


@router.post("/sessions/{session_id}/retry-summary")
async def retry_session_summary(session_id: int, db: Session = Depends(get_db)):
    """知识库摘要生成失败时，支持单独重试。"""
    session = db.query(AITroubleshootingSession).filter(AITroubleshootingSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.status != "resolved":
        raise HTTPException(status_code=400, detail="仅已解决的会话可生成知识库摘要")
    if not session.messages:
        raise HTTPException(status_code=400, detail="会话无对话内容，无法生成摘要")

    try:
        session.summary = await _generate_session_summary(session, db)
        db.commit()
        return {"status": "ok", "summary": session.summary}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"摘要重试失败: {str(e)}")
