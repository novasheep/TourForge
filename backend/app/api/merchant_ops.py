from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.auth import require_permissions, require_roles
from app.core.database import get_db
from app.models import ActivityAvailability, ActivitySlot, Inquiry, Merchant, Resource, ResourceMerchant
from app.schemas.common import ActivitySlotOut, ActivitySlotUpsert, AvailabilityOut, AvailabilityUpdate, ResourceOut

router = APIRouter(prefix="/merchant", tags=["merchant-ops"])


def _merchant_ids(actor: dict) -> list[int]:
    return actor.get("merchant_ids") or ([actor["merchant_id"]] if actor.get("merchant_id") else [])


def _resource_ids_for_merchants(db: Session, merchant_ids: list[int]) -> list[int]:
    """归属任一指定商户的资源 id 集合。"""
    if not merchant_ids:
        return []
    rows = db.query(ResourceMerchant.resource_id).filter(ResourceMerchant.merchant_id.in_(merchant_ids)).all()
    return [row.resource_id for row in rows]


@router.get("/overview")
def merchant_overview(db: Session = Depends(get_db), actor: dict = Depends(require_permissions("merchant:workspace:view"))):
    """经营者工作台概览：仅统计当前账号授权商户的数据。"""
    is_admin = "admin" in (actor.get("roles") or [])
    mids = _merchant_ids(actor)

    merchant_query = db.query(Merchant)
    resource_query = db.query(Resource)
    inquiry_query = db.query(Inquiry)
    if not is_admin:
        if not mids:
            return {"merchant_count": 0, "merchant_names": [], "resource_count": 0, "restricted_count": 0, "pending_inquiry_count": 0, "open_inquiry_count": 0}
        resource_ids = _resource_ids_for_merchants(db, mids)
        merchant_query = merchant_query.filter(Merchant.id.in_(mids))
        resource_query = resource_query.filter(Resource.id.in_(resource_ids or [-1]))
        inquiry_query = inquiry_query.filter(Inquiry.merchant_id.in_(mids))

    merchants = merchant_query.all()
    resources = resource_query.all()
    resource_ids = [r.id for r in resources] or [0]
    availability = {
        a.resource_id: a
        for a in db.query(ActivityAvailability).filter(ActivityAvailability.resource_id.in_(resource_ids)).all()
    }
    restricted = sum(
        1
        for r in resources
        if (a := availability.get(r.id)) and a.status in {"closed", "paused", "full"}
    )
    pending = inquiry_query.filter(Inquiry.status == "submitted").count()
    open_count = inquiry_query.filter(Inquiry.status != "closed").count()

    return {
        "merchant_count": len(merchants),
        "merchant_names": [m.name for m in merchants],
        "resource_count": len(resources),
        "restricted_count": restricted,
        "pending_inquiry_count": pending,
        "open_inquiry_count": open_count,
    }


@router.get("/resources", response_model=List[ResourceOut])
def list_manageable_resources(
    village_id: int | None = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_roles("merchant", "admin")),
):
    query = db.query(Resource).filter(Resource.is_active == True)  # noqa: E712
    if village_id is not None:
        query = query.filter(Resource.village_id == village_id)
    if "admin" not in (actor.get("roles") or []):
        mids = actor.get("merchant_ids") or []
        if not mids:
            return []
        query = query.filter(Resource.id.in_(_resource_ids_for_merchants(db, mids) or [-1]))
    resources = query.order_by(Resource.id.asc()).all()
    availability_map = {
        item.resource_id: item
        for item in db.query(ActivityAvailability).filter(
            ActivityAvailability.resource_id.in_([resource.id for resource in resources] or [0])
        )
    }
    result = []
    for resource in resources:
        data = ResourceOut.model_validate(resource).model_dump()
        availability = availability_map.get(resource.id)
        if availability:
            data.update(
                {
                    "availability_status": availability.status,
                    "capacity": availability.capacity,
                    "remaining": availability.remaining,
                    "availability_note": availability.note,
                }
            )
        result.append(data)
    return result


@router.patch("/resources/{resource_id}/availability", response_model=AvailabilityOut)
def update_resource_availability(
    resource_id: int,
    request: AvailabilityUpdate,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_roles("merchant", "admin")),
):
    resource = db.get(Resource, resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="resource not found")
    if "admin" not in (actor.get("roles") or []):
        owned = _resource_ids_for_merchants(db, actor.get("merchant_ids") or [])
        if resource_id not in owned:
            raise HTTPException(status_code=403, detail="resource belongs to another merchant")
    availability = db.query(ActivityAvailability).filter(ActivityAvailability.resource_id == resource_id).first()
    if not availability:
        availability = ActivityAvailability(resource_id=resource_id)
        db.add(availability)
    availability.status = request.status
    availability.capacity = request.capacity
    availability.remaining = request.remaining
    availability.note = request.note
    db.commit()
    db.refresh(availability)
    return AvailabilityOut(
        resource_id=availability.resource_id,
        status=availability.status,
        capacity=availability.capacity,
        remaining=availability.remaining,
        note=availability.note,
    )


def _ensure_resource_manageable(db: Session, resource_id: int, actor: dict) -> Resource:
    resource = db.get(Resource, resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="resource not found")
    if "admin" not in (actor.get("roles") or []):
        owned = _resource_ids_for_merchants(db, actor.get("merchant_ids") or [])
        if resource_id not in owned:
            raise HTTPException(status_code=403, detail="resource belongs to another merchant")
    return resource


@router.get("/resources/{resource_id}/slots", response_model=List[ActivitySlotOut])
def list_resource_slots(
    resource_id: int,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_roles("merchant", "admin")),
):
    _ensure_resource_manageable(db, resource_id, actor)
    return (
        db.query(ActivitySlot)
        .filter(ActivitySlot.resource_id == resource_id)
        .order_by(ActivitySlot.slot_date.asc(), ActivitySlot.start_time.asc(), ActivitySlot.id.asc())
        .all()
    )


@router.post("/resources/{resource_id}/slots", response_model=ActivitySlotOut)
def create_resource_slot(
    resource_id: int,
    request: ActivitySlotUpsert,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_roles("merchant", "admin")),
):
    _ensure_resource_manageable(db, resource_id, actor)
    if request.status not in {"open", "full", "paused", "closed"}:
        raise HTTPException(status_code=400, detail="invalid slot status")
    slot = ActivitySlot(resource_id=resource_id, **request.model_dump())
    db.add(slot)
    db.commit()
    db.refresh(slot)
    return slot


@router.patch("/resources/{resource_id}/slots/{slot_id}", response_model=ActivitySlotOut)
def update_resource_slot(
    resource_id: int,
    slot_id: int,
    request: ActivitySlotUpsert,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_roles("merchant", "admin")),
):
    _ensure_resource_manageable(db, resource_id, actor)
    slot = db.get(ActivitySlot, slot_id)
    if not slot or slot.resource_id != resource_id:
        raise HTTPException(status_code=404, detail="slot not found")
    if request.status not in {"open", "full", "paused", "closed"}:
        raise HTTPException(status_code=400, detail="invalid slot status")
    for key, value in request.model_dump().items():
        setattr(slot, key, value)
    db.commit()
    db.refresh(slot)
    return slot
