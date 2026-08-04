import asyncio
import json
import os
import sys
import shlex
import threading
import time

from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import Optional
from ..database import get_db
from ..models import Service, ServicePatrol, PatrolSchedule, AITroubleshootingSession, ServerPatrol, ServerPatrolSchedule, RemoteServer
from ..utils.process_manager import process_manager, ProcessManager
from ..utils.executor import Executor, LocalExecutor, get_executor
from ..utils.timezone import bj_now, to_bj_iso
from ..routes.ai import _get_openai_client

router = APIRouter(prefix="/api/patrol", tags=["patrol"])

_patrol_thread = None


async def _run_cmd(cmd_str, timeout=30, executor: Executor = None, use_sudo: bool = True):
    ex = executor or LocalExecutor()
    result = await ex.exec_async(cmd_str, timeout=timeout, use_sudo=use_sudo)
    out = result.get("stdout", "").strip()
    if result.get("exit_code", -1) == 0:
        return out
    stderr = result.get("stderr", "").strip()
    if out:
        return out
    return f"(失败: {stderr[:200]})" if stderr else "(失败)"


async def _detect_os(executor: Executor) -> str:
    for cmd in ["uname -a", "ver", "cat /etc/os-release 2>/dev/null || sw_vers 2>/dev/null"]:
        result = await _run_cmd(cmd, timeout=10, executor=executor)
        if result and "(失败" not in result and len(result.strip()) > 3:
            return result.strip()
    return "未知系统"


async def _read_file_async(file_path: str, executor: Executor = None) -> str:
    """读取源码/配置文件内容（只读）。供 AI 的 read_source_file 工具调用。

    未定义于原实现（pgrep/历史引用），此处补齐以免 500。
    """
    ex = executor or LocalExecutor()
    try:
        if file_path.startswith("~"):
            file_path = os.path.expanduser(file_path)
        result = await ex.exec_async(f"cat {shlex.quote(file_path)}", timeout=30, use_sudo=False)
        if result.get("exit_code", -1) == 0:
            return result.get("stdout", "")
        return f"(读取失败: {result.get('stderr', '')[:300]})"
    except Exception as e:  # noqa: BLE001
        return f"(读取异常: {str(e)[:300]})"


