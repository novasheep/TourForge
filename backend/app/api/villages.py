from typing import List, Optional

import math

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.auth import require_permissions
from app.services.private_access import authenticated_actor
from app.core.database import get_db
from app.models import ActivityAvailability, CultureDocument, Merchant, OperationAuditLog, Resource, ResourceMerchant, Village, VillageVrConfig
from app.schemas.common import CultureDocumentOut, ResourceOut, VillageOut
from app.services.amap_service import AmapService
from app.services.llm_service import LlmService

router = APIRouter(prefix="/villages", tags=["villages"])


def _region_display(village: Village) -> str:
    """行政区划展示去重，避免“上海市 上海市 松江区”这类重复。"""
    seen: List[str] = []
    for part in (village.province, village.city, village.district, village.town):
        part = (part or "").strip()
        if part and part not in seen:
            seen.append(part)
    return " · ".join(seen)


def _village_out(village: Village, vr_enabled: bool = False) -> dict:
    data = VillageOut.model_validate(village).model_dump()
    data["region_display"] = _region_display(village)
    data["vr_enabled"] = vr_enabled
    return data


def _vr_enabled_ids(db: Session, village_ids: List[int]) -> set[int]:
    if not village_ids:
        return set()
    rows = (
        db.query(VillageVrConfig.village_id)
        .filter(
            VillageVrConfig.village_id.in_(village_ids),
            VillageVrConfig.vr_enabled == True,  # noqa: E712
        )
        .all()
    )
    return {row[0] for row in rows}


@router.get("/search", response_model=List[VillageOut])
def search_villages(
    keyword: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Village)
    if keyword:
        like = f"%{keyword}%"
        query = query.filter(
            Village.name.like(like)
            | Village.province.like(like)
            | Village.city.like(like)
            | Village.district.like(like)
            | Village.town.like(like)
            | Village.description.like(like)
        )
    if region:
        query = query.filter(Village.province.like(f"%{region}%") | Village.city.like(f"%{region}%"))
    villages = query.order_by(Village.sort_order.asc(), Village.id.asc()).limit(20).all()
    vr_ids = _vr_enabled_ids(db, [village.id for village in villages])
    return [_village_out(village, village.id in vr_ids) for village in villages]


@router.get("/regions")
def list_regions(db: Session = Depends(get_db)):
    """已收录村落覆盖的省份列表，供筛选与冷启动提示使用。"""
    provinces = {v.province for v in db.query(Village).all() if v.province}
    return sorted(provinces)


@router.get("/{village_id}", response_model=VillageOut)
def get_village(village_id: int, db: Session = Depends(get_db)):
    village = db.get(Village, village_id)
    if not village:
        raise HTTPException(status_code=404, detail="village not found")
    vr_enabled = village.id in _vr_enabled_ids(db, [village.id])
    return _village_out(village, vr_enabled)


@router.get("/{village_id}/culture-documents", response_model=List[CultureDocumentOut])
def list_village_culture_documents(village_id: int, db: Session = Depends(get_db)):
    """公开读取村落已核验来源或已审核的文化资料。"""
    if not db.get(Village, village_id):
        raise HTTPException(status_code=404, detail="village not found")
    return (
        db.query(CultureDocument)
        .filter(
            CultureDocument.village_id == village_id,
            CultureDocument.review_status.in_(["source_confirmed", "reviewed"]),
        )
        .order_by(CultureDocument.id.asc())
        .all()
    )


