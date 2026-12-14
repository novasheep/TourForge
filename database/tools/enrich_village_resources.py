"""Enrich villages with real scenic spots, photos (MinIO), coordinates and transport-hub distances.

数据来源：高德 Web 服务（周边搜索 + POI 详情）。每个乡村采集 10-20 个真实景点，
下载其真实照片上传到 MinIO 并写回 cover_image_url，同时记录评分（热度）与到最近
火车站/高铁站/地铁站的距离。幂等：可重复运行，按 amap_poi_id / 名称去重。
"""

from __future__ import annotations

import argparse
import hashlib
import math
import ssl
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models import Resource, Village  # noqa: E402
from app.services.seed_service import _ensure_runtime_columns  # noqa: E402
from app.services.storage_service import StorageService  # noqa: E402

AMAP_AROUND = "https://restapi.amap.com/v3/place/around"
AMAP_TEXT = "https://restapi.amap.com/v3/place/text"

# 景点/文化/公园类 POI 类型编码
SCENIC_TYPES = "110000|110100|110200"
# 交通枢纽检索关键字 → 归一化类型
HUB_KEYWORDS = [("火车站", "火车站"), ("地铁站", "地铁站")]

USER_AGENT = "Mozilla/5.0 (compatible; XiangjianBot/1.0)"

_SSL_CTX = ssl.create_default_context()
_SSL_CTX_INSECURE = ssl.create_default_context()
_SSL_CTX_INSECURE.check_hostname = False
_SSL_CTX_INSECURE.verify_mode = ssl.CERT_NONE


def _http_json(url: str, timeout: int = 15):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        import json

        return json.loads(resp.read().decode("utf-8"))


def _amap_key() -> str:
    key = get_settings().amap_api_key
    if not key:
        raise RuntimeError("AMAP_API_KEY 未配置")
    return key


def haversine_meters(lng1: float, lat1: float, lng2: float, lat2: float) -> int:
    """两点球面距离（米）。"""
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return int(2 * r * math.asin(math.sqrt(a)))


def classify_type(amap_type: str) -> str:
    """高德 type 字符串 → 前台资源类型。"""
    t = amap_type or ""
    if any(k in t for k in ("公园", "自然", "山", "湖", "瀑布", "溪", "森林", "湿地", "花", "观景")):
        return "nature"
    if any(k in t for k in ("餐饮", "美食", "小吃", "农家")):
        return "food"
    if any(k in t for k in ("住宿", "民宿", "酒店", "客栈")):
        return "homestay"
    if any(k in t for k in ("咖啡", "茶", "酒吧")):
        return "cafe"
    if any(k in t for k in ("手作", "作坊", "体验", "工坊")):
        return "workshop"
    return "culture"


def around_search(key: str, lng: float, lat: float, *, keywords: str = "", types: str = "", radius: int = 20000, offset: int = 25, page: int = 1) -> list:
    params = {
        "key": key,
        "location": f"{lng},{lat}",
        "radius": str(radius),
        "offset": str(min(offset, 25)),
        "page": str(page),
        "extensions": "all",
    }
    if keywords:
        params["keywords"] = keywords
    if types:
        params["types"] = types
    data = _http_json(AMAP_AROUND + "?" + urllib.parse.urlencode(params))
    if data.get("status") != "1":
        return []
    return data.get("pois") or []


def text_search(key: str, keywords: str, city: str = "") -> list:
    params = {"key": key, "keywords": keywords, "offset": "5", "page": "1", "extensions": "all"}
    if city:
        params["city"] = city
        params["citylimit"] = "true"
    data = _http_json(AMAP_TEXT + "?" + urllib.parse.urlencode(params))
    if data.get("status") != "1":
        return []
    return data.get("pois") or []


