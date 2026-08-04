from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session
from pydantic import BaseModel
from ..database import get_db
from ..models import User, SystemSetting
from ..auth import (
    hash_password, verify_password, create_token, decode_token,
    is_token_valid, refresh_token,
)
from ..utils.security import (
    is_ip_banned, record_login_failure, clear_login_failures,
    generate_captcha, verify_captcha, needs_captcha,
    get_client_ip, add_audit_log,
)
from ..utils.crypto import decrypt_value, is_encrypted
import httpx
import urllib.parse

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    username: str
    password: str
    captcha: str | None = None


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str


@router.post("/login")
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = get_client_ip(request)

    banned, ban_reason = is_ip_banned(ip)
    if banned:
        add_audit_log(action="login_blocked", resource="auth", detail=f"被封IP尝试登录: {ban_reason}", ip=ip, status="blocked")
        raise HTTPException(403, f"IP已被封禁: {ban_reason}")

    if needs_captcha(ip):
        if not body.captcha:
            code = generate_captcha(ip)
            add_audit_log(action="login_captcha_required", resource="auth", ip=ip, status="pending")
            raise HTTPException(429, detail={"message": "需要验证码", "require_captcha": True, "captcha_hint": code})
        if not verify_captcha(ip, body.captcha):
            code = generate_captcha(ip)
            add_audit_log(action="login_captcha_failed", resource="auth", ip=ip, status="failed")
            raise HTTPException(429, detail={"message": "验证码错误", "require_captcha": True, "captcha_hint": code})

    user = db.query(User).filter(User.username == body.username).first()
    if not user or not verify_password(body.password, user.password_hash):
        count, need_captcha, should_ban = record_login_failure(ip)
        add_audit_log(
            action="login_failed", resource="auth",
            detail=f"用户名={body.username}, 第{count}次失败",
            ip=ip, status="failed",
        )
        if should_ban:
            raise HTTPException(403, "连续登录失败过多，IP已被封禁15分钟")
        if need_captcha:
            code = generate_captcha(ip)
            raise HTTPException(429, detail={"message": "用户名或密码错误，需要验证码", "require_captcha": True, "captcha_hint": code})
        raise HTTPException(401, "用户名或密码错误")

    if not user.is_active:
        raise HTTPException(403, "账户已禁用")

    clear_login_failures(ip)
    token = create_token(user.id, user.username)
    user.last_login = __import__("sqlalchemy").sql.func.now()
    db.commit()

    add_audit_log(
        action="login_success", resource="auth",
        user_id=user.id, username=user.username, ip=ip, status="success",
    )

    return {"token": token, "username": user.username, "user_id": user.id}


@router.get("/captcha")
def get_captcha(request: Request):
    ip = get_client_ip(request)
    code = generate_captcha(ip)
    return {"captcha_hint": code, "require_captcha": True}


@router.post("/logout")
def logout(request: Request):
    user = getattr(request.state, "user", None)
    if user:
        add_audit_log(action="logout", resource="auth", user_id=int(user.get("sub", 0)), username=user.get("username", ""), ip=get_client_ip(request))
    return {"message": "已退出登录"}


@router.get("/me")
def get_current_user(request: Request, db: Session = Depends(get_db)):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(401, "未登录")
    db_user = db.query(User).filter(User.id == int(user["sub"])).first()
    if not db_user:
        raise HTTPException(401, "用户不存在")
    return {
        "user_id": db_user.id,
        "username": db_user.username,
        "last_login": db_user.last_login.isoformat() if db_user.last_login else None,
    }


@router.post("/change-password")
def change_password(body: ChangePasswordRequest, request: Request, db: Session = Depends(get_db)):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(401, "未登录")
    db_user = db.query(User).filter(User.id == int(user["sub"])).first()
    if not db_user:
        raise HTTPException(401, "用户不存在")
    if not verify_password(body.old_password, db_user.password_hash):
        raise HTTPException(400, "原密码错误")
    if len(body.new_password) < 6:
        raise HTTPException(400, "新密码至少6位")
    db_user.password_hash = hash_password(body.new_password)
    db.commit()
    add_audit_log(action="change_password", resource="auth", user_id=db_user.id, username=db_user.username, ip=get_client_ip(request))
    return {"message": "密码修改成功"}


