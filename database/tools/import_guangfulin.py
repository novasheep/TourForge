"""Import sourced Guangfulin records; local operator fixtures are audited separately.

Run with the city Python: import_guangfulin.py --apply [--local-operators].
Never represents public-source imports or local fixture accounts as certified merchants.
"""
import argparse
import json
from pathlib import Path
import secrets
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import ActivityAvailability, CultureDocument, Merchant, MerchantMember, OperationAuditLog, Resource, ResourceMerchant, ResourceSource, Role, UserAccount, UserRole, Village


def import_records(apply=False, local_operators=False):
    fixture = json.loads((ROOT / "database/seed/guangfulin_public.json").read_text(encoding="utf-8"))
    evidence = json.loads((ROOT / "data/processed/guangfulin_pois.json").read_text(encoding="utf-8"))
    pois = {p["poi_id"]: p for group in evidence for p in group["pois"] if p.get("district") == "松江区"}
    with SessionLocal() as db:
        place = fixture["destination"]
        poi = pois[place["poi_id"]]
        village = db.query(Village).filter_by(name=place["name"]).first()
        if not village:
            village = Village(name=place["name"], province="上海市", city="上海市", district="松江区", town="广富林街道", village_type="scenic")
            db.add(village)
        village.description, village.source_url = place["description"], place["source_url"]
        village.center_lng, village.center_lat, village.amap_poi_id = poi["longitude"], poi["latitude"], poi["poi_id"]
        village.cover_image_url, village.images, village.verification_level = place["image"], [place["image"]], "source_confirmed"
        db.flush()
        merchants = {}
        for data in fixture["merchants"]:
            merchant = db.query(Merchant).filter_by(village_id=village.id, name=data["name"]).first()
            if not merchant:
                merchant = Merchant(village_id=village.id, name=data["name"], status="pending_contact")
                db.add(merchant)
            merchant.merchant_type, merchant.contact_phone = data["type"], data["phone"]
            merchant.description = data["description"] + f"\n公开资料来源：{data['source_url']}\n平台入驻及经营关系尚未核验。"
            db.flush()
            merchants[data["key"]] = merchant
        for data in fixture["resources"]:
            resource = db.query(Resource).filter_by(village_id=village.id, name=data["name"]).first()
            if not resource:
                resource = Resource(village_id=village.id, name=data["name"], resource_type=data["type"])
                db.add(resource)
            poi = pois.get(data.get("poi_id", ""))
            resource.address = poi["address"] if poi else data.get("address", "")
            resource.longitude, resource.latitude = (poi["longitude"], poi["latitude"]) if poi else (0, 0)
            resource.amap_poi_id = data.get("poi_id", "")
            resource.description, resource.open_time = data["description"], data.get("open_time", "")
            resource.open_time_json = {"source_url": data.get("source_url") or place["source_url"], "checked_on": "2026-10-24", "live_status": "unknown"}
            resource.source_url = data.get("source_url") or place["source_url"]
            resource.verification_status, resource.is_active = "source_confirmed", True
            resource.duration_minutes = 60 if data["type"] == "food" else 90
            resource.estimated_cost = 0  # unknown, never a free offer
            resource.tags = ["广富林", "公开资料收录", "价格待核实", "餐饮" if data["type"] == "food" else "住宿" if data["type"] == "homestay" else "文化游览"]
            resource.cover_image_url, resource.images = data.get("image", ""), [data["image"]] if data.get("image") else []
            merchant = merchants.get(data.get("merchant"))
            resource.merchant_id = merchant.id if merchant else None
            db.flush()
            if merchant and not db.query(ResourceMerchant).filter_by(resource_id=resource.id, merchant_id=merchant.id).first():
                db.add(ResourceMerchant(resource_id=resource.id, merchant_id=merchant.id))
            if not db.query(ResourceSource).filter_by(resource_id=resource.id, url=resource.source_url).first():
                db.add(ResourceSource(resource_id=resource.id, source_type="official", title="公开来源资料（非入驻认证）", url=resource.source_url, reliability_level="official", review_status="source_confirmed"))
            if not db.query(ActivityAvailability).filter_by(resource_id=resource.id).first():
                db.add(ActivityAvailability(resource_id=resource.id, status="requires_confirmation", note="未接入商户实时余位及价格，不代表已可预约。"))
        sections = {
            "村落介绍": place["description"],
            "历史文化": "广富林是上海重要的考古与文化遗址，承载早期聚落及农耕文明的历史线索。了解出土遗存应以展馆解说与考古研究为准。",
            "环境格局": "园区内的富林湖、展馆、古建及步行空间共同构成文化游览环境。各建筑有独立入口和位置，不使用园区中心点替代子景点。",
            "民俗文化": "可结合展示馆、古建与公共文化空间了解松江文化。宗教场所参观应遵守现场秩序，不擅自进入未开放空间。",
            "美食物产": "酒店周边有公开收录的餐饮与住宿候选。用餐时间按实际行程安排，餐费、房价、是否含早餐和可订状态均须实时确认。",
            "旅游导览": "可按文化展示馆、考古遗址展示馆、骨针广场等点位安排步行游览。朵云书院等尚未核实独立坐标的地点不绘制猜测标记。各馆开放与预约分别查询。"
        }
        for title, content in sections.items():
            doc = db.query(CultureDocument).filter_by(village_id=village.id, title=title).first()
            if not doc:
                doc = CultureDocument(village_id=village.id, title=title)
                db.add(doc)
            doc.content, doc.source_url, doc.review_status = content, place["source_url"], "source_confirmed"
            doc.tags = ["广富林", "公开来源", "未自动加入审核RAG"]
        if place.get("panorama_url"):
            panorama = db.query(CultureDocument).filter_by(village_id=village.id, title="360°云游").first()
            if not panorama:
                panorama = CultureDocument(village_id=village.id, title="360°云游")
                db.add(panorama)
            panorama.content = "广富林官网 360° 全景，点击在新标签页打开。"
            panorama.source_url = place["panorama_url"]
            panorama.review_status = "source_confirmed"
            panorama.tags = ["广富林", "官方全景"]
        credentials = []
        if local_operators:
            for username, nickname, key in [("fulin_yunqi", "云栖餐旅管家", "hilton"), ("fulin_shiguang", "富林拾光", "zaixiangfu")]:
                account = db.query(UserAccount).filter_by(username=username).first()
                if account:
                    continue  # never reset an existing account/password
                password = secrets.token_urlsafe(15)
                account = UserAccount(username=username, name=nickname, role="merchant", status="active", password_hash=hash_password(password))
                db.add(account)
                db.flush()
                for code in ("user", "merchant"):
                    role = db.query(Role).filter_by(code=code).one()
                    db.add(UserRole(user_id=account.id, role_id=role.id, status="active"))
                db.add(MerchantMember(user_id=account.id, merchant_id=merchants[key].id, role="owner", status="active"))
                db.add(OperationAuditLog(actor_role="admin", action="local_operator_fixture", target_type="user_account", target_id=account.id,
                                        detail_json={"environment": "local_development", "identity": "synthetic", "official_merchant_certification": False, "merchant_id": merchants[key].id}))
                credentials.append({"username": username, "nickname": nickname, "password": password, "purpose": "本地经营者联调，非真实商户官方账号"})
        if apply:
            db.commit()
            if credentials:
                (ROOT / "data/qa/guangfulin_local_accounts.json").write_text(json.dumps(credentials, ensure_ascii=False, indent=2), encoding="utf-8")
        else:
            db.rollback()
        return {"applied": apply, "destination_id": village.id, "resources": len(fixture["resources"]), "merchants": len(merchants), "new_local_accounts": len(credentials)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--local-operators", action="store_true")
    args = parser.parse_args()
    print(json.dumps(import_records(args.apply, args.local_operators)))
