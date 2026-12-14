import re
from dataclasses import dataclass, field
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models import Resource, Village


PROVINCE_BY_CITY = {
    "北京市": "北京市",
    "天津市": "天津市",
    "上海市": "上海市",
    "重庆市": "重庆市",
    "杭州市": "浙江省",
    "湖州市": "浙江省",
    "嘉兴市": "浙江省",
    "绍兴市": "浙江省",
    "宁波市": "浙江省",
    "苏州市": "江苏省",
    "南京市": "江苏省",
    "无锡市": "江苏省",
    "常州市": "江苏省",
    "黄山市": "安徽省",
    "上饶市": "江西省",
    "大理白族自治州": "云南省",
    "西安市": "陕西省",
    "黔东南苗族侗族自治州": "贵州省",
}

ADMIN_ALIASES = {
    "北京": {"province": "北京市", "city": "北京市"},
    "上海": {"province": "上海市", "city": "上海市"},
    "杭州": {"province": "浙江省", "city": "杭州市"},
    "苏州": {"province": "江苏省", "city": "苏州市"},
    "南京": {"province": "江苏省", "city": "南京市"},
    "松江": {"province": "上海市", "city": "上海市", "district": "松江区"},
    "广富林": {"province": "上海市", "city": "上海市", "district": "松江区"},
    "宏村": {"province": "安徽省", "city": "黄山市", "district": "黟县"},
    "篁岭": {"province": "江西省", "city": "上饶市", "district": "婺源县"},
    "沙溪": {"province": "云南省", "city": "大理白族自治州", "district": "剑川县"},
    "余村": {"province": "浙江省", "city": "湖州市", "district": "安吉县"},
    "袁家村": {"province": "陕西省", "city": "咸阳市", "district": "礼泉县"},
    "肇兴": {"province": "贵州省", "city": "黔东南苗族侗族自治州", "district": "黎平县"},
}

GENERIC_DESTINATION_WORDS = {"附近", "周边", "这里", "那里", "本地", "乡村", "古镇", "景区", "村里", "玩", "旅游"}


@dataclass
class GeoScope:
    mode: str = "unknown"
    cross_province: bool = False
    cross_city: bool = False
    cross_district: bool = False
    fixed_province: str = ""
    fixed_city: str = ""
    fixed_district: str = ""
    city_hint: str = ""
    confidence: float = 0.0
    evidence: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "mode": self.mode,
            "cross_province": self.cross_province,
            "cross_city": self.cross_city,
            "cross_district": self.cross_district,
            "fixed_province": self.fixed_province,
            "fixed_city": self.fixed_city,
            "fixed_district": self.fixed_district,
            "city_hint": self.city_hint,
            "confidence": self.confidence,
            "evidence": self.evidence,
        }


@dataclass
class DestinationResolution:
    term: str
    resolved_name: str = ""
    needs_clarification: bool = False
    clarification: str = ""
    village: Optional[Village] = None
    candidates: list[dict[str, Any]] = field(default_factory=list)
    scope: GeoScope = field(default_factory=GeoScope)

    @property
    def destination_for_planning(self) -> str:
        return self.resolved_name or self.term


