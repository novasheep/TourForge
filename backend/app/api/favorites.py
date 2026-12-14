from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.auth import current_actor
from app.core.database import get_db
from app.models import Favorite, Itinerary, Resource, Village
from app.schemas.common import FavoriteCreate, FavoriteOut

router = APIRouter(prefix="/favorites", tags=["favorites"])


def _owner_key(actor: dict, fallback: str = "") -> str:
    if actor.get("user_id"):
        return f"user:{actor['user_id']}"
    return fallback or ""


def _require_user_owner(actor: dict) -> str:
    owner = _owner_key(actor)
    if not owner:
        raise HTTPException(status_code=401, detail="login required")
    return owner


def _enrich(db: Session, favorites: List[Favorite]) -> List[dict]:
    """为收藏补上目标内容的名称、封面与跳转链接，供收藏页直接展示真实内容。"""
    from app.models import CommunityPost

    village_ids = [f.target_id for f in favorites if f.target_type == "village"]
    resource_ids = [f.target_id for f in favorites if f.target_type == "resource"]
    itinerary_ids = [f.target_id for f in favorites if f.target_type == "itinerary"]
    post_ids = [f.target_id for f in favorites if f.target_type == "community_post"]
    villages = {v.id: v for v in db.query(Village).filter(Village.id.in_(village_ids or [0])).all()}
    resources = {r.id: r for r in db.query(Resource).filter(Resource.id.in_(resource_ids or [0])).all()}
    itineraries = {i.id: i for i in db.query(Itinerary).filter(Itinerary.id.in_(itinerary_ids or [0])).all()}
    posts = {p.id: p for p in db.query(CommunityPost).filter(CommunityPost.id.in_(post_ids or [0])).all()}

    out = []
    for f in favorites:
        data = FavoriteOut.model_validate(f).model_dump()
        title, cover, link = f.note, "", ""
        if f.target_type == "village" and f.target_id in villages:
            v = villages[f.target_id]
            title, cover, link = v.name, v.cover_image_url, f"/destinations/{v.id}"
        elif f.target_type == "resource" and f.target_id in resources:
            r = resources[f.target_id]
            title, cover, link = r.name, r.cover_image_url, f"/destinations/{r.village_id}/spots/{r.id}"
        elif f.target_type == "itinerary" and f.target_id in itineraries:
            it = itineraries[f.target_id]
            title, cover, link = it.title, "", f"/app/itineraries/{it.id}"
        elif f.target_type == "community_post" and f.target_id in posts:
            p = posts[f.target_id]
            title, cover, link = p.title, p.cover_image_url, f"/community/{p.id}"
        data.update({"title": title or f"{f.target_type} #{f.target_id}", "cover_image_url": cover, "link": link})
        out.append(data)
    return out


@router.get("", response_model=List[FavoriteOut])
def list_favorites(
    guest_id: Optional[str] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(current_actor),
):
    owner = _require_user_owner(actor)
    rows = db.query(Favorite).filter(Favorite.guest_id == owner).order_by(Favorite.created_at.desc()).limit(100).all()
    return _enrich(db, rows)


@router.post("/batch-delete")
def batch_delete_favorites(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """批量取消收藏。payload: {"ids": [favorite_id, ...]}"""
    owner = _require_user_owner(actor)
    ids = [int(x) for x in (payload.get("ids") or [])]
    if not ids:
        return {"deleted": 0}
    deleted = (
        db.query(Favorite)
        .filter(Favorite.guest_id == owner, Favorite.id.in_(ids))
        .delete(synchronize_session=False)
    )
    db.commit()
    return {"deleted": deleted}


@router.post("", response_model=FavoriteOut)
def create_favorite(request: FavoriteCreate, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    if request.target_type not in {"village", "resource", "itinerary", "culture", "community_post"}:
        raise HTTPException(status_code=400, detail="invalid favorite target_type")
    owner = _require_user_owner(actor)
    favorite = (
        db.query(Favorite)
        .filter(
            Favorite.guest_id == owner,
            Favorite.target_type == request.target_type,
            Favorite.target_id == request.target_id,
        )
        .first()
    )
    if favorite:
        return favorite
    favorite = Favorite(
        guest_id=owner,
        target_type=request.target_type,
        target_id=request.target_id,
        note=request.note,
    )
    db.add(favorite)
    db.commit()
    db.refresh(favorite)
    return favorite


@router.delete("/{favorite_id}")
def delete_favorite(
    favorite_id: int,
    guest_id: Optional[str] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(current_actor),
):
    owner = _require_user_owner(actor)
    favorite = db.get(Favorite, favorite_id)
    if not favorite or favorite.guest_id != owner:
        raise HTTPException(status_code=404, detail="favorite not found")
    db.delete(favorite)
    db.commit()
    return {"deleted": True}