@router.get("/check")
def check_token(request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(401, "未登录")
    return {"valid": True, "username": user.get("username")}


def _get_sso_config(db: Session) -> dict:
    keys = ["sso_enabled", "sso_endpoint", "sso_client_id", "sso_client_secret", "sso_redirect_uri", "sso_logout_url"]
    config = {}
    for s in db.query(SystemSetting).filter(SystemSetting.key.in_(keys)).all():
        val = s.value
        if s.key == "sso_client_secret" and isinstance(val, str) and is_encrypted(val):
            val = decrypt_value(val)
        config[s.key] = val
    return config


def _build_redirect_uri(config: dict, request: Request = None) -> str:
    custom = config.get("sso_redirect_uri", "").strip()
    if custom:
        return custom.rstrip("/") + "/api/auth/sso/callback"
    if request:
        scheme = request.url.scheme
        host = request.headers.get("host", request.url.netloc)
        return f"{scheme}://{host}/api/auth/sso/callback"
    return "/api/auth/sso/callback"


@router.get("/sso/config")
def get_sso_public_config(db: Session = Depends(get_db)):
    config = _get_sso_config(db)
    if config.get("sso_enabled") != "true":
        return {"enabled": False}
    return {
        "enabled": True,
        "endpoint": config.get("sso_endpoint", ""),
        "client_id": config.get("sso_client_id", ""),
        "logout_url": config.get("sso_logout_url", ""),
    }


@router.get("/sso/authorize")
def sso_authorize(request: Request, db: Session = Depends(get_db)):
    config = _get_sso_config(db)
    if config.get("sso_enabled") != "true":
        raise HTTPException(400, "SSO 未启用")
    endpoint = config.get("sso_endpoint", "").rstrip("/")
    client_id = config.get("sso_client_id", "")
    if not endpoint or not client_id:
        raise HTTPException(400, "SSO 配置不完整")
    redirect_uri = _build_redirect_uri(config, request)
    params = urllib.parse.urlencode({
        "client_id": client_id,
        "response_type": "code",
        "redirect_uri": redirect_uri,
        "scope": "openid profile email",
        "state": "sso",
    })
    return RedirectResponse(url=f"{endpoint}/login/oauth/authorize?{params}")


@router.get("/sso/callback")
async def sso_callback(code: str, state: str, request: Request, db: Session = Depends(get_db)):
    try:
        config = _get_sso_config(db)
        if config.get("sso_enabled") != "true":
            raise HTTPException(400, "SSO 未启用")
        endpoint = config.get("sso_endpoint", "").rstrip("/")
        client_id = config.get("sso_client_id", "")
        client_secret = config.get("sso_client_secret", "")
        if not endpoint or not client_id or not client_secret:
            raise HTTPException(400, "SSO 配置不完整")

        redirect_uri = _build_redirect_uri(config, request)
        token_url = f"{endpoint}/api/login/oauth/access_token"
        async with httpx.AsyncClient(timeout=15) as client:
            token_resp = await client.post(token_url, json={
                "grant_type": "authorization_code",
                "client_id": client_id,
                "client_secret": client_secret,
                "code": code,
                "redirect_uri": redirect_uri,
            })
            if token_resp.status_code != 200:
                raise HTTPException(400, f"SSO Token 交换失败: {token_resp.text[:200]}")
            token_data = token_resp.json()
            access_token = token_data.get("access_token")
            if not access_token:
                raise HTTPException(400, "SSO 未返回 access_token")

            userinfo_resp = await client.get(
                f"{endpoint}/api/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if userinfo_resp.status_code != 200:
                raise HTTPException(400, f"SSO 获取用户信息失败: {userinfo_resp.text[:200]}")
            userinfo = userinfo_resp.json()

        sso_username = userinfo.get("sub") or userinfo.get("preferred_username") or userinfo.get("name", "")

        if not sso_username:
            raise HTTPException(400, "SSO 用户信息缺少用户名")

        user = db.query(User).filter(User.username == sso_username).first()
        if not user:
            import uuid as _uuid
            user = User(
                username=sso_username,
                password_hash=hash_password(_uuid.uuid4().hex[:20]),
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            add_audit_log(action="sso_user_created", resource="auth", detail=f"SSO自动创建用户: {sso_username}", username="system", status="success")

        if not user.is_active:
            raise HTTPException(403, "账户已禁用")

        token = create_token(user.id, user.username)
        add_audit_log(action="sso_login", resource="auth", user_id=user.id, username=user.username, status="success")

        frontend_url = f"/?sso_token={token}&sso_username={urllib.parse.quote(user.username)}"
        return RedirectResponse(url=frontend_url)
    except HTTPException:
        raise
    except Exception as e:
        import logging
        logging.getLogger("sso").error(f"SSO callback error: {e}", exc_info=True)
        raise HTTPException(500, f"SSO 登录失败: {str(e)}")