def download_image(url: str) -> tuple[bytes, str] | None:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Referer": "https://www.amap.com/"})
    for ctx in (_SSL_CTX, _SSL_CTX_INSECURE):
        try:
            with urllib.request.urlopen(req, timeout=20, context=ctx) as resp:
                data = resp.read()
            if len(data) < 2048:
                return None
            ctype = resp.headers.get("Content-Type") or "image/jpeg"
            ext = "png" if "png" in ctype else "webp" if "webp" in ctype else "jpg"
            return data, ext
        except Exception:
            continue
    return None


def upload_photo(storage: StorageService, url: str, prefix: str) -> str:
    """下载高德图片并上传 MinIO，返回可访问 URL；失败返回空串。"""
    got = download_image(url)
    if not got:
        return ""
    data, ext = got
    digest = hashlib.md5(url.encode("utf-8")).hexdigest()[:16]
    return storage.upload(data, filename=f"{digest}.{ext}", content_type=f"image/{ext}", prefix=prefix) or ""


def _is_localized(url: str) -> bool:
    """图片是否已存放在本机 MinIO / 本地上传目录（无需再下载）。"""
    return url.startswith("/uploads/") or "127.0.0.1:9000" in url


def _placeholder_hashes() -> set:
    """生成占位封面（upload_cover_images.py 产物）的内容哈希集合。

    这些是 PIL 画出的品牌占位图，不是真实照片，需要被真实图片替换。
    """
    root = Path(__file__).resolve().parents[2] / "data" / "generated-covers"
    hashes = set()
    if root.exists():
        for png in root.rglob("*.png"):
            try:
                hashes.add(hashlib.md5(png.read_bytes()).hexdigest())
            except Exception:
                continue
    return hashes


_PLACEHOLDER_HASHES: set | None = None
_COVER_HASH_CACHE: dict[str, str] = {}


def _is_placeholder(url: str) -> bool:
    """封面是否为生成的占位图（下载算 md5 对比）。"""
    global _PLACEHOLDER_HASHES
    if _PLACEHOLDER_HASHES is None:
        _PLACEHOLDER_HASHES = _placeholder_hashes()
    if not _PLACEHOLDER_HASHES or not url.startswith("http"):
        return False
    digest = _COVER_HASH_CACHE.get(url)
    if digest is None:
        got = download_image(url)
        if not got:
            return False
        digest = hashlib.md5(got[0]).hexdigest()
        _COVER_HASH_CACHE[url] = digest
    return digest in _PLACEHOLDER_HASHES


def poi_coord(poi: dict) -> tuple[float, float] | None:
    loc = poi.get("location") or ""
    if "," not in loc:
        return None
    lng, lat = loc.split(",", 1)
    try:
        return float(lng), float(lat)
    except ValueError:
        return None


def poi_rating(poi: dict) -> float:
    biz = poi.get("biz_ext") or {}
    raw = biz.get("rating")
    if isinstance(raw, list):
        raw = raw[0] if raw else None
    try:
        return float(raw)
    except (TypeError, ValueError):
        return 0.0


def find_village_hub(key: str, lng: float, lat: float) -> tuple[str, str, float, float] | None:
    """返回村落最近的交通枢纽 (名称, 类型, 经度, 纬度)。"""
    best = None
    for keyword, normalized in HUB_KEYWORDS:
        pois = around_search(key, lng, lat, keywords=keyword, radius=50000, offset=5)
        for poi in pois:
            coord = poi_coord(poi)
            if not coord:
                continue
            dist = haversine_meters(lng, lat, coord[0], coord[1])
            if best is None or dist < best[0]:
                best = (dist, poi.get("name") or keyword, normalized, coord[0], coord[1])
        time.sleep(0.2)
    if not best:
        return None
    return best[1], best[2], best[3], best[4]


SCENIC_KEYWORDS = ["景点", "公园", "寺庙", "博物馆", "纪念馆", "古村", "观景台", "广场", "书院", "祠堂"]