@router.post("/{village_id}/enrich")
async def enrich_village(village_id: int, db: Session = Depends(get_db), _login: dict = Depends(authenticated_actor), actor: dict = Depends(require_permissions("resource:manage"))):
    """用高德补全村落/资源的详细地址与经纬度，用星火补全缺失的介绍，并写回数据库。

    只补空字段，不覆盖已有内容；高德定位失败则跳过该条目。
    """
    village = db.get(Village, village_id)
    if not village:
        raise HTTPException(status_code=404, detail="village not found")
    amap = AmapService()
    llm = LlmService()

    # 村庄中心
    if not (village.center_lng and village.center_lat):
        query = "".join(x for x in (village.province, village.city, village.district, village.town, village.name) if x)
        coord = await amap.geocode(query) or await amap.search_place(query)
        if coord:
            village.center_lng, village.center_lat = coord

    updated = 0
    for resource in db.query(Resource).filter(Resource.village_id == village_id).all():
        changed = False
        city_hint = village.city or village.province
        if not (resource.longitude and resource.latitude):
            ctx = "".join(x for x in (village.province, village.city, village.district) if x)
            coord = await amap.search_place(f"{ctx}{resource.name}", city=city_hint) or await amap.geocode(f"{ctx}{resource.name}", city=city_hint)
            if coord:
                resource.longitude, resource.latitude = coord
                changed = True
        if not (resource.address or "").strip() and resource.longitude and resource.latitude:
            addr = await amap.reverse_geocode(resource.longitude, resource.latitude)
            if addr:
                resource.address = addr[:255]
                changed = True
        if not (resource.description or "").strip():
            text = await llm.generate_place_intro(f"{village.city}{village.name}{resource.name}", village.district or "")
            if text:
                resource.description = text
                changed = True
        if changed:
            updated += 1

    db.add(OperationAuditLog(actor_user_id=actor.get("user_id"), actor_role=actor.get("role", ""),
                             action="village:enrich", target_type="village", target_id=village_id,
                             detail_json={"updated_resources": updated}))
    db.commit()
    return {
        "village_id": village_id,
        "updated_resources": updated,
        "center": [village.center_lng, village.center_lat],
    }


@router.get("/{village_id}/resources", response_model=List[ResourceOut])
def list_resources(
    village_id: int,
    resource_type: Optional[str] = None,
    sort: str = Query(default="default", pattern="^(default|popularity|hub|nearest)$"),
    longitude: Optional[float] = Query(default=None),
    latitude: Optional[float] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Resource).filter(Resource.village_id == village_id, Resource.is_active == True)  # noqa: E712
    if resource_type:
        query = query.filter(Resource.resource_type == resource_type)
    resources = query.all()

    if sort == "popularity":
        resources.sort(key=lambda r: (r.popularity_score or 0), reverse=True)
    elif sort == "hub":
        # 距最近交通枢纽由近及远；距离为 0（未采集）的排到最后
        resources.sort(key=lambda r: (r.hub_distance_meters or 10**9))
    elif sort == "nearest" and longitude is not None and latitude is not None:
        resources.sort(key=lambda r: _distance_or_max(r, longitude, latitude))
    else:
        resources.sort(key=lambda r: (r.culture_score or 0), reverse=True)

    availability_map = {
        item.resource_id: item
        for item in db.query(ActivityAvailability).filter(
            ActivityAvailability.resource_id.in_([resource.id for resource in resources] or [0])
        )
    }
    result = []
    merchant_names = {m.id: m.name for m in db.query(Merchant).filter(Merchant.status.in_(["active", "pending_contact"])).all()}
    links = {}
    for relation in db.query(ResourceMerchant).filter(ResourceMerchant.resource_id.in_([r.id for r in resources] or [0])).all():
        links.setdefault(relation.resource_id, set()).add(relation.merchant_id)
    for resource in resources:
        data = ResourceOut.model_validate(resource).model_dump()
        ids = links.get(resource.id, set()) | ({resource.merchant_id} if resource.merchant_id else set())
        data["merchant_ids"] = sorted(mid for mid in ids if mid in merchant_names)
        data["merchant_names"] = [merchant_names[mid] for mid in data["merchant_ids"]]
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
        # 传入用户坐标时附带距离，供前端展示「距我 X km」
        if longitude is not None and latitude is not None and resource.longitude and resource.latitude:
            data["distance_meters"] = _distance_meters(resource.longitude, resource.latitude, longitude, latitude)
        result.append(data)
    return result


def _distance_meters(lng1: float, lat1: float, lng2: float, lat2: float) -> int:
    """两点球面距离（米）。"""
    radius = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return int(2 * radius * math.asin(math.sqrt(a)))


def _distance_or_max(resource: Resource, lng: float, lat: float) -> int:
    if not (resource.longitude and resource.latitude):
        return 10**9
    return _distance_meters(resource.longitude, resource.latitude, lng, lat)