class GeoTrustService:
    """GeoTrust planning guard: destination disambiguation + administrative scope inference."""

    def __init__(self, db: Session):
        self.db = db

    async def resolve_destination(self, term: str, message: str, amap=None, user_location: str = "") -> DestinationResolution:
        term = clean_destination_term(term or "")
        # scope 只反映「用户消息/目的地」里的行政区，绝不含用户当前定位——否则人在上海问「上饶葛仙村」
        # 会把上海套到目的地上，并让高德搜索被 citylimit 过滤到错误城市。
        scope = self.infer_scope([], "\n".join([message or "", term]))
        # 用目的地自身的行政区做搜索城市提示（较上一轮的 scope 更贴近真实目的地）。
        search_city = scope.city_hint
        loc = str(term or "")
        loc_match = re.search(r"([一-龥]{2,12}?(?:市|自治州|地区))", loc)
        if loc_match:
            search_city = loc_match.group(1)
        result = DestinationResolution(term=term, scope=scope)
        if not term or is_generic_destination(term):
            result.needs_clarification = True
            result.clarification = "你想去哪个具体目的地？可以补充城市、区县或景区名，例如「上海松江广富林」或「苏州同里古镇」。"
            return result

        villages = self._match_villages(term)
        if len(villages) == 1:
            village = villages[0]
            result.village = village
            result.resolved_name = format_admin_name(village.province, village.city, village.district, village.name)
            result.scope = self.scope_from_admin(village.province, village.city, village.district, confidence=0.95, evidence=[village.name])
            return result
        if len(villages) > 1:
            if self._spreads_admin(villages) and not scope.fixed_district:
                result.needs_clarification = True
                result.candidates = [village_candidate(v) for v in villages[:5]]
                result.clarification = clarification_text(term, result.candidates)
                return result
            village = villages[0]
            result.village = village
            result.resolved_name = format_admin_name(village.province, village.city, village.district, village.name)
            result.scope = self.scope_from_admin(village.province, village.city, village.district, confidence=0.9, evidence=[village.name])
            return result

        # A city name is already a valid travel area, not an ambiguous POI keyword.
        normalized_term = re.sub(r"[\s，,。]", "", term)
        if any(normalized_term in {city, city.removesuffix("市")} for city in PROVINCE_BY_CITY):
            admin = extract_admin(term)
            result.resolved_name = format_admin_name(
                admin.get("province", ""), admin.get("city", ""), admin.get("district", ""), ""
            ) or term
            result.scope = self.scope_from_admin(
                admin.get("province", ""), admin.get("city", ""), admin.get("district", ""),
                confidence=0.95, evidence=[term],
            )
            return result

        if amap:
            candidates = await amap.search_places(term, city=search_city)
            candidates = [candidate for candidate in candidates if candidate.get("name")]
            if candidates:
                admin_groups = {(c.get("province", ""), c.get("city", ""), c.get("district", "")) for c in candidates}
                if len(admin_groups) > 1 and not self._message_matches_candidate_scope(message, candidates):
                    result.needs_clarification = True
                    result.candidates = candidates[:5]
                    result.clarification = clarification_text(term, result.candidates)
                    return result
                chosen = self._choose_candidate(candidates, scope)
                result.candidates = candidates[:5]
                result.resolved_name = format_admin_name(
                    chosen.get("province", ""),
                    chosen.get("city", ""),
                    chosen.get("district", ""),
                    chosen.get("name", term),
                )
                result.scope = self.scope_from_admin(
                    chosen.get("province", ""),
                    chosen.get("city", ""),
                    chosen.get("district", ""),
                    confidence=0.85,
                    evidence=[chosen.get("name", term)],
                )
                return result

        # 无外部候选可用：保留用户填写的目的地名称，绝不用推断出的行政区（尤其用户定位）硬拼前缀。
        result.resolved_name = term
        return result

    def infer_scope(self, stops: list[dict[str, Any]], context_text: str = "") -> GeoScope:
        admins = [extract_admin(context_text)]
        for stop in stops:
            admins.append(
                {
                    "province": str(stop.get("province") or "").strip(),
                    "city": str(stop.get("city") or "").strip(),
                    "district": str(stop.get("district") or "").strip(),
                }
            )
        merged = merge_admins(admins)
        provinces = unique_values([item.get("province") for item in merged])
        cities = unique_values([item.get("city") for item in merged])
        districts = unique_values([item.get("district") for item in merged])

        cross_province = len(provinces) > 1 or has_cross_signal(context_text, "province")
        cross_city = cross_province or len(cities) > 1 or has_cross_signal(context_text, "city")
        cross_district = cross_city or len(districts) > 1 or has_cross_signal(context_text, "district")

        fixed_province = "" if cross_province else (provinces[0] if len(provinces) == 1 else "")
        fixed_city = "" if cross_city else (cities[0] if len(cities) == 1 else "")
        fixed_district = "" if cross_district else (districts[0] if len(districts) == 1 else "")
        city_hint = fixed_city or (cities[0] if len(cities) == 1 else "")
        mode = "cross_province" if cross_province else "cross_city" if cross_city else "cross_district" if cross_district else "local"
        confidence = 0.85 if fixed_district else 0.75 if fixed_city else 0.65 if fixed_province else 0.35
        evidence = [value for value in [fixed_province, fixed_city, fixed_district] if value]
        return GeoScope(mode, cross_province, cross_city, cross_district, fixed_province, fixed_city, fixed_district, city_hint, confidence, evidence)

    def scope_from_admin(self, province: str, city: str, district: str, confidence: float, evidence: list[str]) -> GeoScope:
        return GeoScope(
            mode="local" if district else "cross_district" if city else "cross_city",
            fixed_province=province or PROVINCE_BY_CITY.get(city, ""),
            fixed_city=city,
            fixed_district=district,
            city_hint=city,
            confidence=confidence,
            evidence=evidence,
        )

    def _match_villages(self, term: str) -> list[Village]:
        from app.services.travel_hospitality import destination_villages
        named = destination_villages(self.db, term)
        if named:
            return named
        like = f"%{term[:12]}%"
        rows = self.db.query(Village).filter(Village.name.like(like)).limit(8).all()
        if rows:
            return rows
        for column in (Village.district, Village.city, Village.town, Village.province):
            rows = self.db.query(Village).filter(column != "", column.contains(term[:8])).limit(8).all()
            if rows:
                return rows
        resource = self.db.query(Resource).filter(Resource.address.contains(term[:8])).first()
        if resource:
            village = self.db.get(Village, resource.village_id)
            return [village] if village else []
        return []

    def _spreads_admin(self, villages: list[Village]) -> bool:
        return len({(v.province, v.city, v.district) for v in villages}) > 1

    def _message_matches_candidate_scope(self, message: str, candidates: list[dict[str, Any]]) -> bool:
        text = message or ""
        for candidate in candidates:
            if any(value and value in text for value in (candidate.get("province"), candidate.get("city"), candidate.get("district"))):
                return True
        return False

    def _choose_candidate(self, candidates: list[dict[str, Any]], scope: GeoScope) -> dict[str, Any]:
        for candidate in candidates:
            if scope.fixed_district and candidate.get("district") == scope.fixed_district:
                return candidate
            if scope.fixed_city and candidate.get("city") == scope.fixed_city:
                return candidate
            if scope.fixed_province and candidate.get("province") == scope.fixed_province:
                return candidate
        return candidates[0]