def collect_scenic_pois(key: str, lng: float, lat: float, radius: int) -> list:
    """多关键字 + 翻页采集，去重后按（有图、评分）排序，返回候选 POI。"""
    seen: dict[str, dict] = {}

    def absorb(batch):
        for poi in batch:
            pid = poi.get("id") or ""
            name = (poi.get("name") or "").strip()
            if not pid or not name or pid in seen or not poi_coord(poi):
                continue
            # 过滤明显的非景点（停车场/出入口/售票处等）
            ptype = poi.get("type") or ""
            if any(bad in ptype for bad in ("停车场", "售票", "出入口", "收费站", "卫生间")):
                continue
            seen[pid] = poi

    absorb(around_search(key, lng, lat, types=SCENIC_TYPES, radius=radius, offset=25, page=1))
    absorb(around_search(key, lng, lat, types=SCENIC_TYPES, radius=radius, offset=25, page=2))
    for keyword in SCENIC_KEYWORDS:
        absorb(around_search(key, lng, lat, keywords=keyword, radius=radius, offset=25))
        time.sleep(0.2)
    pois = list(seen.values())
    pois.sort(key=lambda p: (len(p.get("photos") or []) > 0, poi_rating(p)), reverse=True)
    return pois


def enrich_village(db, storage: StorageService, key: str, village: Village, *, radius: int, target: int, photo_budget: int) -> dict:
    lng, lat = village.center_lng, village.center_lat
    if not (lng and lat):
        return {"village": village.name, "skipped": "无中心坐标"}

    hub = find_village_hub(key, lng, lat)

    existing = db.query(Resource).filter(Resource.village_id == village.id).all()
    by_poi = {r.amap_poi_id: r for r in existing if r.amap_poi_id}
    by_name = {r.name: r for r in existing}

    candidates = collect_scenic_pois(key, lng, lat, radius)
    added = 0
    photos_uploaded = 0

    for poi in candidates:
        if len(existing) >= target:
            break
        name = (poi.get("name") or "").strip()
        pid = poi.get("id") or ""
        coord = poi_coord(poi)
        if not coord:
            continue
        resource = by_poi.get(pid) or by_name.get(name)
        is_new = resource is None
        if is_new:
            resource = Resource(village_id=village.id, name=name, resource_type=classify_type(poi.get("type", "")))
            db.add(resource)
            db.flush()
            added += 1
            existing.append(resource)

        resource.longitude, resource.latitude = coord
        resource.amap_poi_id = pid
        resource.popularity_score = poi_rating(poi)
        addr = poi.get("address")
        if isinstance(addr, list):
            addr = ""
        if addr and not (resource.address or "").strip():
            resource.address = str(addr)[:255]
        if is_new:
            tags = (poi.get("type") or "").split(";")
            resource.tags = [t for t in tags if t][:3]
            resource.description = f"{name}，位于{village.city}{village.district}一带的{tags[-1] if tags else '景点'}。"
            resource.verification_status = "pending"
            resource.is_active = True

        cover = (resource.cover_image_url or "").strip()
        needs_photo = not cover or _is_placeholder(cover)
        if needs_photo and photos_uploaded < photo_budget:
            photos = poi.get("photos") or []
            for photo in photos[:2]:
                url = photo.get("url") or ""
                if not url:
                    continue
                stored = upload_photo(storage, url, prefix=f"covers/resources/{village.id}")
                if stored:
                    resource.cover_image_url = stored
                    photos_uploaded += 1
                    break

        if hub:
            resource.hub_name = hub[0][:120]
            resource.hub_type = hub[1]
            resource.hub_distance_meters = haversine_meters(coord[0], coord[1], hub[2], hub[3])

    # 已有资源若缺封面图、仍是外链、或封面是生成的占位图，则替换为真实照片
    for resource in db.query(Resource).filter(Resource.village_id == village.id, Resource.is_active == True).all():  # noqa: E712
        # 补枢纽距离
        if hub and not resource.hub_distance_meters and resource.longitude and resource.latitude:
            resource.hub_name = hub[0][:120]
            resource.hub_type = hub[1]
            resource.hub_distance_meters = haversine_meters(resource.longitude, resource.latitude, hub[2], hub[3])
        current = (resource.cover_image_url or "").strip()
        # 真实且已本地化 → 跳过；占位图/外链/空 → 需要替换
        if current and _is_localized(current) and not _is_placeholder(current):
            continue
        if photos_uploaded >= photo_budget:
            continue
        # 外链的真实图片：直接下载上传（仅当不是占位图）
        if current.startswith("http") and not _is_placeholder(current):
            stored = upload_photo(storage, current, prefix=f"covers/resources/{village.id}")
            if stored:
                resource.cover_image_url = stored
                photos_uploaded += 1
            continue
        # 按名称检索 POI 补真实图
        ctx = "".join(x for x in (village.city, village.district) if x)
        pois = text_search(key, f"{ctx}{resource.name}", city=village.city or "")
        for poi in pois:
            photos = poi.get("photos") or []
            for photo in photos[:2]:
                url = photo.get("url") or ""
                if not url:
                    continue
                stored = upload_photo(storage, url, prefix=f"covers/resources/{village.id}")
                if stored:
                    resource.cover_image_url = stored
                    photos_uploaded += 1
                    break
            if (resource.cover_image_url or "").strip() and not _is_placeholder(resource.cover_image_url):
                break
        time.sleep(0.3)

    # 村落封面：外链真实图 → 下载入 MinIO；占位图/空 → 用第一张真实景点图兜底
    current_cover = (village.cover_image_url or "").strip()
    if current_cover and _is_placeholder(current_cover):
        village.cover_image_url = ""
        current_cover = ""
    if current_cover and current_cover.startswith("http") and not _is_localized(current_cover):
        stored = upload_photo(storage, current_cover, prefix="covers/villages")
        if stored:
            village.cover_image_url = stored
    if not (village.cover_image_url or "").strip():
        for candidate in db.query(Resource).filter(Resource.village_id == village.id, Resource.cover_image_url != "").all():
            if not _is_placeholder(candidate.cover_image_url):
                village.cover_image_url = candidate.cover_image_url
                break
        if not (village.cover_image_url or "").strip():
            # 最后兜底：任取一张资源图（可能仍是占位图，但好过空白）
            fallback = db.query(Resource).filter(Resource.village_id == village.id, Resource.cover_image_url != "").first()
            if fallback:
                village.cover_image_url = fallback.cover_image_url

    db.commit()
    total = db.query(Resource).filter(Resource.village_id == village.id, Resource.is_active == True).count()  # noqa: E712
    return {
        "village": village.name,
        "added": added,
        "photos": photos_uploaded,
        "total_resources": total,
        "hub": f"{hub[0]}({hub[1]})" if hub else "未找到",
    }


def main():
    parser = argparse.ArgumentParser(description="采集真实景点、图片与交通枢纽距离")
    parser.add_argument("--village", help="仅处理指定村落名称")
    parser.add_argument("--radius", type=int, default=20000, help="周边搜索半径（米）")
    parser.add_argument("--target", type=int, default=18, help="每个村落目标景点数上限")
    parser.add_argument("--photo-budget", type=int, default=40, help="每个村落最多下载图片数")
    args = parser.parse_args()

    key = _amap_key()
    storage = StorageService()
    print(f"存储后端: {storage.active_backend()}")

    db = SessionLocal()
    try:
        _ensure_runtime_columns(db)
        query = db.query(Village)
        if args.village:
            query = query.filter(Village.name == args.village)
        villages = query.all()
        for village in villages:
            result = enrich_village(
                db, storage, key, village,
                radius=args.radius, target=args.target, photo_budget=args.photo_budget,
            )
            print(result)
    finally:
        db.close()


if __name__ == "__main__":
    main()
