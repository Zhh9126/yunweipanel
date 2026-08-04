from __future__ import annotations

import os
import re
import time
import jwt
import bcrypt
from datetime import datetime, timedelta, timezone
from fastapi import Request, HTTPException
from starlette.responses import JSONResponse

SECRET_KEY = os.environ.get("AUTH_SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("环境变量 AUTH_SECRET_KEY 未设置！请设置一个强随机字符串作为 JWT 密钥。")
ALGORITHM = "HS256"
TOKEN_EXPIRE_SECONDS = 1800


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode(), password_hash.encode())


def create_token(user_id: int, username: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "username": username,
        "iat": now.timestamp(),
        "last_activity": now.timestamp(),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM], options={"verify_sub": False})
        return payload
    except jwt.ExpiredSignatureError:
        return None
    except jwt.InvalidTokenError:
        return None


def is_token_valid(payload: dict) -> tuple[bool, str]:
    now = datetime.now(timezone.utc)
    now_ts = now.timestamp()

    iat_ts = payload.get("iat", 0)
    last_activity_ts = payload.get("last_activity", iat_ts)

    if now_ts - last_activity_ts > TOKEN_EXPIRE_SECONDS:
        return False, "登录已过期，请重新登录"

    bj_tz = timezone(timedelta(hours=8))
    now_bj = now.astimezone(bj_tz)
    iat_utc = datetime.fromtimestamp(iat_ts, tz=timezone.utc)
    iat_bj = iat_utc.astimezone(bj_tz)

    if iat_bj.date() < now_bj.date():
        return False, "跨天自动注销，请重新登录"

    return True, ""


def refresh_token(payload: dict) -> str | None:
    now_ts = datetime.now(timezone.utc).timestamp()
    last_activity_ts = payload.get("last_activity", payload.get("iat", 0))
    if now_ts - last_activity_ts > TOKEN_EXPIRE_SECONDS:
        return None
    payload["last_activity"] = now_ts
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM, headers=None)


EXCLUDE_PATHS = {
    "/api/auth/login",
    "/api/auth/captcha",
    "/api/auth/sso/authorize",
    "/api/auth/sso/callback",
    "/api/auth/sso/config",
    "/api",
    "/api/",
    "/api/servers/ws/monitor",
    "/api/servers/overview",
    "/api/servers/local/info",
}

EXCLUDE_PREFIXES = (
    "/assets/",
)

EXCLUDE_PATTERNS = [
    re.compile(r"^/api/servers/\d+/info$"),
]


async def auth_middleware(request: Request, call_next):
    path = request.url.path

    if path in EXCLUDE_PATHS:
        return await call_next(request)

    if any(path.startswith(p) for p in EXCLUDE_PREFIXES):
        return await call_next(request)

    if any(p.match(path) for p in EXCLUDE_PATTERNS):
        return await call_next(request)

    if not path.startswith("/api/"):
        return await call_next(request)

    if request.method == "OPTIONS":
        return await call_next(request)

    token = None
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:]
    elif "token" in request.query_params:
        token = request.query_params["token"]

    if not token:
        return JSONResponse(status_code=401, content={"detail": "未登录"})

    payload = decode_token(token)
    if not payload:
        import logging
        logging.getLogger("auth").warning(f"Token decode failed for path={path}")
        return JSONResponse(status_code=401, content={"detail": "登录已过期，请重新登录"})

    valid, msg = is_token_valid(payload)
    if not valid:
        import logging
        logging.getLogger("auth").warning(f"Token invalid for path={path}: {msg}, payload={payload}")
        return JSONResponse(status_code=401, content={"detail": msg})

    new_token = refresh_token(payload)
    request.state.user = payload
    request.state.new_token = new_token

    if "/exec" in path or "/terminal" in path:
        try:
            body_bytes = await request.body()
            request._body = body_bytes
        except Exception:
            pass

    response = await call_next(request)
    if new_token:
        response.headers["X-New-Token"] = new_token

    _log_api_request_async(request, payload, response)

    return response


_LOGGED_ACTIONS = {
    "post", "put", "delete", "patch",
}

_SKIP_PATHS = {
    "/api/auth/check",
    "/api/servers/ws/monitor",
    "/api/servers/overview",
    "/api/servers/local/info",
    "/api/system/settings",
    "/api/security/audit-logs",
    "/api/security/bans",
}


def _log_api_request_async(request: Request, payload: dict, response):
    try:
        from .utils.security import add_audit_log, get_client_ip
        path = request.url.path
        method = request.method.lower()

        if method not in _LOGGED_ACTIONS:
            return
        if path in _SKIP_PATHS or any(path.startswith(p) for p in _SKIP_PATHS):
            return

        resource = path.replace("/api/", "", 1)

        detail = ""
        if "/exec" in path or "/terminal" in path:
            try:
                body = getattr(request, "_body", None)
                if body:
                    import json
                    data = json.loads(body)
                    cmd = data.get("command", "")
                    if cmd:
                        detail = f"命令: {cmd[:200]}"
            except Exception:
                pass

        status_code = getattr(response, "status_code", 200)
        status = "success" if status_code < 400 else "failed"

        import threading
        threading.Thread(target=add_audit_log, kwargs=dict(
            action=method, resource=resource, detail=detail,
            user_id=int(payload.get("sub", 0)), username=payload.get("username", ""),
            ip=get_client_ip(request), status=status,
        ), daemon=True).start()
    except Exception:
        pass