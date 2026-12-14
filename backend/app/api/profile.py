from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, selectinload

from app.core.auth import current_actor
from app.core.database import get_db
from app.models import ChatSession, Favorite, Itinerary
from app.schemas.common import ProfileOverview, SessionOut

router = APIRouter(prefix="/profile", tags=["profile"])


def _owner_key(actor: dict, fallback: str = "") -> str:
    """登录用户以 user:{id} 归档，未登录沿用匿名会话标识。"""
    if actor.get("user_id"):
        return f"user:{actor['user_id']}"
    return fallback or ""


def _owner_candidates(actor: dict, fallback: str = "") -> list[str]:
    candidates: list[str] = []
    if actor.get("user_id"):
        candidates.append(f"user:{actor['user_id']}")
    if actor.get("username"):
        candidates.append(f"user:{actor['username']}")
        candidates.append(str(actor["username"]))
    if fallback:
        candidates.append(fallback)
    return list(dict.fromkeys(candidate for candidate in candidates if candidate))


def _can_view_all(actor: dict, guest_id: str = "") -> bool:
    return "admin" in (actor.get("roles") or []) and not guest_id


@router.get("/overview", response_model=ProfileOverview)
def overview(guest_id: Optional[str] = None, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    owner = _owner_key(actor, guest_id or "")
    session_query = db.query(ChatSession).filter(ChatSession.deleted_at.is_(None))
    if not _can_view_all(actor, guest_id or ""):
        owners = _owner_candidates(actor, guest_id or "")
        session_query = session_query.filter(ChatSession.guest_id.in_(owners)) if owners else session_query.filter(ChatSession.id < 0)
    sessions = session_query.order_by(ChatSession.updated_at.desc()).limit(8).all()
    session_ids_query = db.query(ChatSession.id).filter(ChatSession.deleted_at.is_(None))
    if not _can_view_all(actor, guest_id or ""):
        owners = _owner_candidates(actor, guest_id or "")
        session_ids_query = session_ids_query.filter(ChatSession.guest_id.in_(owners)) if owners else session_ids_query.filter(ChatSession.id < 0)
    session_ids = [row.id for row in session_ids_query.all()]
    itineraries = (
        db.query(Itinerary)
        .options(selectinload(Itinerary.items))
        .filter(Itinerary.session_id.in_(session_ids or [-1]))
        .order_by(Itinerary.created_at.desc())
        .limit(8)
        .all()
    )
    return ProfileOverview(
        guest_id=owner,
        session_count=len(session_ids),
        itinerary_count=db.query(Itinerary).filter(Itinerary.session_id.in_(session_ids or [-1])).count(),
        recent_sessions=[SessionOut.model_validate(session) for session in sessions],
        recent_itineraries=itineraries,
    )


@router.get("/favorites")
def my_favorites(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """当前用户的收藏（按 token 归属）。"""
    owner = _owner_key(actor)
    if not owner:
        return []
    return (
        db.query(Favorite)
        .filter(Favorite.guest_id == owner)
        .order_by(Favorite.created_at.desc())
        .limit(100)
        .all()
    )
