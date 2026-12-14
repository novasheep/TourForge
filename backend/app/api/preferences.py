"""用户会话管理：位置授权、会话记忆、长期记忆开关，以及长期记忆画像的查看/清除。"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.auth import current_actor
from app.core.database import get_db
from app.models import UserAccount

router = APIRouter(prefix="/profile", tags=["profile"])

DEFAULT_PROFILE: dict = {
    "preferences": [],
    "budget_preference": "",
    "transport": "",
    "spot_preferences": [],
    "pace": "",
}


def _require_user(actor: dict) -> int:
    user_id = actor.get("user_id")
    if not user_id:
        raise HTTPException(status_code=401, detail="请先登录")
    return user_id


def _prefs_out(user: UserAccount) -> dict:
    return {
        "location_enabled": bool(user.location_enabled),
        "session_memory_enabled": bool(user.session_memory_enabled),
        "long_memory_enabled": bool(user.long_memory_enabled),
        "has_profile": bool((user.user_profile_json or {}).get("preferences") or (user.user_profile_json or {}).get("spot_preferences")),
        "profile_updated_at": user.profile_updated_at,
    }


@router.get("/preferences")
def get_preferences(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    user = db.get(UserAccount, _require_user(actor))
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    return _prefs_out(user)


@router.put("/preferences")
def update_preferences(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """更新会话管理开关（位置授权 / 会话记忆 / 长期记忆）。"""
    user = db.get(UserAccount, _require_user(actor))
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    for field in ("location_enabled", "session_memory_enabled", "long_memory_enabled"):
        if field in payload and payload[field] is not None:
            setattr(user, field, bool(payload[field]))
    db.commit()
    db.refresh(user)
    return _prefs_out(user)


@router.get("/memory")
def get_memory(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """查看长期记忆画像。"""
    user = db.get(UserAccount, _require_user(actor))
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    return {
        "enabled": bool(user.long_memory_enabled),
        "profile": user.user_profile_json or {},
        "updated_at": user.profile_updated_at,
    }


@router.put("/memory")
def update_memory(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """保存用户手动编辑后的画像。"""
    user = db.get(UserAccount, _require_user(actor))
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    profile = payload.get("profile")
    if not isinstance(profile, dict):
        raise HTTPException(status_code=400, detail="profile 必须是对象")
    # 只保留约定字段，做轻量归一化
    normalized = {
        "preferences": [str(x) for x in (profile.get("preferences") or []) if str(x).strip()][:12],
        "budget_preference": str(profile.get("budget_preference") or "")[:60],
        "transport": str(profile.get("transport") or "")[:60],
        "spot_preferences": [str(x) for x in (profile.get("spot_preferences") or []) if str(x).strip()][:12],
        "pace": str(profile.get("pace") or "")[:60],
    }
    user.user_profile_json = normalized
    user.profile_updated_at = datetime.now()
    db.commit()
    return {"profile": normalized, "updated_at": user.profile_updated_at}


@router.post("/memory/generate")
async def generate_memory(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """根据用户历史会话中用户输入的信息，生成/重建专属画像。"""
    from app.models import ChatMessage, ChatSession
    from app.services.llm_service import LlmService

    user_id = _require_user(actor)
    user = db.get(UserAccount, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")

    owner = f"user:{user_id}"
    session_ids = [row.id for row in db.query(ChatSession.id).filter(ChatSession.guest_id == owner).all()]
    inputs: list[str] = []
    if session_ids:
        rows = (
            db.query(ChatMessage)
            .filter(ChatMessage.session_id.in_(session_ids), ChatMessage.role == "user")
            .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
            .limit(40)
            .all()
        )
        inputs = [(r.content or "").strip() for r in rows if (r.content or "").strip()]

    if not inputs:
        raise HTTPException(status_code=400, detail="暂无可用于生成画像的历史会话")

    profile = await LlmService().update_user_profile({}, inputs)
    if not (profile.get("preferences") or profile.get("spot_preferences") or profile.get("transport") or profile.get("budget_preference") or profile.get("pace")):
        raise HTTPException(status_code=502, detail="画像生成失败，请稍后重试")
    user.user_profile_json = profile
    user.profile_updated_at = datetime.now()
    db.commit()
    return {"profile": profile, "updated_at": user.profile_updated_at, "source_count": len(inputs)}


@router.delete("/memory")
def clear_memory(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """清除长期记忆画像。"""
    user = db.get(UserAccount, _require_user(actor))
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    user.user_profile_json = {}
    user.profile_updated_at = datetime.now()
    db.commit()
    return {"cleared": True}
