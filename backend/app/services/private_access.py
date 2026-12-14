"""Private travel objects are owned only by the authenticated token's user ID.

Legacy client guest_id values never grant access. Public sharing uses separate
token/post endpoints, so these helpers deliberately have no administrator bypass.
"""
from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session, selectinload

from app.core.auth import current_actor
from app.models import ChatSession, Itinerary


def authenticated_actor(actor: dict = Depends(current_actor)) -> dict:
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    return actor


def owner_key(actor: dict) -> str:
    authenticated_actor(actor)
    return f"user:{actor['user_id']}"


def owned_session(db: Session, session_id: int, actor: dict, *, allow_deleted=False) -> ChatSession:
    owner = owner_key(actor)
    if isinstance(session_id, bool) or not isinstance(session_id, int) or session_id < 1:
        raise HTTPException(status_code=422, detail="session_id must be a positive integer")
    row = db.get(ChatSession, session_id)
    if not row or row.guest_id != owner or (row.deleted_at and not allow_deleted):
        raise HTTPException(status_code=404, detail="session not found")
    return row


def ensure_owned_session(db: Session, session_id: int | None, actor: dict) -> ChatSession:
    if session_id is not None:
        return owned_session(db, session_id, actor)
    row = ChatSession(guest_id=owner_key(actor), user_id=actor["user_id"])
    db.add(row)
    db.flush()
    return row


def owned_itinerary(db: Session, itinerary_id: int, actor: dict, *, allow_deleted=False) -> Itinerary:
    owner = owner_key(actor)
    if isinstance(itinerary_id, bool) or not isinstance(itinerary_id, int) or itinerary_id < 1:
        raise HTTPException(status_code=422, detail="itinerary_id must be a positive integer")
    row = (db.query(Itinerary).options(selectinload(Itinerary.items))
           .join(ChatSession, Itinerary.session_id == ChatSession.id)
           .filter(Itinerary.id == itinerary_id, ChatSession.guest_id == owner).first())
    if not row or (not allow_deleted and (row.status == "deleted" or db.get(ChatSession, row.session_id).deleted_at)):
        raise HTTPException(status_code=404, detail="itinerary not found")
    return row


PUBLIC_META_FIELDS = {"point_type", "include_in_route", "region", "province", "city", "district", "town", "images", "show_in_community"}


def public_items(itinerary: Itinerary) -> list[dict]:
    """Explicit published point projection; no private request, session or metadata."""
    return [dict(id=i.id, day=i.day, order_no=i.order_no, place_name=i.place_name,
                 longitude=i.longitude, latitude=i.latitude, arrival_time=i.arrival_time,
                 duration_minutes=i.duration_minutes, estimated_cost=i.estimated_cost,
                 reason=i.reason, reservation_status=i.reservation_status,
                 verification_status=i.verification_status,
                 meta_json={k: v for k, v in (i.meta_json or {}).items() if k in PUBLIC_META_FIELDS})
            for i in itinerary.items if (i.meta_json or {}).get("show_in_community", True)]
