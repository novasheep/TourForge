import re
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, selectinload

from app.services.private_access import authenticated_actor, owner_key, owned_itinerary, owned_session, ensure_owned_session
from app.core.database import get_db
from app.models import ChatSession, Itinerary, ItineraryItem, ItineraryVersion, MapExport
from app.schemas.common import ItineraryGenerateRequest, ItineraryItemResolveRequest, ItineraryOut, ItineraryUpdate
from app.services.amap_service import AmapService
from app.services.geo_trust_service import GeoScope, GeoTrustService
from app.services.guide_stops import clean_place_name, coerce_include_in_route, default_include_in_route, normalize_stop_type, parse_structured_stops
from app.services.llm_service import LlmService
from app.services.planning_service import PlanningService
from app.services.travel_hospitality import matched_resource

router = APIRouter(prefix="/itineraries", tags=["itineraries"])

CITY_ALIASES = {
    "北京": "北京市",
    "上海": "上海市",
    "杭州": "杭州市",
    "苏州": "苏州市",
    "南京": "南京市",
    "嘉兴": "嘉兴市",
    "湖州": "湖州市",
    "绍兴": "绍兴市",
    "宁波": "宁波市",
    "无锡": "无锡市",
    "常州": "常州市",
    "松江": "上海市",
    "广富林": "上海市",
    "泗泾": "上海市",
    "龙井": "杭州市",
    "九溪": "杭州市",
}

CITY_PROVINCES = {
    "上海市": "上海市",
    "杭州市": "浙江省",
    "苏州市": "江苏省",
    "南京市": "江苏省",
    "嘉兴市": "浙江省",
    "湖州市": "浙江省",
    "绍兴市": "浙江省",
    "宁波市": "浙江省",
    "无锡市": "江苏省",
    "常州市": "江苏省",
}


_owner_key = owner_key


