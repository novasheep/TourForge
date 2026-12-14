from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.auth import require_roles
from app.core.database import get_db
from app.models import Inquiry, Resource
from app.schemas.common import InquiryCreate, InquiryOut, InquiryStatusUpdate

router = APIRouter(prefix="/inquiries", tags=["inquiries"])


@router.post("", response_model=InquiryOut)
def create_inquiry(request: InquiryCreate, db: Session = Depends(get_db)):
    payload = request.model_dump()
    if request.resource_id:
        resource = db.get(Resource, request.resource_id)
        if not resource:
            raise HTTPException(status_code=404, detail="resource not found")
        payload["merchant_id"] = resource.merchant_id
    inquiry = Inquiry(**payload)
    db.add(inquiry)
    db.commit()
    db.refresh(inquiry)
    return inquiry


@router.get("", response_model=List[InquiryOut])
def list_inquiries(
    village_id: int | None = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_roles("merchant", "admin")),
):
    query = db.query(Inquiry)
    if village_id is not None:
        query = query.filter(Inquiry.village_id == village_id)
    if "admin" not in (actor.get("roles") or []):
        merchant_ids = actor.get("merchant_ids") or []
        if not merchant_ids:
            return []
        query = query.filter(Inquiry.merchant_id.in_(merchant_ids))
    return query.order_by(Inquiry.created_at.desc()).limit(100).all()


@router.patch("/{inquiry_id}", response_model=InquiryOut)
def update_inquiry_status(
    inquiry_id: int,
    request: InquiryStatusUpdate,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_roles("merchant", "admin")),
):
    inquiry = db.get(Inquiry, inquiry_id)
    if not inquiry:
        raise HTTPException(status_code=404, detail="inquiry not found")
    if "admin" not in (actor.get("roles") or []) and inquiry.merchant_id not in (actor.get("merchant_ids") or []):
        raise HTTPException(status_code=403, detail="inquiry belongs to another merchant")
    inquiry.status = request.status
    db.commit()
    db.refresh(inquiry)
    return inquiry

