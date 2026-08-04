from fastapi import APIRouter, Depends, HTTPException, Request, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel
from ..database import get_db
from ..models import IPBan
from ..utils.security import (
    list_bans, ban_ip, unban_ip, query_audit_logs,
    add_audit_log, get_client_ip, ai_check_malicious_ips,
)

router = APIRouter(prefix="/api/security", tags=["security"])


@router.get("/bans")
def get_bans(ip: str = "", request: Request = None):
    return {"bans": list_bans(ip)}


@router.post("/bans")
def create_ban(body: dict, request: Request):
    ip = body.get("ip", "").strip()
    reason = body.get("reason", "手动封禁")
    if not ip:
        raise HTTPException(400, "IP不能为空")
    user = getattr(request.state, "user", None)
    banned_by = user.get("username", "admin") if user else "admin"
    ban = ban_ip(ip, reason=reason, auto=False, banned_by=banned_by)
    add_audit_log(action="ban_ip", resource="security", detail=f"封禁IP {ip}: {reason}", username=banned_by, ip=get_client_ip(request))
    return {"id": ban.id, "ip": ip, "message": "IP已封禁"}


@router.delete("/bans/{ban_id}")
def delete_ban(ban_id: int, request: Request):
    user = getattr(request.state, "user", None)
    username = user.get("username", "admin") if user else "admin"
    success = unban_ip(ban_id)
    if not success:
        raise HTTPException(404, "封禁记录不存在")
    add_audit_log(action="unban_ip", resource="security", detail=f"解封IP ban_id={ban_id}", username=username, ip=get_client_ip(request))
    return {"message": "已解封"}


@router.get("/audit-logs")
def get_audit_logs(
    action: str = Query(""),
    username: str = Query(""),
    ip: str = Query(""),
    resource: str = Query(""),
    page: int = Query(1),
    page_size: int = Query(50),
):
    return query_audit_logs(action=action, username=username, ip=ip, resource=resource, page=page, page_size=page_size)


@router.get("/audit-logs/export")
def export_audit_logs(
    action: str = Query(""),
    username: str = Query(""),
    ip: str = Query(""),
    resource: str = Query(""),
):
    import json
    from fastapi.responses import Response
    data = query_audit_logs(action=action, username=username, ip=ip, resource=resource, page=1, page_size=10000)
    content = json.dumps(data["items"], ensure_ascii=False, indent=2)
    return Response(
        content=content,
        media_type="application/json",
        headers={"Content-Disposition": "attachment; filename=audit_logs.json"},
    )


@router.post("/ai-check")
async def ai_check_ips(request: Request):
    await ai_check_malicious_ips()
    return {"message": "AI检测完成"}