async def _patrol_server_agent(
    server_id: int, server_name: str, executor: Executor, db: Session,
    triggered_by: str = "manual", progress_callback=None, service: Optional["Service"] = None
) -> ServerPatrol:
    try:
        client, model = await _get_openai_client(db)
    except Exception as e:
        # 离线分支：大模型不可用时，用本地采集器生成真实基础健康报告，
        # 写入 ServerPatrol（非 critical/0），不再直接 403 / 报错。
        from ..utils.system_collector import run_basic_patrol
        try:
            patrol_result = run_basic_patrol()
            findings_text = "\n".join(patrol_result["findings"])
            ai_analysis = "（离线模式）大模型不可用，已基于本机指标自动生成基础健康报告。"
            health_score = float(patrol_result["health_score"])
            status = patrol_result["status"]
        except Exception as pe:  # noqa: BLE001
            findings_text = f"离线巡检采集失败: {str(pe)}"
            ai_analysis = None
            health_score = 0.0
            status = "critical"
        patrol = ServerPatrol(
            server_id=server_id, server_name=server_name,
            status=status, health_score=health_score,
            findings=findings_text, ai_analysis=ai_analysis,
            triggered_by=triggered_by,
        )
        db.add(patrol)
        db.commit()
        db.refresh(patrol)
        return patrol

    use_agent = False

    os_info = await _detect_os(executor)
    if progress_callback:
        await progress_callback("os_detect", f"ℹ️ 系统环境: {os_info[:200]}")

    tools = [{
        "type": "function",
        "function": {
            "name": "execute_command",
            "description": "在服务器上执行命令获取系统信息。如果命令失败，请分析错误原因并尝试其他命令。Windows系统请用 powershell -NoProfile -Command \"...\" 格式。",
            "parameters": {
                "type": "object",
                "properties": {"command": {"type": "string", "description": "要执行的shell命令"}},
                "required": ["command"]
            }
        }
    }]

    if use_agent:
        access_desc = (
            "\n\n【权限】你通过远程 Agent 代理执行命令，Agent 以 root 身份运行，你拥有最高权限。"
            "所有命令直接执行即可，无需加 sudo。"
        )
        conn_mode = "Agent 代理（root 权限）"
    else:
        access_desc = "\n\n【权限】通过 SSH 执行命令，需要 root 权限的命令请加 sudo。"
        conn_mode = "SSH"

    system_prompt = f"""你是高级AIOps自主巡检Agent。你需要对服务器「{server_name}」进行全面巡检。
连接方式: {conn_mode}
{access_desc}

【系统环境】
{os_info}

【核心工作流程】
1. 使用 execute_command 工具执行命令获取系统信息
2. 必须检查以下项目：CPU使用率、内存使用率、磁盘使用率、安全状态、防火墙状态、临时文件/缓存、系统错误日志
3. **关键：如果命令执行失败，你必须分析失败原因，然后尝试其他命令！**
   - Windows: 用 powershell -NoProfile -Command "..." 格式
   - Linux: 用标准shell命令
   - 如果一种方式失败，立即换另一种
4. 每个检查项最多尝试3次不同命令，务必拿到有效数据
5. 所有命令必须只读，不能修改系统状态

【最终输出】
完成所有检查后，请输出以下JSON（不要输出其他内容）：
{{
  "findings": ["✅/⚠️/❌/ℹ️ 每条发现", ...],
  "health_score": 0-100整数,
  "auto_fixed": [{{"type": "类型", "description": "描述", "action": "已自动执行的修复"}}],
  "pending_approval": [{{"type": "类型", "severity": "warning", "description": "描述", "suggestion": "建议"}}],
  "dangerous_items": [{{"type": "类型", "severity": "dangerous", "description": "描述", "suggestion": "建议"}}],
  "ai_analysis": "整体健康评估、需关注问题、处理建议"
}}

分类规则：
- auto_fixed: 可安全自动修复的环境问题
- pending_approval: 需人工确认的操作（kill进程、修改防火墙、删文件等）
- dangerous_items: 绝不能自动执行的高风险操作
- health_score: 100=完美, 80+=健康, 50-79=警告, <50=严重"""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "请开始巡检，逐一检查各项指标。如果命令失败请换其他命令重试，务必获取到有效数据。"}
    ]

    for _step in range(25):
        try:
            resp = await client.chat.completions.create(
                model=model,
                messages=messages,
                tools=tools,
                tool_choice="auto",
                temperature=0.2,
            )
        except Exception as e:
            messages.append({"role": "user", "content": f"AI调用异常: {str(e)}，请继续。"})
            continue

        choice = resp.choices[0]
        assistant_msg = {"role": "assistant"}
        if choice.message.content:
            assistant_msg["content"] = choice.message.content
        if choice.message.tool_calls:
            assistant_msg["tool_calls"] = [{
                "id": tc.id, "type": "function",
                "function": {"name": tc.function.name, "arguments": tc.function.arguments}
            } for tc in choice.message.tool_calls]
        messages.append(assistant_msg)

        if not choice.message.tool_calls:
            break

        for tc in choice.message.tool_calls:
            if tc.function.name == "execute_command":
                try:
                    args = json.loads(tc.function.arguments)
                    cmd = args.get("command", "")
                except Exception:
                    cmd = ""

                if cmd:
                    result = await executor.exec_async(cmd, timeout=30, use_sudo=not use_agent)
                    exit_code = result.get("exit_code", -1)
                    stdout = result.get("stdout", "")[:2000]
                    stderr = result.get("stderr", "")[:500]
                    output = f"ExitCode: {exit_code}\nSTDOUT: {stdout}"
                    if stderr and exit_code != 0:
                        output += f"\nSTDERR: {stderr}"

                    if progress_callback:
                        short_cmd = cmd[:80]
                        status_icon = "✅" if exit_code == 0 else "❌"
                        await progress_callback("command", f"{status_icon} {short_cmd}")
                else:
                    output = "空命令"

                messages.append({"role": "tool", "tool_call_id": tc.id, "name": "execute_command", "content": output})

            elif tc.function.name == "read_source_file":
                try:
                    args = json.loads(tc.function.arguments)
                    file_path = args.get("file_path", "")
                except Exception:
                    file_path = ""

                if file_path:
                    content = await _read_file_async(file_path, executor=executor)
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "read_source_file", "content": content})
                else:
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "read_source_file", "content": "未指定文件路径"})
            else:
                messages.append({"role": "tool", "tool_call_id": tc.id, "name": tc.function.name, "content": "不支持的工具"})

    final_text = ""
    for msg in reversed(messages):
        if msg.get("role") == "assistant" and msg.get("content"):
            final_text = msg["content"]
            break

    findings = []
    health_score = 50
    ai_analysis = final_text
    recommendations = None

    try:
        start = final_text.find('{')
        end = final_text.rfind('}') + 1
        if start >= 0 and end > start:
            parsed = json.loads(final_text[start:end])
            findings = parsed.get("findings", [])
            health_score = parsed.get("health_score", 50)
            ai_analysis = parsed.get("ai_analysis", final_text)
            recommendations = parsed.get("recommendations")
    except Exception:
        if not findings:
            findings = ["⚠️ AI 未能输出结构化结果，请查看分析文本"]

    patrol_status = "healthy" if health_score >= 80 else ("warning" if health_score >= 50 else "critical")

    patrol = ServerPatrol(
        server_id=server_id,
        server_name=server_name,
        status=patrol_status,
        health_score=float(health_score),
        findings="\n".join(findings),
        ai_analysis=ai_analysis,
        auto_fixed=json.dumps(parsed.get("auto_fixed", [])) if (start >= 0 and end > start) else None,
        pending_approval=json.dumps(parsed.get("pending_approval", [])) if (start >= 0 and end > start) else None,
        dangerous_items=json.dumps(parsed.get("dangerous_items", [])) if (start >= 0 and end > start) else None,
        triggered_by=triggered_by,
    )
    db.add(patrol)
    db.commit()
    db.refresh(patrol)

    if patrol_status != "healthy":
        try:
            sched = db.query(ServerPatrolSchedule).filter(ServerPatrolSchedule.server_id == server_id).first()
            if sched and sched.auto_fix:
                auto_fixed_items = parsed.get("auto_fixed", []) if (start >= 0 and end > start) else []
                if auto_fixed_items:
                    patrol.auto_fixed = json.dumps(auto_fixed_items)
                    db.commit()
        except Exception as e:  # noqa: BLE001
            patrol.auto_fix_result = f"自动修复异常: {str(e)[:200]}"
            db.commit()

    # 仅当该巡检关联具体服务时才尝试沉淀知识库（服务器巡检无 service，直接跳过）
    if service is not None and patrol_status != "healthy":
        try:
            should_archive = await _ai_should_archive(patrol, service, db)
            if should_archive:
                summary = await _ai_generate_knowledge_summary(patrol, service, db)
                knowledge = AITroubleshootingSession(
                    service_id=service.id,
                    status="resolved",
                    messages=[{"role": "system", "content": f"[AI巡检自动归档] 服务 {service.name} 巡检发现问题并已处理"}],
                    summary=summary
                )
                db.add(knowledge)
                db.commit()
                patrol.auto_fix_result = (patrol.auto_fix_result or "") + "\n\n📚 已自动沉淀至该服务的运维知识库。"
                db.commit()
        except Exception:  # noqa: BLE001
            pass

    return patrol


