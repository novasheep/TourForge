import re
from typing import Any, Dict, List


GENERIC_PLACE_WORDS = {
    "地点",
    "地点名",
    "住处",
    "住宿",
    "酒店",
    "民宿",
    "早餐",
    "午餐",
    "晚餐",
    "餐厅",
    "早点铺",
    "社区早点铺",
    "附近餐厅",
}

ROUTE_POINT_TYPES = {"景点", "体验", "村落", "公园", "展馆", "古镇", "文化点", "住宿"}
AUXILIARY_POINT_TYPES = {"车站", "餐厅", "停车点", "停车场", "服务区", "补给", "交通"}


def clean_place_name(value: str) -> str:
    """把攻略点位清理成适合地图检索的短地名。"""
    name = str(value or "").strip().strip("`").strip()
    name = re.sub(r"^[\-*•\d.、\s]+", "", name)
    name = re.split(r"[（(]", name)[0]
    name = name.split("→")[-1].split("->")[-1].strip()
    name = re.sub(r"^(前往|抵达|游览|参观|打卡|体验|入住|返回)", "", name).strip()
    name = re.sub(r"(景区|景点|附近|周边)$", lambda m: m.group(1) if m.group(1) in {"景区", "景点"} else "", name).strip()
    return name


def normalize_stop_type(value: str, name: str = "") -> str:
    raw = str(value or "").strip()
    if raw in {"station", "transport"}:
        return "车站"
    if raw in {"restaurant", "food"}:
        return "餐厅"
    if raw in {"parking"}:
        return "停车点"
    if raw in {"hotel", "homestay"}:
        return "住宿"
    if raw in ROUTE_POINT_TYPES or raw in AUXILIARY_POINT_TYPES:
        return raw
    if any(word in name for word in ("站", "机场", "码头")):
        return "车站"
    if any(word in name for word in ("餐", "饭店", "食堂", "咖啡", "茶馆", "面馆")):
        return "餐厅"
    if any(word in name for word in ("停车", "车库")):
        return "停车点"
    if any(word in name for word in ("酒店", "民宿", "客栈")):
        return "住宿"
    return "景点"


def default_include_in_route(point_type: str) -> bool:
    return point_type not in AUXILIARY_POINT_TYPES


def coerce_include_in_route(value: Any, point_type: str) -> bool:
    return _as_bool(value, default_include_in_route(point_type))


def parse_structured_stops(text: str) -> List[Dict[str, Any]]:
    """解析工作流输出的结构化点位区块。

    推荐格式：
    ===STOPS===
    Day1 | 09:30 | 景点 | 广富林文化遗址 | 上海市 | 上海市 | 松江区 | 广富林街道 | 广富林文化遗址 | 是 | 上海之根，史前文化遗址
    ===END===
    """
    block = _extract_stops_block(text)
    if not block:
        return []

    stops: List[Dict[str, Any]] = []
    for raw in block.splitlines():
        line = raw.strip().strip("`").strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) < 3:
            continue
        if "时间" in parts[1] and any("地点" in part or "展示名" in part for part in parts[2:5]):
            continue
        day = 1
        m = re.search(r"(\d+)", parts[0])
        if m:
            day = int(m.group(1))
        stop = _parse_extended_parts(parts, day) if len(parts) >= 10 else _parse_legacy_parts(parts, day)
        name = clean_place_name(stop.get("place_name", ""))
        if not _usable_place_name(name):
            continue
        point_type = normalize_stop_type(stop.get("point_type", ""), name)
        stop["place_name"] = name
        stop["point_type"] = point_type
        stop["include_in_route"] = coerce_include_in_route(stop.get("include_in_route"), point_type)
        stops.append(stop)
    return stops


def _parse_extended_parts(parts: List[str], day: int) -> Dict[str, Any]:
    point_type = normalize_stop_type(parts[2], parts[3])
    return {
        "place_name": parts[3],
        "arrival_time": parts[1],
        "day": day,
        "point_type": point_type,
        "province": parts[4],
        "city": parts[5],
        "district": parts[6],
        "town": parts[7],
        "address_query": parts[8],
        "include_in_route": _as_bool(parts[9], default_include_in_route(point_type)),
        "reason": parts[10] if len(parts) > 10 else "",
    }


def _parse_legacy_parts(parts: List[str], day: int) -> Dict[str, Any]:
    point_type = normalize_stop_type("", parts[2])
    return {
        "place_name": parts[2],
        "arrival_time": parts[1] if len(parts) > 1 else "",
        "day": day,
        "point_type": point_type,
        "province": "",
        "city": "",
        "district": "",
        "town": "",
        "address_query": parts[2],
        "include_in_route": default_include_in_route(point_type),
        "reason": parts[3] if len(parts) > 3 else "",
    }


def _extract_stops_block(text: str) -> str:
    """取最后一个完整的 STOPS 区块。

    工作流提示词、思考内容或攻略正文里可能提到“===STOPS===/===END===”字样，
    若用非贪婪匹配会抢先截获这些提示语。真实点位块约定出现在最后，且以 END 收尾，
    因此优先匹配最后一个「STOPS ... END」完整块；没有完整块时再回退到末尾片段。
    """
    content = str(text or "")
    complete = re.findall(r"===\s*STOPS\s*===([\s\S]*?)===\s*END\s*===", content, re.I)
    if complete:
        return complete[-1]
    m = re.search(r"===\s*STOPS\s*===([\s\S]*)$", content, re.I)
    if m:
        return m.group(1)
    return ""


def _usable_place_name(name: str) -> bool:
    if not name or name in GENERIC_PLACE_WORDS:
        return False
    if len(name) < 2 or len(name) > 80:
        return False
    if re.fullmatch(r"[\d:：.\-\s]+", name):
        return False
    return True


def _as_bool(value: Any, default: bool) -> bool:
    if isinstance(value, bool):
        return value
    text = str(value or "").strip().lower()
    if text in {"是", "yes", "true", "1", "y", "include"}:
        return True
    if text in {"否", "no", "false", "0", "n", "exclude"}:
        return False
    return default
