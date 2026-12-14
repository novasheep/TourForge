"""为文旅资源补全「文化价值/本地带动」评分与「开放时间」。

- 评分：依据资源类型、高德分类标签与名称关键词，用确定性规则计算（不调用任何外部 API），
  仅填充文化分为 0 的资源，已有评分不动。
- 开放时间：高德 POI 详情（place/detail）返回真实营业时间，是本地库缺失的信息，按 poi_id 拉取一次并结构化入库。

幂等：可重复运行。
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.database import SessionLocal  # noqa: E402
from app.models import Resource  # noqa: E402
from app.services.amap_service import AmapService  # noqa: E402

# 类型基准分（文化价值 / 本地带动）
TYPE_BASE = {
    "culture": (0.72, 0.66),
    "nature": (0.60, 0.62),
    "homestay": (0.55, 0.80),
    "cafe": (0.45, 0.74),
    "food": (0.55, 0.74),
    "workshop": (0.70, 0.72),
}

# 高德分类标签 → (文化加分, 本地带动加分)
TAG_DELTA = {
    "博物馆": (0.16, 0.04),
    "纪念馆": (0.16, 0.03),
    "寺庙道观": (0.15, 0.02),
    "科教文化": (0.12, 0.03),
    "文化": (0.12, 0.04),
    "历史": (0.14, 0.03),
    "古建筑": (0.15, 0.03),
    "国家级景点": (0.16, 0.06),
    "省级景点": (0.08, 0.05),
    "风景名胜": (0.05, 0.03),
    "旅游景点": (0.04, 0.04),
    "公园": (0.04, 0.05),
    "公园广场": (0.04, 0.05),
    "住宿服务": (0.02, 0.06),
    "旅馆": (0.02, 0.06),
    "特色商业街": (0.04, 0.08),
    "购物服务": (0.03, 0.06),
    "产业园区": (0.03, 0.06),
}

# 名称关键词 → (文化加分, 本地带动加分)
NAME_DELTA = {
    "书院": (0.12, 0.02), "祠堂": (0.14, 0.02), "宗祠": (0.14, 0.02),
    "寺": (0.11, 0.02), "庙": (0.10, 0.02), "塔": (0.10, 0.02), "古": (0.09, 0.03),
    "文化": (0.10, 0.04), "博物馆": (0.14, 0.03), "纪念馆": (0.14, 0.03),
    "遗址": (0.12, 0.03), "建筑": (0.10, 0.02), "戏台": (0.12, 0.02),
    "非遗": (0.14, 0.06), "作坊": (0.10, 0.07), "民俗": (0.12, 0.06),
    "森林": (0.05, 0.04), "荷塘": (0.05, 0.05), "梯田": (0.06, 0.05),
    "步道": (0.03, 0.05), "营地": (0.03, 0.06), "民宿": (0.03, 0.08),
    "农事": (0.04, 0.08), "果园": (0.04, 0.08), "茶": (0.06, 0.07),
}


def _clamp(value: float, low: float, high: float) -> float:
    return round(max(low, min(high, value)), 2)


def score_resource(resource: Resource) -> tuple[float, float]:
    """按类型 + 标签 + 名称关键词确定性计算 (culture_score, local_benefit_score)。"""
    culture, local = TYPE_BASE.get(resource.resource_type, (0.55, 0.60))
    tags = resource.tags or []
    if isinstance(tags, str):
        try:
            tags = json.loads(tags)
        except Exception:
            tags = []
    joined = " ".join(str(t) for t in tags)
    for key, (dc, dl) in TAG_DELTA.items():
        if key in joined:
            culture += dc
            local += dl
    name = resource.name or ""
    for key, (dc, dl) in NAME_DELTA.items():
        if key in name:
            culture += dc
            local += dl
    return _clamp(culture, 0.3, 0.95), _clamp(local, 0.4, 0.9)


def parse_open_time(text: str) -> dict:
    """从高德营业时间文本里提取首个时间段，返回 open_time_json 结构。"""
    raw = (text or "").strip()
    if not raw:
        return {}
    match = re.search(r"([01]?\d|2[0-3]):([0-5]\d)\s*[-~—至到]\s*([01]?\d|2[0-3]):([0-5]\d)", raw)
    if not match:
        return {}
    start = f"{int(match.group(1)):02d}:{match.group(2)}"
    end = f"{int(match.group(3)):02d}:{match.group(4)}"
    return {"periods": [{"start": start, "end": end}], "source_text": raw[:120], "parser": "amap_poi_opentime_v1"}


async def fetch_open_time(amap: AmapService, poi_id: str) -> str:
    """按 poi_id 取高德真实营业时间文本，失败返回空串。"""
    try:
        import httpx

        params = {"key": amap.settings.amap_api_key, "id": poi_id, "extensions": "all"}
        async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
            response = await client.get("https://restapi.amap.com/v3/place/detail", params=params)
            response.raise_for_status()
            data = response.json()
        pois = data.get("pois") or []
        if not pois:
            return ""
        biz = pois[0].get("biz_ext") or {}
        return str(biz.get("opentime2") or biz.get("open_time") or "").strip()
    except Exception:
        return ""


async def main():
    parser = argparse.ArgumentParser(description="补全资源评分与开放时间")
    parser.add_argument("--open-time", action="store_true", help="同时用高德补齐开放时间（会调用高德 API）")
    parser.add_argument("--village", help="仅处理指定村落")
    args = parser.parse_args()

    db = SessionLocal()
    amap = AmapService()
    scored = 0
    opened = 0
    try:
        query = db.query(Resource).filter(Resource.is_active == True)  # noqa: E712
        if args.village:
            from app.models import Village

            village = db.query(Village).filter(Village.name == args.village).first()
            if village:
                query = query.filter(Resource.village_id == village.id)
        resources = query.all()
        for resource in resources:
            if not resource.culture_score:
                c, l = score_resource(resource)
                resource.culture_score = c
                if not resource.local_benefit_score:
                    resource.local_benefit_score = l
                scored += 1
            if args.open_time and not (resource.open_time or "").strip() and resource.amap_poi_id:
                raw = await fetch_open_time(amap, resource.amap_poi_id)
                if raw:
                    parsed = parse_open_time(raw)
                    resource.open_time = raw[:120]
                    if parsed:
                        resource.open_time_json = parsed
                    opened += 1
        db.commit()
        print(json.dumps({"scored": scored, "open_time_filled": opened, "scanned": len(resources)}, ensure_ascii=False))
    finally:
        db.close()


if __name__ == "__main__":
    asyncio.run(main())