def clean_destination_term(value: str) -> str:
    text = str(value or "").strip()
    text = re.sub(r"^(我要|我想|想|计划|准备)?(去|到)", "", text)
    text = re.sub(r"(玩|游玩|旅游|旅行|逛|攻略|规划|路线|两天|一天|三天|周末|预算.*)$", "", text).strip(" ，,。")
    return text[:80]


def is_generic_destination(term: str) -> bool:
    stripped = re.sub(r"[，,。.\s]", "", term or "")
    return stripped in GENERIC_DESTINATION_WORDS or len(stripped) < 2


def extract_admin(text: str) -> dict[str, str]:
    text = text or ""
    admin: dict[str, str] = {"province": "", "city": "", "district": ""}
    patterns = {
        "province": r"([\u4e00-\u9fa5]{2,12}(?:省|自治区)|北京市|天津市|上海市|重庆市)",
        "city": r"([\u4e00-\u9fa5]{2,12}(?:市|自治州|地区))",
        "district": r"([\u4e00-\u9fa5]{2,12}(?:区|县|旗))",
    }
    for key, pattern in patterns.items():
        match = re.search(pattern, text)
        if match:
            admin[key] = match.group(1)
    for keyword, values in ADMIN_ALIASES.items():
        if keyword in text:
            for key, value in values.items():
                admin.setdefault(key, "")
                admin[key] = admin[key] or value
    for city in sorted(PROVINCE_BY_CITY, key=len, reverse=True):
        if city in text or city.removesuffix("市") in text:
            admin["city"] = admin["city"] or city
            admin["province"] = admin["province"] or PROVINCE_BY_CITY[city]
            break
    if admin.get("city") and not admin.get("province"):
        admin["province"] = PROVINCE_BY_CITY.get(admin["city"], "")
    return admin


def merge_admins(admins: list[dict[str, str]]) -> list[dict[str, str]]:
    merged = []
    for admin in admins:
        province = (admin.get("province") or "").strip()
        city = (admin.get("city") or "").strip()
        district = (admin.get("district") or "").strip()
        if city and not province:
            province = PROVINCE_BY_CITY.get(city, "")
        if province or city or district:
            merged.append({"province": province, "city": city, "district": district})
    return merged


def unique_values(values) -> list[str]:
    return list(dict.fromkeys(str(value or "").strip() for value in values if str(value or "").strip()))


def has_cross_signal(text: str, level: str) -> bool:
    text = text or ""
    if level == "province":
        return any(word in text for word in ("跨省", "多省", "江浙沪", "长三角", "全国"))
    if level == "city":
        return any(word in text for word in ("跨市", "周边城市", "多城市"))
    return any(word in text for word in ("跨区", "跨县", "周边区县", "市内周边"))


def format_admin_name(province: str, city: str, district: str, name: str) -> str:
    parts = []
    for part in (province, city, district, name):
        part = (part or "").strip()
        if part and part not in parts:
            parts.append(part)
    return "".join(parts)


def village_candidate(village: Village) -> dict[str, Any]:
    return {
        "name": village.name,
        "province": village.province,
        "city": village.city,
        "district": village.district,
        "address": format_admin_name(village.province, village.city, village.district, village.town),
    }


def clarification_text(term: str, candidates: list[dict[str, Any]]) -> str:
    lines = [f"我找到了多个可能的「{term}」，需要你确认一下具体去哪一个："]
    for index, item in enumerate(candidates[:5], start=1):
        address = item.get("address") or format_admin_name(item.get("province", ""), item.get("city", ""), item.get("district", ""), "")
        lines.append(f"{index}. {item.get('name') or term}（{address or '位置待确认'}）")
    lines.append("你可以直接回复序号，或补充省、市、区县/景区全名。")
    return "\n".join(lines)
