"""AI 离线规则库 CRUD API（prefix: /api/ai）。

提供规则的增删改查，供前端「规则库」页面使用。鉴权沿用项目全局
auth_middleware（请求需带 Bearer token）；同时提供 get_current_user 依赖做
二次保险（未登录直接 401）。

动作枚举（action_type）取值：
- ``none``：仅返回规则回复文本。
- ``system_metrics``：命中后调用 collect_system_metrics() 采集本机指标。
- ``basic_patrol``：命中后调用 run_basic_patrol() 生成基础健康报告。
- ``execute_command``：命中后由后端（本地或远程）执行 rule.command 指定的 shell 命令，
  执行前经安全校验拒绝危险命令（rm -rf /、mkfs、dd 写设备等），结果回写回复文本。
"""
from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Rule

router = APIRouter(prefix="/api/ai", tags=["AI Rules"])

# 允许的 action_type 取值集合（含 execute_command）。
ALLOWED_ACTION_TYPES = ("none", "system_metrics", "basic_patrol", "execute_command")


# --------------------------------------------------------------------------- #
# 鉴权依赖（与全局中间件互补）
# --------------------------------------------------------------------------- #
def get_current_user(request: Request):
    """从全局 auth_middleware 注入的 request.state.user 取当前用户，缺失则 401。"""
    user = getattr(request.state, "user", None)
    if not user:
        raise HTTPException(status_code=401, detail="未登录")
    return user


# --------------------------------------------------------------------------- #
# 请求体
# --------------------------------------------------------------------------- #
class RuleCreate(BaseModel):
    name: str
    keywords: List[str] = []
    enabled: bool = True
    reply: str = ""
    action_type: str = "none"
    # 执行命令动作所需的 shell 命令（action_type='execute_command' 时使用）
    command: Optional[str] = None


class RuleUpdate(BaseModel):
    name: Optional[str] = None
    keywords: Optional[List[str]] = None
    enabled: Optional[bool] = None
    reply: Optional[str] = None
    action_type: Optional[str] = None
    # 执行命令动作所需的 shell 命令（可选，仅 execute_command 有意义）
    command: Optional[str] = None


# --------------------------------------------------------------------------- #
# 序列化
# --------------------------------------------------------------------------- #
def _serialize(rule: Rule) -> dict:
    keywords = rule.keywords
    if not isinstance(keywords, list):
        keywords = []
    return {
        "id": rule.id,
        "name": rule.name,
        "keywords": keywords,
        "enabled": bool(rule.enabled),
        "reply": rule.reply or "",
        "action_type": rule.action_type or "none",
        "command": rule.command or "",
        "created_at": rule.created_at.isoformat() if rule.created_at else None,
        "updated_at": rule.updated_at.isoformat() if rule.updated_at else None,
    }


# --------------------------------------------------------------------------- #
# CRUD
# --------------------------------------------------------------------------- #
@router.get("/rules")
def list_rules(db: Session = Depends(get_db), _: dict = Depends(get_current_user)):
    """列出全部规则（按 id 升序）。"""
    rules = db.query(Rule).order_by(Rule.id.asc()).all()
    return [_serialize(r) for r in rules]


@router.post("/rules")
def create_rule(req: RuleCreate, db: Session = Depends(get_db), _: dict = Depends(get_current_user)):
    """新增规则。"""
    from ..utils.timezone import bj_now

    action_type = req.action_type if req.action_type in ALLOWED_ACTION_TYPES else "none"
    now = bj_now()
    rule = Rule(
        name=req.name,
        keywords=req.keywords,
        enabled=1 if req.enabled else 0,
        reply=req.reply,
        action_type=action_type,
        command=req.command if req.command is not None else None,
    )
    rule.created_at = now
    rule.updated_at = now
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return _serialize(rule)


@router.put("/rules/{rule_id}")
def update_rule(
    rule_id: int,
    req: RuleUpdate,
    db: Session = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    """编辑规则（仅更新传入的字段）。"""
    from ..utils.timezone import bj_now

    rule = db.query(Rule).filter(Rule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="规则不存在")

    if req.name is not None:
        rule.name = req.name
    if req.keywords is not None:
        rule.keywords = req.keywords
    if req.enabled is not None:
        rule.enabled = 1 if req.enabled else 0
    if req.reply is not None:
        rule.reply = req.reply
    if req.action_type is not None:
        rule.action_type = req.action_type if req.action_type in ALLOWED_ACTION_TYPES else "none"
    if req.command is not None:
        rule.command = req.command
    rule.updated_at = bj_now()

    db.commit()
    db.refresh(rule)
    return _serialize(rule)


@router.delete("/rules/{rule_id}")
def delete_rule(
    rule_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    """删除规则。"""
    rule = db.query(Rule).filter(Rule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="规则不存在")
    db.delete(rule)
    db.commit()
    return {"status": "ok", "id": rule_id}
