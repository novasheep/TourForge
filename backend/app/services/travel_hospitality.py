"""Meal/lodging planning constraints and destination-scoped business facts."""
from sqlalchemy.orm import Session

from app.models import ActivityAvailability, Merchant, Resource, Village

HOSPITALITY_RULES = (
    "餐饮住宿必须纳入完整旅行规划：根据每天实际到达和离开时间灵活安排早餐、午餐、晚餐，"
    "通常早餐07:00–09:30、午餐11:30–13:30、晚餐17:30–20:00，每餐预留约45–90分钟并计入交通。"
    "上午未到达不强加当地早餐，午后到达不倒排午餐，晚餐前离开不强加当地晚餐；"
    "尊重用户已用餐、自带餐、不吃某餐、素食和过敏等要求。只在确需过夜时推荐住宿，"
    "按住宿晚数、人数/房间、预算与第二天路线安排入住和退房，不把单日不住宿用户强制送到酒店。"
    "站内餐饮/住宿是可选择的候选，必须按距离、用餐时段及预算匹配，不能把所有商户硬塞进行程或偏向昂贵酒店。"
    "使用候选时写出完整店名，方便前端关联；早餐/午餐/晚餐/住宿各自用含时间和店名的独立地点标题。"
    "适合但未选择的住宿应明确标为备选，不加入正式路线点位。"
    "没有匹配时给就餐/住宿区域建议并说明未找到核实商户，不编造店名。"
    "价格未知必须写待核实或明确预算预留，0值不是免费；不承诺营业、余位、可订或官方入驻认证。"
    "实际安排的餐厅和住宿也写入===STOPS===，类型分别为餐厅/住宿；餐厅include_in_route按用户需要，"
    "不要把替代餐厅或备选酒店全部写为必去点。"
)


def destination_villages(db: Session, destination: str):
    text = (destination or "").strip()
    if not text:
        return []
    # A distinctive destination name is required; province/city alone must not
    # pull in whichever village happened to be seeded first.
    return [v for v in db.query(Village).all() if v.name and (v.name in text or (len(text) >= 3 and text in v.name)
            or (v.name.endswith("文化遗址") and v.name.removesuffix("文化遗址") in text))]


def hospitality_context(db: Session, destination: str) -> str:
    village_ids = [v.id for v in destination_villages(db, destination)]
    lines = [HOSPITALITY_RULES, "站内目的地餐饮住宿候选（公开资料，不代表预订能力）："]
    rows = db.query(Resource).filter(Resource.village_id.in_(village_ids or [0]), Resource.is_active == True,
                                     Resource.resource_type.in_(["food", "cafe", "homestay", "hotel"]),
                                     Resource.verification_status.in_(["verified", "source_confirmed"])).order_by(Resource.id).all()  # noqa: E712
    merchants = {m.id: m for m in db.query(Merchant).all()}
    for resource in rows[:24]:
        availability = db.query(ActivityAvailability).filter_by(resource_id=resource.id).first()
        if availability and availability.status in {"closed", "paused", "full"}:
            continue
        merchant = merchants.get(resource.merchant_id)
        if merchant and merchant.status not in {"active", "pending_contact"}:
            continue
        lines.append(f"- {resource.name}｜类型：{resource.resource_type}｜地址：{resource.address}｜"
                     f"公开时段：{resource.open_time or '待核实'}｜{resource.description[:650]}｜"
                     f"关联商户：{merchant.name if merchant else '未关联'}（平台经营关系未代表官方认证）｜"
                     f"价格、预订和余位需实时确认｜资料来源：{resource.source_url}")
    if len(lines) == 2:
        lines.append("暂无符合条件的站内商户；按当天时间安排用餐空档及住宿区域，不虚构具体经营者。")
    return "\n".join(lines)


def matched_resource(db: Session, name: str, destination: str):
    """Bind only an unambiguous, destination-scoped business record."""
    ids = [v.id for v in destination_villages(db, destination)]
    rows = db.query(Resource).filter(Resource.village_id.in_(ids or [0]), Resource.is_active == True).all()  # noqa: E712
    exact = [r for r in rows if r.name == name]
    if len(exact) == 1:
        return exact[0]
    short = [r for r in rows if name in resource_names(r.name)]
    return short[0] if len(short) == 1 else None


def resource_names(name: str):
    """Conservative display aliases; never approximate names or locations."""
    import re
    plain = re.split(r"[（(]", name)[0].strip()
    names = [name, plain]
    if "-" in plain:
        suffix = plain.rsplit("-", 1)[1].strip()
        if len(suffix) >= 4:
            names.append(suffix)
    return list(dict.fromkeys(n for n in names if n == name or len(n) >= 4))
