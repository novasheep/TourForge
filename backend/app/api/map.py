import hashlib

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.auth import current_actor
from app.core.database import get_db
from app.schemas.common import RoutePlanRequest
from app.services.amap_service import AmapService
from app.services.route_cache_service import get_cached_route, plan_or_cache
from app.services.private_access import owned_itinerary

router = APIRouter(prefix="/map", tags=["map"])


def _community_points(db: Session, post_id: int, day: int = 0):
    from app.api.community import get_published_itinerary

    published = get_published_itinerary(post_id, db)
    items = sorted(published["items"], key=lambda item: (item["day"], item["order_no"], item["id"]))
    return [dict(name=item["place_name"], longitude=item["longitude"], latitude=item["latitude"])
            for item in items if (not day or item["day"] == day)
            and item["longitude"] and item["latitude"] and item["verification_status"] != "failed"]


def _js_security_code(secret: str, content: str) -> str:
    """高德 JS API 2.0 安全密钥计算：md5(md5(content) + secret)。"""
    md5 = hashlib.md5(content.encode("utf-8")).hexdigest()
    return hashlib.md5((md5 + secret).encode("utf-8")).hexdigest()


@router.get("/js-security")
def js_security():
    """返回前端加载高德 JS API 所需的 Key 与安全密钥。"""
    settings = get_settings()
    if not settings.js_api_secret:
        return {"enabled": False, "js_key": settings.js_api_key or ""}
    return {
        "enabled": True,
        "js_key": settings.js_api_key or "",
        "security_code": _js_security_code(settings.js_api_secret, settings.js_api_key),
    }


@router.get("/place-search")
async def place_search(keyword: str = "", city: str = "", limit: int = 8):
    """高德 POI 关键字联想：返回候选地点（含省市区、经纬度），供地址自动补全使用。"""
    if not keyword.strip():
        return []
    return await AmapService().search_places(keyword.strip(), city=city.strip(), offset=max(1, min(limit, 10)))


@router.post("/route")
async def route_plan(
    payload: RoutePlanRequest,
    db: Session = Depends(get_db),
    actor: dict = Depends(current_actor),
):
    """高德 Web 服务真实路线规划：按点位顺序返回相邻路段距离、耗时和 polyline。

    传入 scope_type/scope_id 时按「作用域 + 点位指纹」缓存结果，命中缓存不调用高德；
    refresh=true 强制重算并写回。该接口使用服务端 AMAP_API_KEY，不向前端暴露 Key；
    未登录用户不可调用，避免消耗配额。
    """
    if not actor.get("user_id"):
        raise HTTPException(status_code=403, detail="请先登录后再请求路线规划")
    points = [point.model_dump() for point in payload.points]
    if payload.scope_type == "community_post":
        # Only the current published projection can populate this public cache.
        points = _community_points(db, payload.scope_id, payload.day)
        if len(points) < 2:
            return {"status": "empty", "legs": [], "cached": False}
    elif payload.scope_type == "itinerary":
        owned_itinerary(db, payload.scope_id, actor)
    elif payload.scope_type:
        # Public village/post route caches must not be overwritten by visitors.
        if "admin" not in (actor.get("roles") or []) and "resource:manage" not in actor.get("permissions", []):
            raise HTTPException(status_code=403, detail="无权写入公开路线缓存")
    return await plan_or_cache(
        db,
        points=points,
        mode=payload.mode,
        city=payload.city,
        scope_type=payload.scope_type,
        scope_id=payload.scope_id,
        day=payload.day,
        refresh=payload.refresh,
    )


@router.get("/route/cached")
def get_route_cached(
    scope_type: str,
    scope_id: int,
    mode: str = "driving",
    day: int = 0,
    points: str = "",
    db: Session = Depends(get_db),
    actor: dict = Depends(current_actor),
):
    """只读缓存：公开读取该作用域的路线，不调用高德、不需要登录。

    供社区帖、乡村详情等公开页面展示真实路线与交通耗时。传入 points
    （`name:lng:lat|...`）时按点位指纹精确匹配，命中任意一天生成的同一路线缓存；
    否则退化为按作用域取最近一条。无缓存返回 empty，前端回退为点位直连。
    """
    from app.models import RoutePlan
    from app.services.route_cache_service import get_cached_route_by_fingerprint, route_fingerprint

    if scope_type == "itinerary":
        owned_itinerary(db, scope_id, actor)
    elif scope_type == "community_post":
        # Recompute the fingerprint from current visible points: revoked posts,
        # hidden stops and stale private caches must never be returned.
        public_points = _community_points(db, scope_id, day)
        for multi in (True, False):
            hit = get_cached_route_by_fingerprint(db, scope_type, scope_id, mode,
                                                 route_fingerprint(public_points, mode, multi=multi))
            if hit is not None:
                return hit
        return {"status": "empty", "legs": [], "cached": False}
    elif scope_type != "village":
        raise HTTPException(status_code=400, detail="unsupported public route scope")

    if points:
        parsed = []
        for chunk in filter(None, points.split("|")):
            parts = chunk.rsplit(":", 2)
            if len(parts) != 3:
                continue
            try:
                parsed.append({"name": parts[0], "longitude": float(parts[1]), "latitude": float(parts[2])})
            except ValueError:
                continue
        # 先按多模式指纹匹配（当前写入端默认），再回退到单模式指纹（兼容旧缓存）
        for multi in (True, False):
            hit = get_cached_route_by_fingerprint(db, scope_type, scope_id, mode, route_fingerprint(parsed, mode, multi=multi))
            if hit is not None:
                return hit
        return {"status": "empty", "legs": [], "cached": False}

    row = (
        db.query(RoutePlan)
        .filter(
            RoutePlan.scope_type == scope_type,
            RoutePlan.scope_id == scope_id,
            RoutePlan.day == day,
            RoutePlan.mode == mode,
        )
        .order_by(RoutePlan.updated_at.desc())
        .first()
    )
    if row is None:
        return {"status": "empty", "legs": [], "cached": False}
    legs = row.legs_json if isinstance(row.legs_json, list) else []
    return {
        "status": row.status,
        "provider": row.provider,
        "mode": row.mode,
        "legs": legs,
        "total_distance_meters": row.total_distance_meters,
        "total_duration_seconds": row.total_duration_seconds,
        "total_duration_minutes": round(row.total_duration_seconds / 60, 1) if row.total_duration_seconds else 0,
        "cached": True,
        "updated_at": row.updated_at.isoformat() if row.updated_at else "",
    }
