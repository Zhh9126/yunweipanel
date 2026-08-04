from __future__ import annotations

import time
import random
import string
import threading
from datetime import datetime, timedelta, timezone
from ..database import SessionLocal
from ..models import IPBan, AuditLog, SystemSetting

_login_failures: dict[str, list[float]] = {}
_captcha_store: dict[str, str] = {}
_lock = threading.Lock()

DEFAULT_CAPTCHA_THRESHOLD = 3
DEFAULT_BAN_THRESHOLD = 5
DEFAULT_BAN_MINUTES = 15


def _get_setting(key: str, default) -> any:
    try:
        db = SessionLocal()
        try:
            row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
            if row and row.value is not None:
                return row.value
        finally:
            db.close()
    except Exception:
        pass
    return default


def get_captcha_threshold() -> int:
    return int(_get_setting("security_captcha_threshold", DEFAULT_CAPTCHA_THRESHOLD))


def get_ban_threshold() -> int:
    return int(_get_setting("security_ban_threshold", DEFAULT_BAN_THRESHOLD))


def get_ban_minutes() -> int:
    return int(_get_setting("security_ban_minutes", DEFAULT_BAN_MINUTES))


def is_ip_banned(ip: str) -> tuple[bool, str]:
    try:
        db = SessionLocal()
        try:
            now = datetime.now(timezone.utc)
            bans = db.query(IPBan).filter(IPBan.ip == ip).all()
            for b in bans:
                if b.expires_at and b.expires_at.replace(tzinfo=timezone.utc) < now:
                    continue
                return True, b.reason or "IP 已被封禁"
            return False, ""
        finally:
            db.close()
    except Exception:
        return False, ""


def record_login_failure(ip: str) -> tuple[int, bool, bool]:
    now = time.time()
    with _lock:
        if ip not in _login_failures:
            _login_failures[ip] = []
        _login_failures[ip] = [t for t in _login_failures[ip] if now - t < 3600]
        _login_failures[ip].append(now)
        count = len(_login_failures[ip])

    captcha_threshold = get_captcha_threshold()
    ban_threshold = get_ban_threshold()

    need_captcha = count >= captcha_threshold
    should_ban = count >= ban_threshold

    if should_ban:
        ban_ip(ip, f"连续登录失败 {count} 次，自动封禁", auto=True)

    return count, need_captcha, should_ban


def clear_login_failures(ip: str):
    with _lock:
        _login_failures.pop(ip, None)


def generate_captcha(ip: str) -> str:
    code = "".join(random.choices(string.ascii_uppercase + string.digits, k=4))
    with _lock:
        _captcha_store[ip] = code
    return code


def verify_captcha(ip: str, code: str) -> bool:
    with _lock:
        expected = _captcha_store.pop(ip, None)
    if not expected:
        return False
    return code.upper() == expected.upper()


def needs_captcha(ip: str) -> bool:
    now = time.time()
    with _lock:
        failures = _login_failures.get(ip, [])
        recent = [t for t in failures if now - t < 3600]
    return len(recent) >= get_captcha_threshold()


def ban_ip(ip: str, reason: str = "", auto: bool = False, banned_by: str = "system") -> IPBan:
    db = SessionLocal()
    try:
        ban_minutes = get_ban_minutes()
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=ban_minutes) if ban_minutes > 0 else None
        ban = IPBan(
            ip=ip, reason=reason, banned_by=banned_by,
            auto_banned=1 if auto else 0, expires_at=expires_at,
        )
        db.add(ban)
        db.commit()
        db.refresh(ban)
        return ban
    finally:
        db.close()


def unban_ip(ban_id: int) -> bool:
    db = SessionLocal()
    try:
        ban = db.query(IPBan).filter(IPBan.id == ban_id).first()
        if ban:
            db.delete(ban)
            db.commit()
            return True
        return False
    finally:
        db.close()


def list_bans(ip_filter: str = "") -> list[dict]:
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        q = db.query(IPBan)
        if ip_filter:
            q = q.filter(IPBan.ip.contains(ip_filter))
        bans = q.order_by(IPBan.created_at.desc()).limit(200).all()
        result = []
        for b in bans:
            expired = b.expires_at and b.expires_at.replace(tzinfo=timezone.utc) < now
            result.append({
                "id": b.id, "ip": b.ip, "reason": b.reason,
                "banned_by": b.banned_by, "auto_banned": bool(b.auto_banned),
                "expires_at": b.expires_at.isoformat() if b.expires_at else None,
                "expired": expired,
                "created_at": b.created_at.isoformat() if b.created_at else None,
            })
        return result
    finally:
        db.close()


_audit_buffer: list = []
_audit_buffer_lock = threading.Lock()
_AUDIT_FLUSH_SIZE = 20
_AUDIT_FLUSH_INTERVAL = 5.0
_audit_timer_started = False