async def _patrol_service(service: Service, db: Session, triggered_by: str = "manual", server_id: int = None) -> ServicePatrol:
    """对单个服务执行 AI 健康巡检，产出 ServicePatrol 记录。

    原实现中该函数被 patrol_loop / trigger 调用但未定义（pgrep/历史遗留），
    此处补齐为可用的服务级实现，避免 POST /api/patrol/trigger/{id} 与定时巡检 500。
    """
    sid = server_id if server_id is not None else (service.server_id or 0)
    if sid and sid > 0:
        try:
            executor = get_executor(sid, db)
        except Exception:  # noqa: BLE001
            executor = LocalExecutor()
    else:
        executor = LocalExecutor()

    try:
        client, model = await _get_openai_client(db)
    except Exception as e:  # noqa: BLE001
        # 离线分支：基础巡检生成真实报告，避免直接 critical/0
        from ..utils.system_collector import run_basic_patrol
        try:
            patrol_result = run_basic_patrol()
            findings_text = "\n".join(patrol_result["findings"])
            ai_analysis = "（离线模式）大模型不可用，已基于本机指标生成基础健康报告。"
            health_score = float(patrol_result["health_score"])
            status = patrol_result["status"]
        except Exception as pe:  # noqa: BLE001
            findings_text = f"离线巡检采集失败: {str(pe)}"
            ai_analysis = None
            health_score = 0.0
            status = "critical"
        patrol = ServicePatrol(
            service_id=service.id,
            status=status, health_score=health_score,
            findings=findings_text,
            ai_analysis=ai_analysis,
            triggered_by=triggered_by,
        )
        db.add(patrol)
        db.commit()
        db.refresh(patrol)
        return patrol

    os_info = await _detect_os(executor)
    env_mode = "docker" if (service.install_mode or "").lower() == "docker" else "source"
    env_instruction = (
        "【重要提示】该服务基于 Docker 容器部署，请使用 docker ps / docker logs / docker inspect 等命令。"
        if env_mode == "docker" else
        "【提示】该服务基于常规宿主机环境部署（systemd），请使用 systemctl 等命令。"
    )

    tools = [
        {
            "type": "function",
            "function": {
                "name": "execute_command",
                "description": "在服务器上执行命令获取服务运行信息（只读为主）。",
                "parameters": {"type": "object", "properties": {"command": {"type": "string"}}, "required": ["command"]}
            }
        },
        {
            "type": "function",
            "function": {
                "name": "read_source_file",
                "description": "读取源码文件内容用于定位代码问题（仅读取，不修改）。",
                "parameters": {"type": "object", "properties": {"file_path": {"type": "string"}}, "required": ["file_path"]}
            }
        },
    ]

    system_prompt = f"""你是高级AIOps服务巡检Agent。需要对服务「{service.name}」进行健康巡检。
部署路径: {service.deploy_path}
启动命令: {service.start_command}
运行模式: {env_mode}
{env_instruction}

请检查：服务进程状态、端口监听、日志错误、资源占用（CPU/内存）、依赖完整性。
所有命令只读，不要修改业务源码。

完成检查后输出JSON（不要输出其他内容）：
{{
  "findings": ["✅/⚠️/❌/ℹ️ 每条发现"],
  "health_score": 0-100整数,
  "recommendations": "处理建议文本",
  "ai_analysis": "整体健康评估"
}}"""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "请开始巡检该服务，获取运行状态与日志，定位潜在问题。"}
    ]

    for _step in range(20):
        try:
            resp = await client.chat.completions.create(
                model=model, messages=messages, tools=tools, tool_choice="auto", temperature=0.2
            )
        except Exception as e:  # noqa: BLE001
            messages.append({"role": "user", "content": f"AI调用异常: {str(e)}，请继续。"})
            continue

        choice = resp.choices[0]
        assistant_msg = {"role": "assistant"}
        if choice.message.content:
            assistant_msg["content"] = choice.message.content
        if choice.message.tool_calls:
            assistant_msg["tool_calls"] = [{
                "id": tc.id, "type": "function",
                "function": {"name": tc.function.name, "arguments": tc.function.arguments}
            } for tc in choice.message.tool_calls]
        messages.append(assistant_msg)

        if not choice.message.tool_calls:
            break

        for tc in choice.message.tool_calls:
            if tc.function.name == "execute_command":
                try:
                    args = json.loads(tc.function.arguments)
                    cmd = args.get("command", "")
                except Exception:  # noqa: BLE001
                    cmd = ""
                if cmd:
                    result = await executor.exec_async(cmd, timeout=30, use_sudo=False)
                    output = f"ExitCode: {result.get('exit_code', -1)}\nSTDOUT: {result.get('stdout', '')[:2000]}"
                    if result.get("stderr", "") and result.get("exit_code", -1) != 0:
                        output += f"\nSTDERR: {result.get('stderr', '')[:500]}"
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "execute_command", "content": output})
                else:
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "execute_command", "content": "空命令"})
            elif tc.function.name == "read_source_file":
                try:
                    args = json.loads(tc.function.arguments)
                    fp = args.get("file_path", "")
                except Exception:  # noqa: BLE001
                    fp = ""
                if fp:
                    content = await _read_file_async(fp, executor=executor)
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "read_source_file", "content": content})
                else:
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "read_source_file", "content": "未指定文件路径"})
            else:
                messages.append({"role": "tool", "tool_call_id": tc.id, "name": tc.function.name, "content": "不支持的工具"})

    final_text = ""
    for msg in reversed(messages):
        if msg.get("role") == "assistant" and msg.get("content"):
            final_text = msg["content"]
            break

    findings = []
    health_score = 50
    ai_analysis = final_text
    recommendations = None
    try:
        start = final_text.find('{')
        end = final_text.rfind('}') + 1
        if start >= 0 and end > start:
            parsed = json.loads(final_text[start:end])
            findings = parsed.get("findings", [])
            health_score = parsed.get("health_score", 50)
            ai_analysis = parsed.get("ai_analysis", final_text)
            recommendations = parsed.get("recommendations")
    except Exception:  # noqa: BLE001
        if not findings:
            findings = ["⚠️ AI 未能输出结构化结果，请查看分析文本"]

    patrol_status = "healthy" if health_score >= 80 else ("warning" if health_score >= 50 else "critical")

    patrol = ServicePatrol(
        service_id=service.id,
        status=patrol_status,
        health_score=float(health_score),
        findings="\n".join(findings),
        ai_analysis=ai_analysis,
        recommendations=recommendations,
        triggered_by=triggered_by,
    )
    db.add(patrol)
    db.commit()
    db.refresh(patrol)

    # 自动修复（若调度开启）
    try:
        sched = db.query(PatrolSchedule).filter(PatrolSchedule.service_id == service.id).first()
        if sched and sched.auto_fix and patrol_status != "healthy":
            fix_result = await _auto_fix_service(service, patrol, db, server_id=sid)
            patrol.auto_fix_result = fix_result
            patrol.auto_fix_status = "done"
            db.commit()
    except Exception as e:  # noqa: BLE001
        patrol.auto_fix_status = "error"
        patrol.auto_fix_result = f"自动修复异常: {str(e)[:200]}"
        db.commit()

    return patrol


