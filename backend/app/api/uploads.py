from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session

from app.core.auth import current_actor
from app.core.database import get_db
from app.models import MediaAsset
from app.services.storage_service import StorageService

router = APIRouter(prefix="/uploads", tags=["uploads"])

ALLOWED = {"image/jpeg", "image/png", "image/webp", "image/gif"}
MAX_BYTES = 8 * 1024 * 1024


def _owner_key(actor: dict) -> str:
    if actor.get("user_id"):
        return f"user:{actor['user_id']}"
    return ""


@router.post("")
async def upload_image(
    file: UploadFile = File(...),
    scope: str = Query(default="user"),
    db: Session = Depends(get_db),
    actor: dict = Depends(current_actor),
):
    """上传图片到对象存储（MinIO），返回可访问 URL，并记录到「资源管理」。"""
    if file.content_type not in ALLOWED:
        raise HTTPException(status_code=400, detail="仅支持 jpg/png/webp/gif 图片")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="图片不能超过 8MB")
    service = StorageService()
    url = service.upload(data, file.filename or "image.jpg", file.content_type or "image/jpeg")
    if not url:
        raise HTTPException(status_code=502, detail="上传失败，请确认对象存储或本地目录可写")

    owner_key = _owner_key(actor)
    if owner_key:
        asset = MediaAsset(
            owner_key=owner_key,
            uploader_id=actor.get("user_id"),
            url=url,
            object_name=service.object_name_from_url(url),
            filename=(file.filename or "image.jpg")[:200],
            content_type=file.content_type or "image/jpeg",
            size_bytes=len(data),
            scope=scope if scope in {"user", "admin", "merchant"} else "user",
        )
        db.add(asset)
        db.commit()
    return {"url": url}


@router.get("/assets")
def list_assets(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, ge=1, le=100),
    scope: Optional[str] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(current_actor),
):
    """当前用户上传的资源列表（分页），供「资源管理」页浏览/预览/删除。"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    query = db.query(MediaAsset).filter(MediaAsset.owner_key == _owner_key(actor))
    if scope:
        query = query.filter(MediaAsset.scope == scope)
    total = query.count()
    rows = query.order_by(MediaAsset.created_at.desc(), MediaAsset.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": r.id,
                "url": r.url,
                "filename": r.filename,
                "content_type": r.content_type,
                "size_bytes": r.size_bytes,
                "scope": r.scope,
                "created_at": r.created_at,
            }
            for r in rows
        ],
    }


@router.delete("/assets/{asset_id}")
def delete_asset(asset_id: int, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """删除自己上传的一个资源（同时从对象存储移除）。"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    asset = db.get(MediaAsset, asset_id)
    if not asset or asset.owner_key != _owner_key(actor):
        raise HTTPException(status_code=404, detail="资源不存在")
    StorageService().remove(asset.url)
    db.delete(asset)
    db.commit()
    return {"deleted": asset_id}