def _flush_audit_buffer():
    global _audit_buffer
    with _audit_buffer_lock:
        if not _audit_buffer:
            return
        batch = _audit_buffer[:]
        _audit_buffer = []
    try:
        db = SessionLocal()
        try:
            for log_data in batch:
                db.add(AuditLog(**log_data))
            db.commit()
        finally:
            db.close()
    except Exception as e:
        import logging
        logging.getLogger("audit").error(f"审计日志刷盘失败: {e}")


def _ensure_audit_timer():
    global _audit_timer_started
    if _audit_timer_started:
        return
    with _audit_buffer_lock:
        if _audit_timer_started:
            return
        _audit_timer_started = True

    def _timer_loop():
        while True:
            time.sleep(_AUDIT_FLUSH_INTERVAL)
            _flush_audit_buffer()

    threading.Thread(target=_timer_loop, daemon=True).start()


def add_audit_log(
    action: str, resource: str = "", detail: str = "",
    user_id: int = None, username: str = "",
    ip: str = "", user_agent: str = "", status: str = "success",
):
    _ensure_audit_timer()
    log_data = dict(
        user_id=user_id, username=username, action=action,
        resource=resource, detail=detail, ip=ip,
        user_agent=user_agent, status=status,
    )
    should_flush = False
    with _audit_buffer_lock:
        _audit_buffer.append(log_data)
        if len(_audit_buffer) >= _AUDIT_FLUSH_SIZE:
            should_flush = True
    if not should_flush:
        return
    _flush_audit_buffer()


def query_audit_logs(
    action: str = "", username: str = "", ip: str = "",
    resource: str = "", page: int = 1, page_size: int = 50,
) -> dict:
    db = SessionLocal()
    try:
        q = db.query(AuditLog)
        if action:
            q = q.filter(AuditLog.action.contains(action))
        if username:
            q = q.filter(AuditLog.username.contains(username))
        if ip:
            q = q.filter(AuditLog.ip.contains(ip))
        if resource:
            q = q.filter(AuditLog.resource.contains(resource))
        total = q.count()
        rows = q.order_by(AuditLog.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
        items = []
        for r in rows:
            items.append({
                "id": r.id, "user_id": r.user_id, "username": r.username,
                "action": r.action, "resource": r.resource, "detail": r.detail,
                "ip": r.ip, "user_agent": r.user_agent, "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            })
        return {"total": total, "page": page, "page_size": page_size, "items": items}
    finally:
        db.close()


def get_client_ip(request) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    real_ip = request.headers.get("X-Real-IP", "")
    if real_ip:
        return real_ip.strip()
    if request.client:
        return request.client.host
    return "unknown"


async def ai_check_malicious_ips():
    try:
        from ..routes.ai import _get_openai_client
        db = SessionLocal()
        try:
            client, model = await _get_openai_client(db)
            if not client:
                return

            now = datetime.now(timezone.utc)
            recent_cutoff = now - timedelta(hours=1)
            recent_logs = db.query(AuditLog).filter(
                AuditLog.action == "login_failed",
                AuditLog.created_at >= recent_cutoff,
            ).all()

            if not recent_logs:
                return

            ip_failures = {}
            for log in recent_logs:
                ip_failures.setdefault(log.ip, []).append(log.created_at.isoformat() if log.created_at else "")

            suspicious = {ip: times for ip, times in ip_failures.items() if len(times) >= 3}

            if not suspicious:
                return

            existing_bans = set()
            ban_rows = db.query(IPBan).filter(IPBan.ip.in_(suspicious.keys())).all()
            for b in ban_rows:
                if not b.expires_at or b.expires_at.replace(tzinfo=timezone.utc) > now:
                    existing_bans.add(b.ip)

            to_check = {ip: times for ip, times in suspicious.items() if ip not in existing_bans}
            if not to_check:
                return

            prompt = (
                "你是安全分析专家。分析以下IP的登录失败记录，判断是否有恶意行为。\n"
                "对每个IP返回JSON: {\"ip\": \"...\", \"malicious\": true/false, \"reason\": \"...\"}\n"
                "只返回JSON数组，不要其他内容。\n\n"
                f"数据: {to_check}"
            )

            resp = await client.chat.completions.create(
                model=model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0,
            )
            content = resp.choices[0].message.content.strip()
            if content.startswith("```"):
                content = content.split("\n", 1)[-1].rsplit("```", 1)[0].strip()

            import json
            results = json.loads(content)
            for item in results:
                if item.get("malicious") and item.get("ip"):
                    ban_ip(
                        item["ip"],
                        reason=f"AI检测恶意: {item.get('reason', '')}",
                        auto=True, banned_by="ai_agent",
                    )
                    add_audit_log(
                        action="auto_ban", resource="ip",
                        detail=f"AI自动封禁IP {item['ip']}: {item.get('reason', '')}",
                        username="ai_agent", status="success",
                    )
        finally:
            db.close()
    except Exception:
        pass