async def _ai_should_archive(patrol: ServicePatrol, service: Service, db: Session) -> bool:
    try:
        client, model = await _get_openai_client(db)
    except Exception:
        return False

    prompt = f"""你是AIOps知识管理专家。请判断以下巡检发现是否值得沉淀为该服务的运维知识库条目。

判断标准：
1. 值得沉淀：发现了有价值的故障模式、环境依赖问题、配置陷阱、代码缺陷模式等，未来可能再次遇到
2. 不值得沉淀：偶发的临时问题（如一次性网络抖动）、信息量不足无法形成经验、重复已知知识

【服务】{service.name} ({service.install_mode})
【巡检状态】{patrol.status}，评分 {patrol.health_score}
【发现】
{patrol.findings}

【AI 分析】
{patrol.ai_analysis or '无'}

【修复结果】
{patrol.auto_fix_result or '未执行修复'}

请只回答 "yes" 或 "no"。"""

    try:
        resp = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0,
            max_tokens=5
        )
        answer = resp.choices[0].message.content.strip().lower()
        return answer.startswith("yes") or answer == "是"
    except Exception:
        return False


async def _ai_generate_knowledge_summary(patrol: ServicePatrol, service: Service, db: Session) -> str:
    try:
        client, model = await _get_openai_client(db)
    except Exception:
        return f"[巡检] {service.name}: {patrol.status} (评分{patrol.health_score:.0f})"

    prompt = f"""请为以下巡检发现生成一条简洁的知识库摘要（一句话，不超过100字），要求：
- 包含服务名、问题类型、关键原因、解决方式
- 格式示例："[巡检] 服务名 - 问题描述 - 解决方式"

【服务】{service.name}
【状态】{patrol.status}，评分 {patrol.health_score:.0f}
【发现】{patrol.findings}
【分析】{patrol.ai_analysis or '无'}
【修复】{patrol.auto_fix_result or '未修复'}

只输出摘要，不要其他内容。"""

    try:
        resp = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=150
        )
        return resp.choices[0].message.content.strip()
    except Exception:
        return f"[巡检] {service.name}: {patrol.status} (评分{patrol.health_score:.0f})"


