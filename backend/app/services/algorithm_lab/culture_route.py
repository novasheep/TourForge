"""文化主题路由优化 v0（文化与地点路由）

问题背景
--------
现有规划算法（`AlgorithmExperimentService`）只按分数选择点位，不处理“点位的先后顺序与
文化主题的连贯性”。当用户需求包含多个文化偏好（如非遗 + 徽派建筑 + 自然生态）时，
按分数排序容易把同主题点位打散，导致：
1) 路线来回折返，单日可用时间内能安排的停靠点变少；
2) 主题标签覆盖不足，行程“看起来有文化点”，但实际只覆盖一两个主题。

本模块提供两个可独立测试的纯函数：
- `culture_tag_groups(tags)`：把资源标签归入可解释的文化主题组；
- `cultural_route_gain`：给定候选集合与路线顺序，计算
    * 主题覆盖率（覆盖的主题组数 / 可用主题组数，按停靠数上限归一）
    * 本地带动耦合（文化分加权后的本地带动均值）
    * 启发式路线距离（球面距离 × 折返系数，仅用于排序比较，不作为真实里程）
- `order_by_culture_coverage`：贪心排序——每一步选择“能补充新文化主题且离当前点最近”的
  候选，从而生成主题连贯且少折返的顺序；当路线时间预算给定时按预算裁剪。

真实数据依赖：`resources.tags`、`resources.culture_score`、`resources.local_benefit_score`、
`resources.longitude/latitude`（均来自 MySQL 快照，不引入外部数据）。
"""

from __future__ import annotations

import math
from typing import Any, Dict, Iterable, List, Optional

# 主题组：可解释、可审阅；标签来自真实资源数据（见 data/metadata/experiment_dataset_manifest.json）
CULTURE_TAG_GROUPS = {
    "非遗体验": {"非遗", "传统技艺", "传统作坊", "手作体验"},
    "建筑遗产": {"徽派建筑", "历史建筑", "历史环境要素", "古建筑"},
    "书院历史": {"书院", "村史", "文化讲解", "历史文化"},
    "民俗节庆": {"民俗", "节庆"},
    "自然生态": {"自然风光", "自然观察", "生态", "步道", "滨江"},
    "风景名胜": {"风景名胜", "旅游景点", "国家级景点", "省级景点"},
    "美食物产": {"美食", "地方特产", "特色商业街", "购物服务", "咖啡", "村咖"},
    "住宿体验": {"住宿", "民宿", "客栈", "旅馆招待所"},
}

# 路线估算参数（仅用于离线排序比较；线上真实里程以高德路线结果为准）
DETOUR_FACTOR = 1.3       # 折返系数：球面距离 → 近似路网距离
WALK_SPEED_KMH = 4.5
DRIVE_SPEED_KMH = 30.0


def culture_tag_groups(tags: Iterable[str]) -> List[str]:
    tags = set(tags or [])
    return sorted(group for group, words in CULTURE_TAG_GROUPS.items() if tags & words)


def haversine_km(lng1: float, lat1: float, lng2: float, lat2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def estimate_route_km(items: List[Dict[str, Any]]) -> float:
    total = 0.0
    for a, b in zip(items, items[1:]):
        if a.get("longitude") and a.get("latitude") and b.get("longitude") and b.get("latitude"):
            total += haversine_km(a["longitude"], a["latitude"], b["longitude"], b["latitude"]) * DETOUR_FACTOR
    return round(total, 3)


def estimate_route_minutes(items: List[Dict[str, Any]], transport: str = "walking") -> float:
    speed = DRIVE_SPEED_KMH if transport == "driving" else WALK_SPEED_KMH
    travel = estimate_route_km(items) / speed * 60
    stay = sum(float(item.get("duration_minutes") or 0) for item in items)
    return round(travel + stay, 1)


def cultural_route_gain(items: List[Dict[str, Any]], available_groups: Optional[List[str]] = None) -> Dict[str, Any]:
    """计算一条路线的文化主题覆盖与本地带动耦合（全部来自真实字段）。"""
    covered = set()
    for item in items:
        covered.update(culture_tag_groups(item.get("tags") or []))
    available = set(available_groups or CULTURE_TAG_GROUPS.keys())
    # One stop can cover several themes. The denominator must be all available
    # themes, otherwise a so-called coverage ratio can exceed one.
    denominator = len(available)
    weighted = [(float(i.get("culture_score") or 0), float(i.get("local_benefit_score") or 0)) for i in items]
    total_culture = sum(c for c, _ in weighted)
    coupling = round(sum(c * l for c, l in weighted) / total_culture, 4) if total_culture else 0.0
    return {
        "theme_groups": sorted(covered),
        "theme_coverage": round(len(covered & available) / denominator, 4) if denominator else 0.0,
        "local_coupling": coupling,
        # 覆盖一个新主题计 1 分，与本地带动耦合加权：鼓励“多主题 + 本地受益”
        "culture_gain": round(len(covered & available) + coupling, 4),
    }


def order_by_culture_coverage(
    items: List[Dict[str, Any]],
    start: Optional[Dict[str, Any]] = None,
    transport: str = "walking",
    max_minutes: Optional[float] = None,
) -> List[Dict[str, Any]]:
    """贪心生成“主题连贯 + 少折返”的路线顺序。

    每一步在未访问点中按 `新主题数 × 1.0 + 文化分 × 0.3 - 距离惩罚` 选择下一个点；
    距离惩罚用与当前点的直线距离（km）× 0.15。给定 max_minutes 时，按停留+估算交通时间
    依次裁剪（保留顺序前缀），确保路线在单日时间预算内。
    """
    remaining = list(items)
    ordered: List[Dict[str, Any]] = []
    covered: set[str] = set()
    current = start
    while remaining:
        def key(item):
            new_groups = set(culture_tag_groups(item.get("tags") or [])) - covered
            if current and current.get("longitude") and item.get("longitude"):
                dist = haversine_km(current["longitude"], current["latitude"], item["longitude"], item["latitude"])
            else:
                dist = 0.0
            return (len(new_groups) * 1.0 + float(item.get("culture_score") or 0) * 0.3 - dist * 0.15,
                    -dist, float(item.get("culture_score") or 0))

        nxt = max(remaining, key=key)
        remaining.remove(nxt)
        ordered.append(nxt)
        covered.update(culture_tag_groups(nxt.get("tags") or []))
        current = nxt
        if max_minutes:
            if estimate_route_minutes(ordered, transport) > max_minutes:
                ordered.pop()
                break
    return ordered
