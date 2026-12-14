"""路线规划缓存：按「作用域 + 点位指纹」读写高德路线结果，减少外部 API 调用。"""

import hashlib
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models import RoutePlan
from app.services.amap_service import AmapService


def route_fingerprint(points: List[Dict[str, Any]], mode: str, multi: bool = False) -> str:
    """点位顺序 + 坐标 + 交通方式 + 是否多模式 → 指纹；任一变化即视为缓存失效。"""
    parts = [mode, "multi" if multi else "single"]
    for point in points:
        lng = float(point.get("longitude") or 0)
        lat = float(point.get("latitude") or 0)
        parts.append(f"{lng:.6f},{lat:.6f}")
    return hashlib.md5("|".join(parts).encode("utf-8")).hexdigest()


def _leg_for_cache(leg: Dict[str, Any]) -> Dict[str, Any]:
    """只保留前端绘制与展示需要的字段，含起终点坐标供生成导航链接。"""
    return {
        "from_index": leg.get("from_index"),
        "to_index": leg.get("to_index"),
        "from_name": leg.get("from_name", ""),
        "to_name": leg.get("to_name", ""),
        "status": leg.get("status", ""),
        "distance_meters": int(leg.get("distance_meters") or 0),
        "duration_seconds": int(leg.get("duration_seconds") or 0),
        "duration_minutes": int(round((leg.get("duration_seconds") or 0) / 60)),
        "polyline": leg.get("polyline") or "",
        "from_longitude": leg.get("from_longitude"),
        "from_latitude": leg.get("from_latitude"),
        "to_longitude": leg.get("to_longitude"),
        "to_latitude": leg.get("to_latitude"),
        # 各交通方式耗时/费用（步行/驾车/公交地铁），供前端交通行展示
        "options": leg.get("options") or [],
    }


def _attach_coords(legs: List[Dict[str, Any]], points: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """把起点/终点坐标补进每条 leg（高德原始返回不含，前端导航链接需要）。"""
    for leg in legs:
        fi, ti = leg.get("from_index"), leg.get("to_index")
        if isinstance(fi, int) and 0 <= fi < len(points):
            leg["from_longitude"] = float(points[fi].get("longitude") or 0)
            leg["from_latitude"] = float(points[fi].get("latitude") or 0)
        if isinstance(ti, int) and 0 <= ti < len(points):
            leg["to_longitude"] = float(points[ti].get("longitude") or 0)
            leg["to_latitude"] = float(points[ti].get("latitude") or 0)
    return legs


def get_cached_route(
    db: Session, scope_type: str, scope_id: int, day: int, mode: str, fingerprint: str
) -> Optional[Dict[str, Any]]:
    if not scope_type or not scope_id:
        return None
    row = (
        db.query(RoutePlan)
        .filter(
            RoutePlan.scope_type == scope_type,
            RoutePlan.scope_id == scope_id,
            RoutePlan.day == day,
            RoutePlan.mode == mode,
            RoutePlan.fingerprint == fingerprint,
        )
        .order_by(RoutePlan.updated_at.desc())
        .first()
    )
    if not row:
        return None
    return _row_to_payload(row, cached=True)


def get_cached_route_by_fingerprint(
    db: Session, scope_type: str, scope_id: int, mode: str, fingerprint: str
) -> Optional[Dict[str, Any]]:
    """按点位指纹匹配（忽略天）：供公开页面复用同一路线的缓存，无论它是哪天生成的。"""
    if not scope_type or not scope_id:
        return None
    row = (
        db.query(RoutePlan)
        .filter(
            RoutePlan.scope_type == scope_type,
            RoutePlan.scope_id == scope_id,
            RoutePlan.mode == mode,
            RoutePlan.fingerprint == fingerprint,
        )
        .order_by(RoutePlan.updated_at.desc())
        .first()
    )
    if not row:
        return None
    return _row_to_payload(row, cached=True)


def _row_to_payload(row: RoutePlan, cached: bool) -> Dict[str, Any]:
    legs = row.legs_json if isinstance(row.legs_json, list) else []
    return {
        "status": row.status,
        "provider": row.provider,
        "mode": row.mode,
        "legs": legs,
        "total_distance_meters": row.total_distance_meters,
        "total_duration_seconds": row.total_duration_seconds,
        "total_duration_minutes": round(row.total_duration_seconds / 60, 1) if row.total_duration_seconds else 0,
        "cached": cached,
        "updated_at": row.updated_at.isoformat() if row.updated_at else "",
    }


def save_route(
    db: Session,
    *,
    scope_type: str,
    scope_id: int,
    day: int,
    mode: str,
    fingerprint: str,
    points: List[Dict[str, Any]],
    result: Dict[str, Any],
) -> Dict[str, Any]:
    """把规划结果写入缓存（同作用域旧记录覆盖），返回带 cached=False 的响应体。"""
    legs = _attach_coords(list(result.get("legs") or []), points)
    cached_legs = [_leg_for_cache(leg) for leg in legs]
    normalized_mode = result.get("mode") or mode
    if not (scope_type and scope_id):
        # 无作用域：不落库，直接返回实时结果
        return {
            **result,
            "legs": legs,
            "cached": False,
        }
    # 按「作用域 + 天 + 模式 + 点位指纹」定位缓存行：同一村不同算法的点位集各自成行，
    # 互相不覆盖，重复运行同一实验才能命中缓存（否则只有最后一个集合的路线能留下）。
    row = (
        db.query(RoutePlan)
        .filter(
            RoutePlan.scope_type == scope_type,
            RoutePlan.scope_id == scope_id,
            RoutePlan.day == day,
            RoutePlan.mode == normalized_mode,
            RoutePlan.fingerprint == fingerprint,
        )
        .first()
    )
    if row is None:
        row = RoutePlan(scope_type=scope_type, scope_id=scope_id, day=day, mode=normalized_mode, fingerprint=fingerprint)
        db.add(row)
    row.provider = result.get("provider") or "amap"
    row.status = result.get("status") or "ok"
    row.legs_json = cached_legs
    row.total_distance_meters = int(result.get("total_distance_meters") or 0)
    row.total_duration_seconds = int(result.get("total_duration_seconds") or 0)
    row.error_message = str(result.get("error") or "")
    db.commit()
    db.refresh(row)
    return _row_to_payload(row, cached=False)


async def plan_or_cache(
    db: Session,
    *,
    points: List[Dict[str, Any]],
    mode: str,
    city: str,
    scope_type: str = "",
    scope_id: int = 0,
    day: int = 0,
    refresh: bool = False,
    multi: bool = True,
) -> Dict[str, Any]:
    """核心入口：命中缓存直接返回；否则调用高德并写回缓存。

    multi=True 时对每段同时计算步行/驾车/公交地铁（含费用），缓存后供前端展示。
    """
    normalized_mode = AmapService()._normalize_route_mode(mode)
    fingerprint = route_fingerprint(points, normalized_mode, multi=multi)
    if not refresh:
        cached = get_cached_route(db, scope_type, scope_id, day, normalized_mode, fingerprint)
        if cached is not None:
            return cached
    service = AmapService()
    if multi:
        extra = [m for m in ("walking", "driving", "transit") if m != normalized_mode]
        result = await service.plan_route_legs_multi(points, mode=normalized_mode, city=city, extra_modes=extra)
    else:
        result = await service.plan_route_legs(points, mode=normalized_mode, city=city)
    return save_route(
        db,
        scope_type=scope_type,
        scope_id=scope_id,
        day=day,
        mode=normalized_mode,
        fingerprint=fingerprint,
        points=points,
        result=result,
    )