async def _auto_fix_service(service: Service, patrol: ServicePatrol, db: Session, server_id: int = None) -> str:
    try:
        client, model = await _get_openai_client(db)
    except Exception as e:
        return f"AI 不可用: {str(e)}"

    executor = get_executor(server_id, db) if server_id else LocalExecutor()

    use_agent = False

    tools = [{
        "type": "function",
        "function": {
            "name": "execute_command",
            "description": "在服务器上执行shell命令来修复环境问题（如重启服务、安装依赖、清理磁盘等）。",
            "parameters": {
                "type": "object",
                "properties": {"command": {"type": "string", "description": "要执行的修复命令"}},
                "required": ["command"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "read_source_file",
            "description": "读取源码文件内容，用于定位代码问题。仅读取，不修改。",
            "parameters": {
                "type": "object",
                "properties": {"file_path": {"type": "string", "description": "要读取的源码文件绝对路径"}},
                "required": ["file_path"]
            }
        }
    }]

    system_prompt = f"""你是高级AIOps巡检修复专家。服务 {service.name} 巡检发现了问题，你需要判断问题类型并采取对应策略。

【服务信息】
- 名称: {service.name}
- 部署路径: {service.deploy_path}
- 启动命令: {service.start_command}
- 运行模式: {service.install_mode}

【巡检发现】
{patrol.findings}

【AI 分析】
{patrol.ai_analysis or '无'}

【修复建议】
{patrol.recommendations or '无'}

【最近日志】
{(patrol.log_snapshot or '')[-2000:]}

【⚠️ 核心规则 - 必须严格遵守】
你必须首先判断问题属于"环境问题"还是"代码问题"：

1. **环境问题**（可以自动修复）：
   - 服务进程挂掉、端口冲突、磁盘不足、依赖缺失、权限错误、配置文件路径错误
   - 内存溢出导致进程被杀、systemd 配置问题
   - 对于环境问题，你可以使用 `execute_command` 执行修复命令

2. **代码问题**（只记录和建议，绝对不能修改源码）：
   - 源码中的语法错误、逻辑错误、空指针异常、类型错误
   - API 接口返回错误码、业务逻辑异常
   - 数据库查询错误、SQL 注入等
   - 内存泄漏（代码层面的）
   - 对于代码问题，你**绝对不能**使用 `execute_command` 去修改 .py/.js/.go/.java 等源码文件
   - 你应该使用 `read_source_file` 读取相关源码，定位具体哪一行/哪段代码有问题
   - 然后给出：问题文件路径、行号范围、问题原因、建议的修复代码段（用 Markdown 代码块包裹）

3. **混合问题**：如果同时存在环境和代码问题，先修复环境问题，再记录代码问题

4. 所有命令必须加上 `cd {service.deploy_path} && ` 前缀
5. 绝对不要删除业务数据
6. 最多执行10步操作
7. 最后用中文总结：哪些问题已自动修复，哪些是代码问题仅记录了建议
"""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "请根据巡检发现处理问题。先判断问题类型，环境问题直接修复，代码问题只记录和建议。"}
    ]

    fix_log = []
    for _step in range(10):
        try:
            resp = await client.chat.completions.create(
                model=model,
                messages=messages,
                tools=tools,
                tool_choice="auto",
                temperature=0.2
            )
        except Exception as e:
            fix_log.append(f"AI 调用失败: {str(e)}")
            break

        choice = resp.choices[0]
        assistant_msg = {"role": "assistant"}
        if choice.message.content:
            assistant_msg["content"] = choice.message.content
        if choice.message.tool_calls:
            assistant_msg["tool_calls"] = [{
                "id": tc.id, "type": "function",
                "function": {"name": tc.function.name, "arguments": tc.function.arguments}
            } for tc in choice.message.tool_calls]
        messages.append(assistant_msg)

        if not choice.message.tool_calls:
            if choice.message.content:
                fix_log.append(f"📝 AI 总结:\n{choice.message.content}")
            break

        for tc in choice.message.tool_calls:
            if tc.function.name == "execute_command":
                try:
                    args = json.loads(tc.function.arguments)
                    cmd = args.get("command", "")
                except Exception:
                    cmd = ""

                if cmd:
                    fix_log.append(f"🔧 执行: {cmd}")
                    try:
                        result = await executor.exec_async(cmd, timeout=60, use_sudo=not use_agent)
                        output = f"STDOUT: {result['stdout'][:500]}\nCode: {result['exit_code']}"
                    except Exception as e:
                        output = f"执行出错: {str(e)}"
                    fix_log.append(f"📋 结果: {output[:300]}")
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "execute_command", "content": output})
                else:
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "execute_command", "content": "空命令"})

            elif tc.function.name == "read_source_file":
                try:
                    args = json.loads(tc.function.arguments)
                    file_path = args.get("file_path", "")
                except Exception:
                    file_path = ""

                if file_path:
                    fix_log.append(f"📖 读取源码: {file_path}")
                    content = await _read_file_async(file_path, executor=executor)
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "read_source_file", "content": content})
                else:
                    messages.append({"role": "tool", "tool_call_id": tc.id, "name": "read_source_file", "content": "未指定文件路径"})
            else:
                messages.append({"role": "tool", "tool_call_id": tc.id, "name": tc.function.name, "content": "不支持的工具"})

    try:
        pm = ProcessManager(executor=executor)
        # 关键修复：get_status 内部多次同步阻塞 SSH 探测（journalctl/systemctl 等），
        # 落到默认线程池执行，避免不可达主机在 HTTP 事件循环内冻住请求。
        new_status = await asyncio.to_thread(
            pm.get_status,
            service.name, service.pid,
            systemd_unit=service.systemd_unit,
            deploy_path=service.deploy_path,
            install_mode=service.install_mode,
        )
        fix_log.append(f"📊 修复后服务状态: {new_status}")
        if new_status == "running":
            service.status = "running"
            db.commit()
    except Exception:
        pass

    return "\n".join(fix_log)