@router.post("/generate", response_model=ItineraryOut)
def generate_itinerary(request: ItineraryGenerateRequest, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    session = ensure_owned_session(db, request.session_id, actor)
    return PlanningService(db).generate(request.model_copy(update={"session_id": session.id}))


@router.get("/mine", response_model=list[ItineraryOut])
def list_my_itineraries(
    keyword: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(authenticated_actor),
):
    """当前登录用户的行程列表（按会话归属过滤到本人；未生成地图的草稿不入「我的行程」，排除回收站）。"""
    owner = _owner_key(actor)
    session_ids = [
        row.id
        for row in db.query(ChatSession.id).filter(ChatSession.guest_id == owner).all()
    ]
    query = (
        db.query(Itinerary)
        .options(selectinload(Itinerary.items))
        .filter(Itinerary.status != "deleted", Itinerary.map_url != "")
    )
    if session_ids:
        query = query.filter(Itinerary.session_id.in_(session_ids))
    else:
        query = query.filter(Itinerary.session_id.is_(None) & (Itinerary.id < 0))
    if keyword:
        query = query.filter(Itinerary.title.contains(keyword))
    if status:
        query = query.filter(Itinerary.status == status)
    return query.order_by(Itinerary.pinned.desc(), Itinerary.created_at.desc()).limit(100).all()


@router.get("/pinned", response_model=List[ItineraryOut])
def list_pinned_itineraries(db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """当前用户置顶的攻略（供个人中心快速查看）。"""
    owner = _owner_key(actor)
    session_ids = [row.id for row in db.query(ChatSession.id).filter(ChatSession.guest_id == owner).all()]
    if not session_ids:
        return []
    return (
        db.query(Itinerary)
        .options(selectinload(Itinerary.items))
        .filter(Itinerary.session_id.in_(session_ids), Itinerary.status != "deleted", Itinerary.pinned == True)  # noqa: E712
        .order_by(Itinerary.created_at.desc())
        .all()
    )


@router.patch("/{itinerary_id}/pin")
def toggle_itinerary_pin(itinerary_id: int, payload: dict, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """置顶/取消置顶一条行程。payload: {"pinned": true/false}"""
    itinerary = owned_itinerary(db, itinerary_id, actor)
    itinerary.pinned = bool(payload.get("pinned", True))
    db.commit()
    return {"id": itinerary.id, "pinned": itinerary.pinned}


@router.get("/trash")
def list_my_trash(
    page: int = 1,
    page_size: int = 10,
    keyword: Optional[str] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(authenticated_actor),
):
    """回收站：当前用户已软删除的行程，按删除时间倒序分页。超过 90 天自动清除。"""
    from datetime import datetime, timedelta

    owner = _owner_key(actor)
    session_ids = [row.id for row in db.query(ChatSession.id).filter(ChatSession.guest_id == owner).all()]
    # 自动清除超过 90 天的回收站行程
    cutoff = datetime.now() - timedelta(days=90)
    expired = db.query(Itinerary).filter(
        Itinerary.status == "deleted",
        Itinerary.deleted_at.is_not(None),
        Itinerary.deleted_at < cutoff,
    )
    if session_ids:
        expired = expired.filter(Itinerary.session_id.in_(session_ids))
    else:
        expired = expired.filter(Itinerary.id < 0)
    expired_rows = expired.all()
    for row in expired_rows:
        db.query(ItineraryVersion).filter(ItineraryVersion.itinerary_id == row.id).delete(synchronize_session=False)
        db.delete(row)
    if expired_rows:
        db.commit()

    query = db.query(Itinerary).options(selectinload(Itinerary.items)).filter(Itinerary.status == "deleted")
    if session_ids:
        query = query.filter(Itinerary.session_id.in_(session_ids))
    else:
        query = query.filter(Itinerary.id < 0)
    if keyword:
        query = query.filter(Itinerary.title.contains(keyword))
    total = query.count()
    page = max(1, page)
    page_size = max(1, min(page_size, 100))
    rows = query.order_by(Itinerary.deleted_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [ItineraryOut.model_validate(r).model_dump() for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.delete("/trash/clear")
def clear_trash(db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """一键清空回收站：彻底删除当前用户所有已软删除的行程。"""
    owner = _owner_key(actor)
    session_ids = [row.id for row in db.query(ChatSession.id).filter(ChatSession.guest_id == owner).all()]
    query = db.query(Itinerary).filter(Itinerary.status == "deleted")
    if session_ids:
        query = query.filter(Itinerary.session_id.in_(session_ids))
    else:
        return {"cleared": 0}
    rows = query.all()
    for row in rows:
        db.query(ItineraryVersion).filter(ItineraryVersion.itinerary_id == row.id).delete(synchronize_session=False)
        db.delete(row)
    db.commit()
    return {"cleared": len(rows)}



@router.get("", response_model=list[ItineraryOut])
def list_itineraries(session_id: Optional[int] = None, village_id: Optional[int] = None, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    query = db.query(Itinerary).options(selectinload(Itinerary.items)).filter(Itinerary.status != "deleted")
    query = query.join(ChatSession, Itinerary.session_id == ChatSession.id).filter(ChatSession.guest_id == owner_key(actor), ChatSession.deleted_at.is_(None))
    if session_id is not None:
        owned_session(db, session_id, actor)
    if session_id:
        query = query.filter(Itinerary.session_id == session_id)
    if village_id:
        query = query.filter(Itinerary.village_id == village_id)
    return query.order_by(Itinerary.created_at.desc()).limit(50).all()


@router.get("/{itinerary_id}", response_model=ItineraryOut)
def get_itinerary(itinerary_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    itinerary = owned_itinerary(db, itinerary_id, actor)
    return itinerary


@router.post("/from-guide")
async def create_from_guide(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """把一段攻略转换为结构化行程。

    优先使用攻略自带的「结构化点位」（工作流已按固定格式输出，秒级）；
    缺失时才回退到大模型抽取。再用高德地理编码解析坐标。
    """
    guide_text = (payload.get("guide_text") or "").strip()
    session_id = ensure_owned_session(db, payload.get("session_id"), actor).id
    destination = (payload.get("destination") or "").strip()
    title = (payload.get("title") or "").strip()
    provided_stops = payload.get("stops") or []
    if not guide_text and not provided_stops:
        raise HTTPException(status_code=400, detail="guide_text or stops is required")

    # 优先用前端传来的结构化点位（工作流已输出，无需大模型）
    stops = [_normalize_stop(s) for s in provided_stops if isinstance(s, dict)]
    stops = [s for s in stops if s["place_name"]]
    if not stops:
        # 后端也直接解析 ===STOPS===，防止前端刷新、漏传或历史消息没有 lastStops。
        stops = parse_structured_stops(guide_text)
    if not stops:
        llm = LlmService()
        stops = await llm.extract_stops(guide_text, destination)
        if not stops:
            stops = await llm.extract_stops(guide_text, destination)
    if not stops:
        raise HTTPException(status_code=422, detail="未能从攻略中解析出可定位的行程点位，请重试")

    amap = AmapService()
    context_text = "\n".join([destination, title, guide_text, _latest_user_message(db, session_id)])
    scope_obj = GeoTrustService(db).infer_scope(stops, context_text)
    scope = scope_obj.to_dict()
    city_hint = scope_obj.city_hint or _city_hint(context_text)
    stops = [_normalize_stop(_apply_scope_defaults(stop, scope_obj)) for stop in stops]
    stops = _thin_route_points(stops)
    # 先定位目的地中心，用于校验各点位坐标是否落在合理范围
    center = await amap.geocode(destination, city=city_hint) if destination and not scope_obj.cross_city else None

    def far(coord):
        if not coord or not center:
            return False
        return abs(coord[0] - center[0]) > 0.6 or abs(coord[1] - center[1]) > 0.6

    async def admin_mismatch(coord, terms):
        if not coord or not terms:
            return False
        address = await amap.reverse_geocode(coord[0], coord[1])
        if not address:
            return False
        return not any(term in address for term in terms)

    inferred_budget = _infer_budget(
        str(payload.get("budget") or ""),
        title,
        destination,
        guide_text,
        _latest_user_message(db, session_id),
    )
    inferred_days = max([int(s.get("day") or 1) for s in stops] or [1])
    latest_user_request = _latest_user_message(db, session_id)
    transport = _infer_transport_mode(latest_user_request, destination, city_hint)

    itinerary = Itinerary(
        session_id=session_id,
        village_id=payload.get("village_id") or 0,
        title=title or (f"{destination}行程" if destination else "旅行行程"),
        status="draft",
        request_json={
            "destination": destination,
            "days": inferred_days,
            "budget": inferred_budget,
            "transport": transport,
            "source": "guide_extract",
        },
        guide_text=guide_text[:30000],
        score_json={"strategy": "guide_extract_v1"},
    )
    db.add(itinerary)
    db.flush()

    total_cost = 0.0
    total_minutes = 0
    order = 0
    for stop in stops:
        stop = _normalize_stop(stop)
        name = stop["place_name"]
        if not name:
            continue
        query = _address_query(stop, destination)
        stop_city = stop.get("city") or city_hint
        terms = _stop_admin_terms(stop) or ([] if scope_obj.cross_province else _admin_terms(context_text))
        coord = await amap.geocode(query, city=stop_city)
        if far(coord) or await admin_mismatch(coord, terms) or not coord:
            coord = await amap.search_place(query, city=stop_city)
        if far(coord) or await admin_mismatch(coord, terms) or not coord:
            coord = await amap.geocode(name, city=stop_city)
        if far(coord) or await admin_mismatch(coord, terms) or not coord:
            # 内部子景点用 POI 关键字搜索更准
            coord = await amap.search_place(name, city=stop_city)
        if far(coord) or await admin_mismatch(coord, terms):
            coord = None  # 仍偏离，标记为未核实，避免错误定位
        lng, lat = coord if coord else (0.0, 0.0)
        resource = matched_resource(db, name, destination)
        if resource:
            lng, lat = resource.longitude or 0.0, resource.latitude or 0.0
            coord = (lng, lat) if lng and lat else None
        duration = 60
        order += 1
        db.add(
            ItineraryItem(
                itinerary_id=itinerary.id,
                resource_id=resource.id if resource else None,
                day=int(stop.get("day") or 1),
                order_no=order,
                place_name=name,
                longitude=lng,
                latitude=lat,
                arrival_time=str(stop.get("arrival_time") or ""),
                duration_minutes=duration,
                estimated_cost=0,
                reservation_status="requires_confirmation" if resource and resource.resource_type in {"food", "cafe", "homestay", "hotel"} else "not_required",
                verification_status="pending" if coord else "failed",
                reason=str(stop.get("reason") or ""),
                meta_json={
                    "verified_coord": bool(coord),
                    "display_name": name,
                    "address_query": query,
                    "province": stop.get("province", ""),
                    "city": stop.get("city", ""),
                    "district": stop.get("district", ""),
                    "town": stop.get("town", ""),
                    "point_type": stop.get("point_type", "景点"),
                    "include_in_route": coerce_include_in_route(stop.get("include_in_route"), stop.get("point_type", "景点")),
                    "needs_user_confirmation": not bool(coord),
                    "route_scope": scope_obj.mode,
                    "geo_scope": scope,
                    "hidden_reason": stop.get("hidden_reason", ""),
                },
            )
        )
        total_minutes += duration

    itinerary.total_cost = total_cost
    itinerary.total_minutes = total_minutes
    db.commit()
    db.refresh(itinerary)
    return ItineraryOut.model_validate(itinerary).model_dump()


def _city_hint(destination: str) -> str:
    text = destination or ""
    for pattern in (r"([\u4e00-\u9fa5]{2,12}市)", r"([\u4e00-\u9fa5]{2,12}自治州)", r"([\u4e00-\u9fa5]{2,12}地区)"):
        match = re.search(pattern, text)
        if match:
            return match.group(1)
    for keyword, city in CITY_ALIASES.items():
        if keyword in text:
            return city
    return ""


def _infer_transport_mode(message: str, destination: str, city_hint: str = "") -> str:
    text = f"{message or ''} {destination or ''}"
    if any(word in text for word in ("自驾", "开车", "驾车")):
        return "driving"
    if any(word in text for word in ("步行", "徒步", "走路")):
        return "walking"
    if any(word in text for word in ("公交", "地铁", "公共交通")):
        return "transit"
    return "transit" if city_hint else "walking"


def _admin_terms(destination: str) -> list[str]:
    text = destination or ""
    terms: list[str] = []
    for pattern in (
        r"([\u4e00-\u9fa5]{2,12}省)",
        r"([\u4e00-\u9fa5]{2,12}市)",
        r"([\u4e00-\u9fa5]{2,12}(?:区|县|旗))",
        r"([\u4e00-\u9fa5]{2,12}镇)",
    ):
        terms.extend(match.group(1) for match in re.finditer(pattern, text))
    for keyword, city in CITY_ALIASES.items():
        if keyword in text:
            terms.append(city)
    return list(dict.fromkeys(terms))


def _district_terms(text: str) -> list[str]:
    return list(dict.fromkeys(match.group(1) for match in re.finditer(r"([\u4e00-\u9fa5]{2,12}(?:区|县|旗))", text or "")))


def _infer_route_scope(stops: list[dict], context_text: str) -> dict:
    """Compatibility wrapper for tests and internal callers: returns the GeoTrust scope dict."""
    scope = GeoTrustService.__new__(GeoTrustService).infer_scope(stops, context_text)
    return {
        **scope.to_dict(),
        "city": scope.fixed_city,
        "province": scope.fixed_province,
        "district": scope.fixed_district,
        "cross_region": scope.cross_city,
    }


def _apply_scope_defaults(stop: dict, scope: GeoScope) -> dict:
    patched = dict(stop)
    if not scope.cross_city and not patched.get("city") and scope.fixed_city:
        patched["city"] = scope.fixed_city
    if not scope.cross_province and not patched.get("province") and scope.fixed_province:
        patched["province"] = scope.fixed_province
    if not scope.cross_district and not patched.get("district") and scope.fixed_district:
        patched["district"] = scope.fixed_district
    return patched


def _thin_route_points(stops: list[dict]) -> list[dict]:
    """同一时间段只保留一个地图主点，其余内部小点保留在行程中但不进地图。"""
    seen: set[tuple[int, str]] = set()
    thinned: list[dict] = []
    for stop in stops:
        patched = dict(stop)
        key = (int(patched.get("day") or 1), str(patched.get("arrival_time") or "").strip())
        include = coerce_include_in_route(patched.get("include_in_route"), patched.get("point_type", "景点"))
        if include and key[1] and key in seen:
            patched["include_in_route"] = False
            patched["hidden_reason"] = "同一时间段内部子点，仅保留说明不进入地图"
        elif include and key[1]:
            seen.add(key)
        thinned.append(patched)
    return thinned


def _latest_user_message(db: Session, session_id) -> str:
    if not session_id:
        return ""
    row = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id)
        .first()
    )
    if not row:
        return ""
    messages = sorted([m for m in row.messages if m.role == "user"], key=lambda m: m.created_at or 0, reverse=True)
    return messages[0].content if messages else ""


def _infer_budget(*texts: str) -> float:
    joined = " ".join(t for t in texts if t)
    # 数字 + 可选单位（k/千/w/万），「预算2K」按 2000 处理
    def with_multiplier(pattern: str) -> float:
        m = re.search(pattern, joined)
        if not m:
            return 0.0
        try:
            num = float(m.group(1))
        except ValueError:
            return 0.0
        unit = (m.group(2) or "").lower() if m.lastindex and m.lastindex >= 2 else ""
        mult = 1000 if unit in ("k", "千") else 10000 if unit in ("w", "万") else 1
        return num * mult

    for pattern in [
        r"预算[^\d]{0,8}(\d+(?:\.\d+)?)\s*([kK千wW万])?",
        r"(\d+(?:\.\d+)?)\s*([kK千wW万])\s*(?:元|块|预算|以内|左右|人均|总预算)?",
    ]:
        value = with_multiplier(pattern)
        if value:
            return value
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:元|块)", joined)
    if m:
        return float(m.group(1))
    return 0.0


def _normalize_stop(stop: dict) -> dict:
    name = clean_place_name(str(stop.get("place_name") or stop.get("name") or ""))
    point_type = normalize_stop_type(str(stop.get("point_type") or stop.get("type") or ""), name)
    include = stop.get("include_in_route")
    if include is None:
        include = default_include_in_route(point_type)
    return {
        "place_name": name,
        "arrival_time": stop.get("arrival_time", ""),
        "day": stop.get("day", 1),
        "reason": stop.get("reason", ""),
        "point_type": point_type,
        "province": str(stop.get("province") or "").strip(),
        "city": str(stop.get("city") or "").strip(),
        "district": str(stop.get("district") or "").strip(),
        "town": str(stop.get("town") or "").strip(),
        "address_query": str(stop.get("address_query") or "").strip(),
        "include_in_route": coerce_include_in_route(include, point_type),
    }


def _address_query(stop: dict, destination: str) -> str:
    explicit = stop.get("address_query") or stop.get("place_name") or ""
    parts = [stop.get("province"), stop.get("city"), stop.get("district"), stop.get("town"), explicit]
    query = "".join(str(part or "").strip() for part in parts)
    if query:
        return query
    return f"{destination} {stop.get('place_name', '')}".strip()


def _stop_admin_terms(stop: dict) -> list[str]:
    return [str(stop.get(key) or "").strip() for key in ("province", "city", "district", "town") if str(stop.get(key) or "").strip()]


@router.post("/{itinerary_id}/items/{item_id}/resolve", response_model=ItineraryOut)
async def resolve_itinerary_item(
    itinerary_id: int,
    item_id: int,
    payload: ItineraryItemResolveRequest,
    db: Session = Depends(get_db),
    actor: dict = Depends(authenticated_actor),
):
    itinerary = owned_itinerary(db, itinerary_id, actor)
    item = next((i for i in itinerary.items if i.id == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="itinerary item not found")

    address = payload.address.strip()
    if not address:
        raise HTTPException(status_code=400, detail="address is required")

    meta = dict(item.meta_json or {})
    province = payload.province.strip() or str(meta.get("province") or "")
    city = payload.city.strip() or str(meta.get("city") or "") or _city_hint(address)
    district = payload.district.strip() or str(meta.get("district") or "")
    town = payload.town.strip() or str(meta.get("town") or "")
    query = "".join(part for part in (province, city, district, town, address) if part)
    city_hint = city or _city_hint(query) or _city_hint(str(itinerary.request_json or {}))

    amap = AmapService()
    coord = await amap.geocode(query, city=city_hint)
    if not coord:
        coord = await amap.search_place(query, city=city_hint)
    if not coord:
        coord = await amap.geocode(address, city=city_hint)
    if not coord:
        coord = await amap.search_place(address, city=city_hint)
    if not coord:
        raise HTTPException(status_code=422, detail="未能定位该地址，请补充更完整的省市区和地点名称")

    terms = [term for term in (province, city, district) if term]
    reverse = await amap.reverse_geocode(coord[0], coord[1])
    mismatch = bool(reverse and terms and not any(term in reverse for term in terms))
    if mismatch:
        raise HTTPException(status_code=422, detail=f"定位结果疑似不在目标区域：{reverse}，请补充更精确地址")

    itinerary.status = "draft"
    item.longitude, item.latitude = coord
    item.verification_status = "pending"
    meta.update(
        {
            "verified_coord": True,
            "needs_user_confirmation": False,
            "address_query": query,
            "user_corrected_address": address,
            "province": province,
            "city": city,
            "district": district,
            "town": town,
        }
    )
    item.meta_json = meta
    itinerary.map_url = ""

    db.commit()
    db.refresh(itinerary)
    return itinerary


@router.post("/{itinerary_id}/confirm", response_model=ItineraryOut)
def confirm_itinerary(itinerary_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    itinerary = owned_itinerary(db, itinerary_id, actor)
    if not itinerary.items:
        raise HTTPException(status_code=409, detail="请先补充行程点位")
    itinerary.status = "confirmed"
    db.commit()
    db.refresh(itinerary)
    return itinerary


@router.post("/{itinerary_id}/amap")
async def create_amap_map(itinerary_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    itinerary = owned_itinerary(db, itinerary_id, actor)
    if itinerary.status != "confirmed":
        raise HTTPException(status_code=409, detail="请先明确确认行程，再生成专属地图")
    try:
        itinerary.map_url = await AmapService().create_trip_map(itinerary)
    except Exception as exc:
        # 记录一次失败的生成尝试，供数据分析统计真实成功率
        db.add(MapExport(itinerary_id=itinerary.id, status="failed", error_message=str(exc)[:500]))
        db.commit()
        raise
    db.add(MapExport(itinerary_id=itinerary.id, status="ok", url=itinerary.map_url))
    db.commit()
    return {"map_url": itinerary.map_url}


@router.post("/{itinerary_id}/duplicate", response_model=ItineraryOut)
def duplicate_itinerary(itinerary_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """复制行程（点位一并复制，重置地图链接）。"""
    src = owned_itinerary(db, itinerary_id, actor)
    copy = Itinerary(
        session_id=src.session_id,
        village_id=src.village_id,
        title=f"{src.title}（副本）",
        status="draft",
        request_json=src.request_json or {},
        score_json=src.score_json or {},
        total_cost=src.total_cost,
        total_minutes=src.total_minutes,
    )
    db.add(copy)
    db.flush()
    for item in src.items:
        db.add(
            ItineraryItem(
                itinerary_id=copy.id,
                resource_id=item.resource_id,
                day=item.day,
                order_no=item.order_no,
                place_name=item.place_name,
                longitude=item.longitude,
                latitude=item.latitude,
                arrival_time=item.arrival_time,
                duration_minutes=item.duration_minutes,
                estimated_cost=item.estimated_cost,
                reservation_status=item.reservation_status,
                verification_status=item.verification_status,
                reason=item.reason,
                meta_json=item.meta_json or {},
            )
        )
    db.commit()
    db.refresh(copy)
    return copy


@router.delete("/{itinerary_id}")
def delete_itinerary(itinerary_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """软删除行程：置为回收站状态并记录删除时间，90 天后自动清除。"""
    from datetime import datetime

    itinerary = owned_itinerary(db, itinerary_id, actor)
    itinerary.status = "deleted"
    itinerary.deleted_at = datetime.now()
    db.commit()
    return {"deleted": itinerary_id, "soft": True}


@router.post("/{itinerary_id}/restore", response_model=ItineraryOut)
def restore_itinerary(itinerary_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """从回收站恢复行程。"""
    itinerary = owned_itinerary(db, itinerary_id, actor, allow_deleted=True)
    if itinerary.status == "deleted":
        itinerary.status = "draft"
        itinerary.map_url = ""
    itinerary.deleted_at = None
    db.commit()
    db.refresh(itinerary)
    return itinerary


@router.delete("/{itinerary_id}/permanent")
def purge_itinerary(itinerary_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """彻底删除行程（回收站中调用），连同点位与版本。"""
    itinerary = owned_itinerary(db, itinerary_id, actor, allow_deleted=True)
    db.query(ItineraryVersion).filter(ItineraryVersion.itinerary_id == itinerary_id).delete(synchronize_session=False)
    db.delete(itinerary)
    db.commit()
    return {"deleted": itinerary_id}


@router.post("/generate-descriptions")
async def generate_descriptions(payload: dict, actor: dict = Depends(authenticated_actor)):
    """为行程点位批量生成/重新生成景点介绍（覆盖已有内容）。

    入参：{"destination": str, "items": [{place_name, region, address}]}
    - 拼接「地区前缀 + 景点名」（如「安徽省黄山市」+「南湖书院」）交给模型，定位更准。
    - 无论点位是否已有介绍，都会重新生成（用户点击即代表要覆盖）。
    返回：{"descriptions": [str, ...]}，与入参 items 顺序一一对应。
    """
    items = payload.get("items") or []
    if not isinstance(items, list) or not items:
        raise HTTPException(status_code=400, detail="items is required")
    destination = str(payload.get("destination") or "").strip()
    llm = LlmService()
    out: list[str] = []
    for item in items:
        item = item or {}
        region = str(item.get("region") or "").strip()
        name = str(item.get("place_name") or "").strip()
        composed = f"{region}{name}".strip() if region else name
        out.append(
            await llm.generate_place_intro(
                composed or name,
                str(item.get("address") or "").strip(),
                destination,
                existing=str(item.get("reason") or "").strip(),
            )
        )
    return {"descriptions": out}


# 注意：本路由必须放在 `/{itinerary_id}` 等动态路由之前，避免被其吞掉
@router.patch("/{itinerary_id}", response_model=ItineraryOut)
def update_itinerary(itinerary_id: int, payload: ItineraryUpdate, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    itinerary = owned_itinerary(db, itinerary_id, actor)

    itinerary.status = "draft"
    itinerary.map_url = ""

    # 编辑前保存当前版本快照，便于回溯
    version_no = db.query(ItineraryVersion).filter(ItineraryVersion.itinerary_id == itinerary_id).count() + 1
    db.add(
        ItineraryVersion(
            itinerary_id=itinerary_id,
            version_no=version_no,
            reason="用户编辑前快照",
            snapshot_json={
                "title": itinerary.title,
                "total_cost": itinerary.total_cost,
                "total_minutes": itinerary.total_minutes,
                "items": [
                    {
                        "day": item.day,
                        "order_no": item.order_no,
                        "place_name": item.place_name,
                        "arrival_time": item.arrival_time,
                        "duration_minutes": item.duration_minutes,
                        "estimated_cost": item.estimated_cost,
                        "reason": item.reason,
                    }
                    for item in itinerary.items
                ],
            },
        )
    )

    if payload.title is not None and payload.title.strip():
        itinerary.title = payload.title.strip()[:160]

    if payload.days is not None or payload.budget is not None or payload.cover_image_url is not None:
        req = dict(itinerary.request_json or {})
        if payload.days is not None:
            req["days"] = max(1, min(30, int(payload.days or 1)))
        if payload.budget is not None:
            req["budget"] = max(0.0, float(payload.budget or 0))
        if payload.cover_image_url is not None:
            req["cover_image_url"] = payload.cover_image_url[:500]
        itinerary.request_json = req

    if payload.items is not None:
        for existing in list(itinerary.items):
            db.delete(existing)
        db.flush()
        for index, item in enumerate(sorted(payload.items, key=lambda x: (x.day, x.order_no)), start=1):
            point_type = normalize_stop_type(item.point_type, item.place_name)
            db.add(
                ItineraryItem(
                    itinerary_id=itinerary_id,
                    resource_id=None,
                    day=item.day,
                    order_no=item.order_no or index,
                    place_name=item.place_name,
                    arrival_time=item.arrival_time,
                    duration_minutes=item.duration_minutes,
                    estimated_cost=item.estimated_cost,
                    reservation_status=item.reservation_status,
                    reason=item.reason,
                    longitude=item.longitude,
                    latitude=item.latitude,
                    meta_json={
                        "edited": True,
                        "point_type": point_type,
                        "include_in_route": item.include_in_route,
                        "region": item.region,
                        "province": item.province,
                        "city": item.city,
                        "district": item.district,
                        "town": item.town,
                        "address_query": item.address_query or item.place_name,
                        "images": [str(u) for u in (item.images or []) if str(u).strip()][:9],
                        "show_in_community": bool(item.show_in_community),
                    },
                )
            )
        itinerary.total_cost = sum(item.estimated_cost for item in payload.items)
        itinerary.total_minutes = sum(item.duration_minutes for item in payload.items)
        # 路线变化后旧的专属地图不再有效，需重新生成
        itinerary.map_url = ""

    db.commit()
    db.refresh(itinerary)
    return itinerary

