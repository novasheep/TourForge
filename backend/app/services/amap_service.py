import asyncio
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import get_settings
from app.models import Itinerary


class AmapService:
    """通过高德官方 MCP Server（Streamable HTTP）生成出行规划专属地图。

    服务地址形如 https://mcp.amap.com/mcp?key=<AMAP_API_KEY>，
    工具 maps_schema_personal_map 接收行程名与每日点位，返回专属地图唤醒链接。
    """

    # 高德 MCP maps_schema_personal_map 候选工具名，按顺序尝试
    TOOL_NAMES = ("maps_schema_personal_map", "personal_map", "official_personal_map")

    def __init__(self):
        self.settings = get_settings()

    async def search_place(self, keywords: str, city: str = "") -> Optional[Tuple[float, float]]:
        """高德 POI 关键字搜索：比地理编码更适合查找景点名称。返回 (经度, 纬度)。"""
        places = await self.search_places(keywords, city=city, offset=1)
        if not places:
            return None
        return places[0].get("longitude"), places[0].get("latitude")

    async def search_places(self, keywords: str, city: str = "", offset: int = 5) -> List[Dict[str, Any]]:
        """高德 POI 关键字搜索候选：用于目的地消歧和同名地点校验。"""
        result = await self.search_places_live(keywords, city=city, limit=offset)
        return result["results"]

    async def search_places_live(self, keywords: str, city: str = "", limit: int = 5) -> Dict[str, Any]:
        """查询高德 Web 服务并保留状态与时间，供可追溯的实时 POI 展示。"""
        queried_at = datetime.now(timezone.utc).isoformat()
        if not keywords.strip():
            return {"status": "invalid_query", "provider": "amap_web_service", "queried_at": queried_at, "results": []}
        if not self.settings.amap_api_key:
            return {"status": "unavailable", "provider": "amap_web_service", "queried_at": queried_at, "results": []}
        try:
            params = {"key": self.settings.amap_api_key, "keywords": keywords.strip(), "offset": max(1, min(limit, 10)), "page": 1}
            if city:
                params["city"] = city
                params["citylimit"] = "true"
            async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
                response = await client.get("https://restapi.amap.com/v3/place/text", params=params)
                response.raise_for_status()
                data = response.json()
            if data.get("status") != "1":
                return {
                    "status": "provider_error",
                    "provider": "amap_web_service",
                    "queried_at": queried_at,
                    "provider_info": data.get("info") or "高德返回查询失败",
                    "infocode": data.get("infocode") or "",
                    "results": [],
                }
            pois = data.get("pois") or []
            results: List[Dict[str, Any]] = []
            for poi in pois:
                location = poi.get("location") or ""
                if "," not in location:
                    continue
                lng, lat = location.split(",", 1)
                adname = poi.get("adname") or ""
                pname = poi.get("pname") or ""
                cityname = poi.get("cityname") or ""
                if isinstance(cityname, list):
                    cityname = ""
                results.append(
                    {
                        "name": poi.get("name") or keywords,
                        "address": poi.get("address") or "",
                        "province": pname,
                        "city": cityname,
                        "district": adname,
                        "longitude": float(lng),
                        "latitude": float(lat),
                        "poi_id": poi.get("id") or "",
                        "type": poi.get("type") or "",
                        "typecode": poi.get("typecode") or "",
                    }
                )
            return {
                "status": "ok" if results else "no_results",
                "provider": "amap_web_service",
                "queried_at": queried_at,
                "results": results,
            }
        except Exception:
            return {
                "status": "request_error",
                "provider": "amap_web_service",
                "queried_at": queried_at,
                "results": [],
            }

    async def geocode(self, address: str, city: str = "") -> Optional[Tuple[float, float]]:
        """高德地理编码：地点名 → (经度, 纬度)。结果入库缓存，命中不再调用 API。失败返回 None。"""
        if not self.settings.amap_api_key or not address:
            return None
        from app.services.amap_cache import cached_call

        async def _fetch() -> Optional[Dict[str, float]]:
            try:
                params = {"key": self.settings.amap_api_key, "address": address}
                if city:
                    params["city"] = city
                async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
                    response = await client.get("https://restapi.amap.com/v3/geocode/geo", params=params)
                    response.raise_for_status()
                    data = response.json()
                if data.get("status") != "1" or not data.get("geocodes"):
                    return None
                location = data["geocodes"][0].get("location") or ""
                lng, lat = location.split(",")
                return {"lng": float(lng), "lat": float(lat)}
            except Exception:
                return None

        res = await cached_call("geocode", {"address": address, "city": city}, _fetch)
        if isinstance(res, dict) and "lng" in res:
            return (res["lng"], res["lat"])
        return None

    async def reverse_geocode(self, longitude: float, latitude: float) -> str:
        """高德逆地理编码：经纬度 → 「省市区街道」文本。结果入库缓存。失败返回空串。"""
        if not self.settings.amap_api_key:
            return ""
        from app.services.amap_cache import cached_call

        async def _fetch() -> str:
            try:
                async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
                    response = await client.get(
                        "https://restapi.amap.com/v3/geocode/regeo",
                        params={
                            "key": self.settings.amap_api_key,
                            "location": f"{longitude},{latitude}",
                            "extensions": "base",
                        },
                    )
                    response.raise_for_status()
                    data = response.json()
                if data.get("status") != "1":
                    return ""
                comp = (data.get("regeocode") or {}).get("addressComponent") or {}
                parts = [comp.get("province"), comp.get("city"), comp.get("district"), comp.get("township")]
                seen: list[str] = []
                for part in parts:
                    part = (part or "").strip()
                    if part and isinstance(part, str) and part not in seen:
                        seen.append(part)
                return "".join(seen)
            except Exception:
                return ""

        res = await cached_call("regeo", {"lng": round(longitude, 6), "lat": round(latitude, 6)}, _fetch)
        return res if isinstance(res, str) else ""

    async def weather_forecast(self, longitude: float, latitude: float) -> Dict[str, Any]:
        """高德天气查询：按坐标取 adcode，再查未来预报。结果入库缓存（TTL 6 小时）。"""
        if not self.settings.amap_api_key:
            return {}
        from app.services.amap_cache import cached_call

        async def _fetch() -> Dict[str, Any]:
            adcode = ""
            province = city = ""
            try:
                async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
                    regeo = await client.get(
                        "https://restapi.amap.com/v3/geocode/regeo",
                        params={"key": self.settings.amap_api_key, "location": self._coord((longitude, latitude)), "extensions": "base"},
                    )
                    regeo.raise_for_status()
                    rdata = regeo.json()
                if rdata.get("status") != "1":
                    return {}
                comp = (rdata.get("regeocode") or {}).get("addressComponent") or {}
                adcode = str(comp.get("adcode") or "")
                province = str(comp.get("province") or "")
                city = str(comp.get("city") or province)
                if not adcode:
                    return {}
                async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
                    weather = await client.get(
                        "https://restapi.amap.com/v3/weather/weatherInfo",
                        params={"key": self.settings.amap_api_key, "city": adcode, "extensions": "all"},
                    )
                    weather.raise_for_status()
                    wdata = weather.json()
                if wdata.get("status") != "1":
                    return {}
                forecast = (wdata.get("forecasts") or [{}])[0]
                casts = forecast.get("casts") or []
                return {
                    "adcode": adcode,
                    "province": province,
                    "city": forecast.get("city") or city,
                    "casts": [
                        {
                            "date": c.get("date"),
                            "day_weather": c.get("dayweather"),
                            "night_weather": c.get("nightweather"),
                            "day_temp": self._to_int(c.get("daytemp")),
                            "night_temp": self._to_int(c.get("nighttemp")),
                            "day_wind": c.get("daywind"),
                            "night_wind": c.get("nightwind"),
                        }
                        for c in casts
                    ],
                }
            except Exception:
                return {}

        res = await cached_call("weather", {"lng": round(longitude, 4), "lat": round(latitude, 4)}, _fetch, ttl_seconds=6 * 3600)
        return res if isinstance(res, dict) else {}

    async def plan_route(
        self,
        origin: Tuple[float, float],
        destination: Tuple[float, float],
        mode: str = "driving",
        city: str = "",
    ) -> Dict[str, Any]:
        """高德 Web 服务路线规划：返回两点间真实路线距离、耗时与 polyline。

        origin/destination 使用 (经度, 纬度)。当前优先支持 walking/driving/transit，
        失败时返回 status=failed 或 unavailable，调用方不得把失败结果当作真实路线。
        """
        if not self.settings.amap_api_key:
            return {"status": "unavailable", "error": "AMAP_API_KEY 未配置"}
        if not self._valid_coord(origin) or not self._valid_coord(destination):
            return {"status": "failed", "error": "起终点坐标无效"}
        # 同一点位（如餐厅就在酒店内）：高德会拒绝同起终点规划，直接返回零距离
        if abs(origin[0] - destination[0]) < 1e-6 and abs(origin[1] - destination[1]) < 1e-6:
            return {
                "status": "ok",
                "mode": self._normalize_route_mode(mode),
                "distance_meters": 0,
                "duration_seconds": 0,
                "polyline": "",
                "cost": 0,
                "same_point": True,
            }

        normalized_mode = self._normalize_route_mode(mode)
        params: Dict[str, Any] = {
            "key": self.settings.amap_api_key,
            "origin": self._coord(origin),
            "destination": self._coord(destination),
            "output": "json",
        }
        if normalized_mode == "driving":
            endpoint = "https://restapi.amap.com/v3/direction/driving"
            params["strategy"] = "32"
            params["extensions"] = "base"
        elif normalized_mode == "walking":
            endpoint = "https://restapi.amap.com/v3/direction/walking"
        elif normalized_mode == "transit":
            endpoint = "https://restapi.amap.com/v3/direction/transit/integrated"
            params["city"] = city or ""
        else:
            endpoint = "https://restapi.amap.com/v3/direction/driving"

        try:
            async with httpx.AsyncClient(timeout=12, trust_env=False) as client:
                response = await client.get(endpoint, params=params)
                response.raise_for_status()
                data = response.json()
        except Exception as exc:
            return {"status": "failed", "error": f"高德路线规划请求失败：{exc}"}

        if data.get("status") != "1":
            return {
                "status": "failed",
                "error": data.get("info") or "高德路线规划失败",
                "infocode": data.get("infocode") or "",
                "provider_payload": data,
            }
        parsed = self._parse_route_payload(data, normalized_mode)
        parsed.update(
            {
                "status": "ok",
                "provider": "amap",
                "mode": normalized_mode,
                "origin": {"longitude": origin[0], "latitude": origin[1]},
                "destination": {"longitude": destination[0], "latitude": destination[1]},
            }
        )
        return parsed

    async def plan_route_legs(
        self,
        points: List[Dict[str, Any]],
        mode: str = "driving",
        city: str = "",
    ) -> Dict[str, Any]:
        """按点位顺序计算相邻路段，供算法指标和地图路线展示复用。"""
        valid_points = [
            point
            for point in points
            if self._valid_coord((float(point.get("longitude") or 0), float(point.get("latitude") or 0)))
        ]
        if len(valid_points) < 2:
            return {"status": "failed", "error": "至少需要两个有效点位", "legs": [], "total_distance_meters": 0, "total_duration_seconds": 0}

        legs: List[Dict[str, Any]] = []
        total_distance = 0
        total_duration = 0
        failed = False
        for index in range(len(valid_points) - 1):
            start = valid_points[index]
            end = valid_points[index + 1]
            leg = await self.plan_route(
                (float(start["longitude"]), float(start["latitude"])),
                (float(end["longitude"]), float(end["latitude"])),
                mode=mode,
                city=city,
            )
            leg.update(
                {
                    "from_index": index,
                    "to_index": index + 1,
                    "from_name": start.get("name") or start.get("place_name") or "",
                    "to_name": end.get("name") or end.get("place_name") or "",
                }
            )
            if leg.get("status") == "ok":
                total_distance += int(leg.get("distance_meters") or 0)
                total_duration += int(leg.get("duration_seconds") or 0)
            else:
                failed = True
            legs.append(leg)
        return {
            "status": "partial_failed" if failed else "ok",
            "provider": "amap",
            "mode": self._normalize_route_mode(mode),
            "legs": legs,
            "total_distance_meters": total_distance,
            "total_duration_seconds": total_duration,
            "total_duration_minutes": round(total_duration / 60, 1) if total_duration else 0,
        }

    async def plan_route_legs_multi(
        self,
        points: List[Dict[str, Any]],
        mode: str = "driving",
        city: str = "",
        extra_modes: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """按点位顺序计算相邻路段，并为每段附带步行/驾车/公交地铁的耗时与费用。

        主模式（mode）给出绘制用的 polyline 与总距离/总耗时；extra_modes 的每种方式
        作为 options 附在每段上，供前端展示「步行/驾车/公交地铁 约xx分钟，公交预计x元」。
        """
        valid_points = [
            point
            for point in points
            if self._valid_coord((float(point.get("longitude") or 0), float(point.get("latitude") or 0)))
        ]
        if len(valid_points) < 2:
            return {"status": "failed", "error": "至少需要两个有效点位", "legs": [], "total_distance_meters": 0, "total_duration_seconds": 0}

        primary = self._normalize_route_mode(mode)
        modes = [primary]
        for m in extra_modes or []:
            normalized = self._normalize_route_mode(m)
            if normalized not in modes:
                modes.append(normalized)

        legs: List[Dict[str, Any]] = []
        total_distance = 0
        total_duration = 0
        failed = False
        for index in range(len(valid_points) - 1):
            start = valid_points[index]
            end = valid_points[index + 1]
            origin = (float(start["longitude"]), float(start["latitude"]))
            dest = (float(end["longitude"]), float(end["latitude"]))

            # 各模式串行请求：高德个人 key 有 QPS 限制，并发模式 + 多路段叠加会触发限流，
            # 表现为无错误信息的 failed；串行并配合重试更稳定。
            results: List[Any] = []
            for m in modes:
                res = await self.plan_route(origin, dest, mode=m, city=city)
                if isinstance(res, dict) and res.get("status") != "ok":
                    await asyncio.sleep(0.4)
                    res = await self.plan_route(origin, dest, mode=m, city=city)
                results.append(res)
            primary_result = results[0] if results and isinstance(results[0], dict) else {"status": "failed"}
            # 主模式偶发失败（高德并发限流）时再串行重试一次，避免整条路线被判为部分失败
            if primary_result.get("status") != "ok":
                await asyncio.sleep(0.5)
                retry = await self.plan_route(origin, dest, mode=modes[0], city=city)
                if retry.get("status") == "ok":
                    primary_result = retry
                    results = [retry, *results[1:]]
            options = []
            option_polylines: List[str] = []
            for m, res in zip(modes, results):
                if isinstance(res, Exception) or res.get("status") != "ok":
                    continue
                poly = res.get("polyline") or ""
                if poly:
                    option_polylines.append(str(poly))
                options.append(
                    {
                        "mode": m,
                        "distance_meters": int(res.get("distance_meters") or 0),
                        "duration_seconds": int(res.get("duration_seconds") or 0),
                        "duration_minutes": int(round((res.get("duration_seconds") or 0) / 60)),
                        "cost": round(float(res.get("cost") or 0), 1),
                    }
                )
            leg = dict(primary_result)
            # 高德公交路线不返回整段 polyline：借用其他出行方式（驾车/步行）的路径绘制，避免地图上没有连线
            if not (leg.get("polyline") or "").strip() and option_polylines:
                leg["polyline"] = option_polylines[0]
            leg.update(
                {
                    "from_index": index,
                    "to_index": index + 1,
                    "from_name": start.get("name") or start.get("place_name") or "",
                    "to_name": end.get("name") or end.get("place_name") or "",
                    "options": options,
                }
            )
            if leg.get("status") == "ok":
                total_distance += int(leg.get("distance_meters") or 0)
                total_duration += int(leg.get("duration_seconds") or 0)
            else:
                failed = True
            legs.append(leg)
        return {
            "status": "partial_failed" if failed else "ok",
            "provider": "amap",
            "mode": primary,
            "legs": legs,
            "total_distance_meters": total_distance,
            "total_duration_seconds": total_duration,
            "total_duration_minutes": round(total_duration / 60, 1) if total_duration else 0,
        }

    def _endpoint(self) -> str:
        base = (self.settings.amap_mcp_url or "https://mcp.amap.com/mcp").strip()
        if not base:
            return ""
        if self.settings.amap_api_key and "key=" not in base:
            base = f"{base}{'&' if '?' in base else '?'}key={self.settings.amap_api_key}"
        return base

    async def create_trip_map(self, itinerary: Itinerary) -> str:
        endpoint = self._endpoint()
        if not endpoint or "key=" not in endpoint:
            return self._fallback(itinerary)

        # 优先使用资源坐标真实点位，缺失时用地点名称
        waypoints: List[Dict[str, Any]] = []
        for item in itinerary.items:
            meta = item.meta_json or {}
            if meta.get("include_in_route") is False:
                continue
            if item.verification_status == "failed" or meta.get("needs_user_confirmation"):
                continue
            point: Dict[str, Any] = {"name": item.place_name}
            if meta.get("longitude") and meta.get("latitude"):
                point["longitude"] = meta["longitude"]
                point["latitude"] = meta["latitude"]
            elif item.longitude and item.latitude:
                point["longitude"] = item.longitude
                point["latitude"] = item.latitude
            waypoints.append(point)

        name = itinerary.title or "乡见·共生专属行程"
        args_variants = [
            {"name": name, "waypoints": waypoints, "day_count": max((i.day for i in itinerary.items), default=1)},
            {"name": name, "daily_plans": [{"day": 1, "description": name, "waypoints": waypoints}]},
            {"name": name, "waypoints": [w["name"] for w in waypoints]},
        ]

        tool_name = await self._list_tool_name(endpoint) or self.TOOL_NAMES[0]
        async with httpx.AsyncClient(timeout=30, trust_env=False) as client:
            for args in args_variants:
                try:
                    result = await self._call_tool(client, endpoint, tool_name, args)
                    url = self._extract_url(result)
                    if url:
                        return url
                except Exception:
                    continue
        return self._fallback(itinerary)

    def _normalize_route_mode(self, mode: str) -> str:
        value = (mode or "").strip().lower()
        if value in {"walk", "walking", "步行"}:
            return "walking"
        if value in {"bus", "metro", "public", "transit", "公共交通", "公交", "地铁"}:
            return "transit"
        return "driving"

    def _valid_coord(self, coord: Tuple[float, float]) -> bool:
        lng, lat = coord
        return -180 <= float(lng) <= 180 and -90 <= float(lat) <= 90 and bool(float(lng)) and bool(float(lat))

    def _coord(self, coord: Tuple[float, float]) -> str:
        return f"{float(coord[0]):.6f},{float(coord[1]):.6f}"

    def _parse_route_payload(self, data: Dict[str, Any], mode: str) -> Dict[str, Any]:
        route = data.get("route") or {}
        if mode == "transit":
            plans = route.get("transits") or []
            plan = plans[0] if plans else {}
            distance = self._to_int(plan.get("distance") or route.get("distance"))
            duration = self._to_int(plan.get("duration"))
            cost = self._to_float(plan.get("cost"))
            polylines: List[str] = []
            for segment in plan.get("segments") or []:
                walking = segment.get("walking") or {}
                for step in walking.get("steps") or []:
                    if step.get("polyline"):
                        polylines.append(step["polyline"])
                bus = segment.get("bus") or {}
                for line in bus.get("buslines") or []:
                    if line.get("polyline"):
                        polylines.append(line["polyline"])
            return {
                "distance_meters": distance,
                "duration_seconds": duration,
                "duration_minutes": round(duration / 60, 1) if duration else 0,
                "cost": cost,
                "polyline": ";".join(polylines),
                "step_count": len(polylines),
            }

        paths = route.get("paths") or []
        path = paths[0] if paths else {}
        distance = self._to_int(path.get("distance") or route.get("distance"))
        duration = self._to_int(path.get("duration"))
        steps = path.get("steps") or []
        polylines = [step.get("polyline") for step in steps if step.get("polyline")]
        return {
            "distance_meters": distance,
            "duration_seconds": duration,
            "duration_minutes": round(duration / 60, 1) if duration else 0,
            "cost": self._to_float(path.get("tolls")),
            "polyline": ";".join(polylines),
            "step_count": len(steps),
        }

    def _to_int(self, value: Any) -> int:
        try:
            return int(float(value or 0))
        except Exception:
            return 0

    def _to_float(self, value: Any) -> float:
        try:
            return float(value or 0)
        except Exception:
            return 0.0

    async def _rpc(self, client: httpx.AsyncClient, endpoint: str, method: str, params: Dict[str, Any]) -> Dict[str, Any]:
        response = await client.post(
            endpoint,
            json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
            headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream"},
        )
        response.raise_for_status()
        return self._parse(response)

    def _parse(self, response: httpx.Response) -> Dict[str, Any]:
        content_type = response.headers.get("content-type", "")
        if "text/event-stream" in content_type:
            for line in response.text.splitlines():
                if line.startswith("data:"):
                    try:
                        return json.loads(line[5:].strip())
                    except Exception:
                        continue
            return {}
        return response.json()

    async def _list_tool_name(self, endpoint: str) -> Optional[str]:
        try:
            async with httpx.AsyncClient(timeout=20, trust_env=False) as client:
                data = await self._rpc(client, endpoint, "tools/list", {})
            tools = (data.get("result") or {}).get("tools") or []
            names = [tool.get("name", "") for tool in tools]
            for candidate in self.TOOL_NAMES:
                if candidate in names:
                    return candidate
            # 名字里带 map 的工具兜底
            for name in names:
                if "map" in name.lower():
                    return name
        except Exception:
            return None
        return None

    async def _call_tool(self, client: httpx.AsyncClient, endpoint: str, tool_name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        response = await client.post(
            endpoint,
            json={"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": tool_name, "arguments": args}},
            headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream"},
        )
        response.raise_for_status()
        return self._parse(response)

    def _extract_url(self, result: Dict[str, Any]) -> str:
        payload = result.get("result") if isinstance(result.get("result"), dict) else result
        if isinstance(payload, dict) and isinstance(payload.get("content"), list):
            for block in payload["content"]:
                text = block.get("text") if isinstance(block, dict) else None
                if text:
                    try:
                        parsed = json.loads(text)
                        url = self._deep_url(parsed)
                        if url:
                            return url
                    except Exception:
                        if "http" in text:
                            return self._first_url(text)
        url = self._deep_url(payload)
        return url or self._deep_url(result)

    def _deep_url(self, data: Any) -> str:
        if isinstance(data, dict):
            for key in ("map_url", "url", "link", "map_link", "short_url", "scheme_url"):
                value = data.get(key)
                if isinstance(value, str) and value.startswith("http"):
                    return value
            for value in data.values():
                found = self._deep_url(value)
                if found:
                    return found
        elif isinstance(data, list):
            for item in data:
                found = self._deep_url(item)
                if found:
                    return found
        elif isinstance(data, str) and data.startswith("http"):
            return data
        return ""

    def _first_url(self, text: str) -> str:
        for token in text.replace("(", " ").replace(")", " ").replace('"', " ").split():
            if token.startswith("http"):
                return token
        return ""

    def _fallback(self, itinerary: Itinerary) -> str:
        # 未配置高德 Key 时，返回高德搜索唤醒链接，保证功能可用
        from urllib.parse import quote
        return f"https://uri.amap.com/search?keyword={quote(itinerary.title or '乡村旅行')}"