async def patrol_loop():
    import logging
    logger = logging.getLogger("patrol")
    while True:
        try:
            from ..database import SessionLocal
            db = SessionLocal()
            try:
                now = bj_now()
                now_naive = now.replace(tzinfo=None)

                schedules = db.query(PatrolSchedule).filter(PatrolSchedule.enabled == 1).all()
                for sched in schedules:
                    next_run = sched.next_run_at
                    if next_run:
                        if next_run.tzinfo is not None:
                            next_run = next_run.replace(tzinfo=None)
                        if now_naive >= next_run:
                            service = db.query(Service).filter(Service.id == sched.service_id).first()
                            if service:
                                try:
                                    await _patrol_service(service, db, triggered_by="schedule")
                                    logger.info(f"服务巡检完成: {service.name}")
                                except Exception as e:
                                    logger.error(f"服务巡检异常: {service.name} - {e}")
                            sched.last_run_at = now_naive
                            sched.next_run_at = now_naive + timedelta(hours=sched.interval_hours)
                            db.commit()

                server_schedules = db.query(ServerPatrolSchedule).filter(ServerPatrolSchedule.enabled == 1).all()
                for ssched in server_schedules:
                    next_run = ssched.next_run_at
                    if next_run:
                        if next_run.tzinfo is not None:
                            next_run = next_run.replace(tzinfo=None)
                        if now_naive >= next_run:
                            try:
                                sid = ssched.server_id
                                if sid == 0:
                                    executor = LocalExecutor()
                                    sname = "本机"
                                else:
                                    srv = db.query(RemoteServer).filter(RemoteServer.id == sid).first()
                                    if not srv:
                                        continue
                                    executor = get_executor(sid, db)
                                    sname = srv.name
                                patrol = await _patrol_server(sid, sname, executor, db, triggered_by="schedule")
                                logger.info(f"服务器巡检完成: {sname} 评分={patrol.health_score}")

                                if ssched.auto_fix and patrol.pending_approval:
                                    try:
                                        pending = json.loads(patrol.pending_approval) if patrol.pending_approval else []
                                        if pending:
                                            prompt = f"服务器「{sname}」定时巡检发现以下问题，请自动处理：\n\n"
                                            for item in pending:
                                                prompt += f"【{item.get('type')}】{item.get('description')}\n建议: {item.get('suggestion')}\n\n"
                                            prompt += "请逐一处理，危险操作先说明风险。"
                                            session = AITroubleshootingSession(service_id=0, messages=[
                                                {"role": "system", "content": f"你是服务器运维专家，正在自动处理「{sname}」的巡检问题。"},
                                                {"role": "user", "content": prompt}
                                            ], status="active")
                                            db.add(session)
                                            logger.info(f"服务器巡检自动排障会话已创建: {sname}")
                                    except Exception as e:
                                        logger.error(f"服务器巡检自动排障失败: {e}")

                            except Exception as e:
                                logger.error(f"服务器巡检异常: server_id={ssched.server_id} - {e}")
                            ssched.last_run_at = now_naive
                            ssched.next_run_at = now_naive + timedelta(hours=ssched.interval_hours)
                            db.commit()
            finally:
                db.close()
        except Exception as e:
            logger.error(f"巡检循环异常: {e}")
        await asyncio.sleep(60)


def _run_patrol_loop_in_thread():
    """在独立守护线程中运行巡检循环，与 uvicorn 的 HTTP 事件循环完全隔离。

    即便 SSH 探测阻塞（如不可达主机 192.168.220.150 连接超时、banner 协商缓慢），
    也只卡住本线程，绝不影响 HTTP 请求处理（事件循环保持响应）。
    含自愈：若循环因意外异常退出，2 秒后自动重建事件循环并重启。
    """
    import logging
    logger = logging.getLogger("patrol")
    while True:
        try:
            asyncio.run(patrol_loop())
        except Exception as e:  # noqa: BLE001
            logger.error(f"巡检循环异常退出，2 秒后自愈重启: {e}")
            time.sleep(2)


def start_patrol_scheduler():
    """启动定时巡检调度器。

    采用独立守护线程（而非 uvicorn 事件循环中的 task），确保 SSH/AI/DB 等
    阻塞操作不会冻结 HTTP 事件循环，避免服务“假死/真死”。
    """
    global _patrol_thread
    if _patrol_thread is None or not _patrol_thread.is_alive():
        _patrol_thread = threading.Thread(
            target=_run_patrol_loop_in_thread,
            name="patrol-scheduler",
            daemon=True,
        )
        _patrol_thread.start()


@router.get("/results")
def list_patrol_results(
    service_id: Optional[int] = Query(None),
    limit: int = Query(20),
    db: Session = Depends(get_db)
):
    q = db.query(ServicePatrol)
    if service_id:
        q = q.filter(ServicePatrol.service_id == service_id)
    return q.order_by(ServicePatrol.created_at.desc()).limit(limit).all()


@router.get("/results/{patrol_id}")
def get_patrol_result(patrol_id: int, db: Session = Depends(get_db)):
    p = db.query(ServicePatrol).filter(ServicePatrol.id == patrol_id).first()
    if not p:
        raise HTTPException(404, "巡检记录不存在")
    return p


@router.post("/trigger/{service_id}")
async def trigger_patrol(service_id: int, server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(404, "服务不存在")
    result = await _patrol_service(service, db, triggered_by="manual", server_id=server_id)
    return result


# ===== 服务器巡检 =====

async def _patrol_server(server_id: int, server_name: str, executor: Executor, db: Session, triggered_by: str = "manual") -> ServerPatrol:
    return await _patrol_server_agent(server_id, server_name, executor, db, triggered_by=triggered_by)


@router.get("/server/list")
async def list_servers_for_patrol(db: Session = Depends(get_db)):
    import psutil
    result = []
    local_info = {
        "server_id": 0, "name": "本机", "host": "localhost", "status": "online",
        "cpu_percent": psutil.cpu_percent(interval=0.3),
        "mem_percent": psutil.virtual_memory().percent,
    }
    local_sched = db.query(ServerPatrolSchedule).filter(ServerPatrolSchedule.server_id == 0).first()
    if local_sched:
        local_info["schedule"] = {"id": local_sched.id, "enabled": bool(local_sched.enabled), "auto_fix": bool(local_sched.auto_fix), "interval_hours": local_sched.interval_hours, "next_run_at": to_bj_iso(local_sched.next_run_at) if local_sched.next_run_at else None}
    result.append(local_info)

    for s in db.query(RemoteServer).all():
        entry = {"server_id": s.id, "name": s.name, "host": s.host, "status": s.status}
        rsched = db.query(ServerPatrolSchedule).filter(ServerPatrolSchedule.server_id == s.id).first()
        if rsched:
            entry["schedule"] = {"id": rsched.id, "enabled": bool(rsched.enabled), "auto_fix": bool(rsched.auto_fix), "interval_hours": rsched.interval_hours, "next_run_at": to_bj_iso(rsched.next_run_at) if rsched.next_run_at else None}
        result.append(entry)
    return result


@router.post("/server/trigger")
async def trigger_server_patrol(
    server_id: int = Query(0, description="0=本机, >0=远程服务器ID"),
    db: Session = Depends(get_db)
):
    if server_id == 0:
        executor = LocalExecutor()
        server_name = "本机"
    else:
        server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
        if not server:
            raise HTTPException(404, "服务器不存在")
        executor = get_executor(server_id, db)
        server_name = server.name

    patrol = await _patrol_server(server_id, server_name, executor, db)
    return {
        "id": patrol.id,
        "server_id": patrol.server_id,
        "server_name": patrol.server_name,
        "status": patrol.status,
        "health_score": patrol.health_score,
        "findings": patrol.findings,
        "ai_analysis": patrol.ai_analysis,
        "auto_fixed": json.loads(patrol.auto_fixed) if patrol.auto_fixed else [],
        "pending_approval": json.loads(patrol.pending_approval) if patrol.pending_approval else [],
        "dangerous_items": json.loads(patrol.dangerous_items) if patrol.dangerous_items else [],
        "created_at": to_bj_iso(patrol.created_at) if patrol.created_at else None,
    }


@router.get("/server/trigger/stream")
async def trigger_server_patrol_stream(
    server_id: int = Query(0, description="0=本机, >0=远程服务器ID"),
    db: Session = Depends(get_db)
):
    if server_id == 0:
        executor = LocalExecutor()
        server_name = "本机"
    else:
        server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
        if not server:
            raise HTTPException(404, "服务器不存在")
        executor = get_executor(server_id, db)
        server_name = server.name

    async def event_generator():
        import asyncio as _asyncio
        queue = _asyncio.Queue()

        def sse(event: str, data: dict):
            return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

        yield sse("start", {"server_id": server_id, "server_name": server_name})

        async def progress_callback(step, text):
            await queue.put(("finding", {"step": step, "findings": text}))

        async def run_patrol():
            patrol = await _patrol_server_agent(
                server_id, server_name, executor, db,
                triggered_by="manual", progress_callback=progress_callback
            )
            await queue.put(("complete", {
                "id": patrol.id,
                "server_id": patrol.server_id,
                "server_name": patrol.server_name,
                "status": patrol.status,
                "health_score": patrol.health_score,
                "findings": patrol.findings,
                "ai_analysis": patrol.ai_analysis,
                "auto_fixed": json.loads(patrol.auto_fixed) if patrol.auto_fixed else [],
                "pending_approval": json.loads(patrol.pending_approval) if patrol.pending_approval else [],
                "dangerous_items": json.loads(patrol.dangerous_items) if patrol.dangerous_items else [],
                "created_at": to_bj_iso(patrol.created_at) if patrol.created_at else None,
            }))

        task = _asyncio.create_task(run_patrol())

        while True:
            try:
                event_type, data = await _asyncio.wait_for(queue.get(), timeout=180)
                yield sse(event_type, data)
                if event_type == "complete":
                    break
            except _asyncio.TimeoutError:
                yield sse("progress", {"step": "heartbeat", "label": "巡检进行中..."})

        await task

    return StreamingResponse(event_generator(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/server/results")
async def get_server_patrol_results(
    server_id: int = Query(None),
    limit: int = Query(20),
    db: Session = Depends(get_db)
):
    q = db.query(ServerPatrol).order_by(ServerPatrol.id.desc())
    if server_id is not None:
        q = q.filter(ServerPatrol.server_id == server_id)
    results = q.limit(limit).all()
    return [{
        "id": r.id,
        "server_id": r.server_id,
        "server_name": r.server_name,
        "status": r.status,
        "health_score": r.health_score,
        "findings": r.findings,
        "ai_analysis": r.ai_analysis,
        "auto_fixed": json.loads(r.auto_fixed) if r.auto_fixed else [],
        "pending_approval": json.loads(r.pending_approval) if r.pending_approval else [],
        "dangerous_items": json.loads(r.dangerous_items) if r.dangerous_items else [],
        "created_at": to_bj_iso(r.created_at) if r.created_at else None,
    } for r in results]


@router.post("/server/{patrol_id}/approve")
async def approve_server_patrol(patrol_id: int, db: Session = Depends(get_db)):
    patrol = db.query(ServerPatrol).filter(ServerPatrol.id == patrol_id).first()
    if not patrol:
        raise HTTPException(404, "巡检记录不存在")

    pending = json.loads(patrol.pending_approval) if patrol.pending_approval else []
    if not pending:
        return {"message": "没有待审核项", "session_id": None}

    server_id = patrol.server_id
    server_name = patrol.server_name

    try:
        from ..routes.servers import _remote_ai_sessions, _exec_sync
    except ImportError:
        _remote_ai_sessions = {}
        _exec_sync = None

    if server_id == 0:
        prompt_prefix = f"本机服务器巡检发现以下问题需要处理：\n\n"
    else:
        server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
        prompt_prefix = f"远程服务器「{server_name}」巡检发现以下问题需要处理：\n\n"

    for item in pending:
        prompt_prefix += f"【{item.get('type', '未知')}】(严重度: {item.get('severity', 'unknown')})\n"
        prompt_prefix += f"描述: {item.get('description', '')}\n"
        prompt_prefix += f"建议: {item.get('suggestion', '')}\n\n"

    prompt_prefix += "请逐一处理以上问题。对于危险操作（如 kill 进程、删除文件、修改防火墙规则），请先说明操作内容和风险，等待确认后再执行。"

    session = AITroubleshootingSession(
        service_id=0,
        messages=[
            {"role": "system", "content": f"你是服务器运维专家，正在处理服务器「{server_name}」的巡检问题。执行命令时请谨慎，危险操作需先说明风险。"},
            {"role": "user", "content": prompt_prefix}
        ],
        status="active"
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    return {"message": "已创建 AI 排障会话", "session_id": session.id, "server_id": server_id}


@router.get("/server/schedules")
def list_server_schedules(server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    q = db.query(ServerPatrolSchedule)
    if server_id is not None:
        q = q.filter(ServerPatrolSchedule.server_id == server_id)
    return q.all()


@router.post("/server/schedules")
def create_or_update_server_schedule(
    server_id: int = Query(0),
    interval_hours: int = Query(168),
    enabled: bool = Query(True),
    auto_fix: bool = Query(False),
    db: Session = Depends(get_db)
):
    sched = db.query(ServerPatrolSchedule).filter(ServerPatrolSchedule.server_id == server_id).first()
    now = bj_now().replace(tzinfo=None)
    if sched:
        sched.interval_hours = interval_hours
        sched.enabled = 1 if enabled else 0
        sched.auto_fix = 1 if auto_fix else 0
        sched.next_run_at = now + timedelta(minutes=1)
    else:
        sched = ServerPatrolSchedule(
            server_id=server_id,
            interval_hours=interval_hours,
            enabled=1 if enabled else 0,
            auto_fix=1 if auto_fix else 0,
            next_run_at=now + timedelta(minutes=1)
        )
        db.add(sched)
    db.commit()
    db.refresh(sched)
    return sched


@router.delete("/server/schedules/{schedule_id}")
def delete_server_schedule(schedule_id: int, db: Session = Depends(get_db)):
    sched = db.query(ServerPatrolSchedule).filter(ServerPatrolSchedule.id == schedule_id).first()
    if not sched:
        raise HTTPException(404, "调度不存在")
    db.delete(sched)
    db.commit()
    return {"status": "ok"}


@router.get("/schedules")
def list_schedules(service_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    q = db.query(PatrolSchedule)
    if service_id:
        q = q.filter(PatrolSchedule.service_id == service_id)
    return q.all()


@router.post("/schedules")
def create_or_update_schedule(
    service_id: int,
    interval_hours: int = Query(168),
    enabled: bool = Query(True),
    auto_fix: bool = Query(False),
    db: Session = Depends(get_db)
):
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(404, "服务不存在")

    sched = db.query(PatrolSchedule).filter(PatrolSchedule.service_id == service_id).first()
    now = bj_now().replace(tzinfo=None)
    if sched:
        sched.interval_hours = interval_hours
        sched.enabled = 1 if enabled else 0
        sched.auto_fix = 1 if auto_fix else 0
        sched.next_run_at = now + timedelta(minutes=1)
        sched.updated_at = now
    else:
        sched = PatrolSchedule(
            service_id=service_id,
            interval_hours=interval_hours,
            enabled=1 if enabled else 0,
            auto_fix=1 if auto_fix else 0,
            next_run_at=now + timedelta(minutes=1)
        )
        db.add(sched)
    db.commit()
    db.refresh(sched)
    return sched


@router.delete("/schedules/{schedule_id}")
def delete_schedule(schedule_id: int, db: Session = Depends(get_db)):
    sched = db.query(PatrolSchedule).filter(PatrolSchedule.id == schedule_id).first()
    if not sched:
        raise HTTPException(404, "调度不存在")
    db.delete(sched)
    db.commit()
    return {"status": "ok"}


@router.get("/dashboard")
def patrol_dashboard(db: Session = Depends(get_db)):
    services = db.query(Service).all()
    result = []
    for svc in services:
        latest = db.query(ServicePatrol).filter(ServicePatrol.service_id == svc.id).order_by(ServicePatrol.created_at.desc()).first()
        sched = db.query(PatrolSchedule).filter(PatrolSchedule.service_id == svc.id).first()
        result.append({
            "service_id": svc.id,
            "service_name": svc.name,
            "service_status": svc.status,
            "latest_patrol": {
                "id": latest.id,
                "status": latest.status,
                "health_score": latest.health_score,
                "created_at": to_bj_iso(latest.created_at) if latest.created_at else None,
                "findings": latest.findings,
                "ai_analysis": latest.ai_analysis,
                "recommendations": latest.recommendations,
                "auto_fix_status": latest.auto_fix_status,
                "auto_fix_result": latest.auto_fix_result,
            } if latest else None,
            "schedule": {
                "id": sched.id,
                "enabled": bool(sched.enabled),
                "auto_fix": bool(sched.auto_fix),
                "interval_hours": sched.interval_hours,
                "last_run_at": to_bj_iso(sched.last_run_at) if sched.last_run_at else None,
                "next_run_at": to_bj_iso(sched.next_run_at) if sched.next_run_at else None,
            } if sched else None
        })
    return result