"""Read-only, exact-name image references from public business records."""
import re
from collections import defaultdict
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import CommunityPost, CultureDocument, Merchant, MerchantMember, Resource, ResourceMerchant, ScenicSpot, Village
from app.services.private_access import authenticated_actor, public_items
from app.services.travel_hospitality import resource_names

router = APIRouter(prefix="/agent", tags=["agent"])


class GuideReferenceRequest(BaseModel):
    text: str = Field(min_length=1, max_length=60000)


def _images(values):
    result = []
    for value in values:
        if isinstance(value, dict):
            value = value.get("url") or value.get("image_url") or ""
        if not isinstance(value, str) or not value:
            continue
        try:
            parsed = urlsplit(value)
        except ValueError:
            continue
        if ((parsed.scheme in {"http", "https"} and parsed.netloc)
                or (value.startswith("/uploads/") and not parsed.netloc)):
            if value not in result:
                result.append(value)
    return result[:6]


@router.post("/place-references")
def place_references(payload: GuideReferenceRequest, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    # References are matched to prose, never to the appended search-results list.
    text = re.split(r"(?:^|\n)#{1,6}\s*参考来源", payload.text, maxsplit=1)[0]
    villages = {v.id: v for v in db.query(Village).all()}
    resources = db.query(Resource).filter(Resource.is_active == True).all()  # noqa: E712
    merchants = {m.id: m for m in db.query(Merchant).filter(Merchant.status.in_(["active", "pending_contact"])).all()}
    linked = defaultdict(set)
    for relation in db.query(ResourceMerchant).all():
        linked[relation.resource_id].add(relation.merchant_id)
    operator_ids = {m.merchant_id for m in db.query(MerchantMember).filter_by(status="active").all()}
    candidates = defaultdict(list)

    def add(kind, row_id, name, village, description, images, url, source, explicit_region=""):
        if not name or len(name) < 2 or name not in text:
            return
        region = explicit_region or (" · ".join(dict.fromkeys(x for x in (village.province, village.city, village.district) if x)) if village else "")
        candidates[name].append(dict(key=f"{kind}:{row_id}:{name}", kind=kind, id=row_id,
                                    name=name, region=region, description=(description or "")[:12000],
                                    images=_images(images), url=url, source=source,
                                    village_name=village.name if village else ""))

    public_culture = defaultdict(list)
    for document in db.query(CultureDocument).filter(CultureDocument.review_status.in_(["source_confirmed", "reviewed"])).order_by(CultureDocument.id).all():
        public_culture[document.village_id].append(f"### {document.title}\n{document.content}")
    for v in villages.values():
        description = "\n\n".join([v.description or "", *public_culture[v.id]])
        add("village", v.id, v.name, v, description, [v.cover_image_url, *(v.images or [])],
            f"/destinations/{v.id}", "收录村落")
    for r in resources:
        v = villages.get(r.village_id)
        if v:
            names = resource_names(r.name)
            reference_name = next((name for name in names if name in text), r.name)
            add("resource", r.id, reference_name, v, r.description, [r.cover_image_url, *(r.images or [])],
                f"/destinations/{v.id}/spots/{r.id}", "餐饮商户" if r.resource_type in {"food", "cafe"} else "住宿商户" if r.resource_type in {"homestay", "hotel"} else "收录景点 / 文旅资源")
            if reference_name in candidates:
                row = next((item for item in candidates[reference_name] if item["key"] == f"resource:{r.id}:{reference_name}"), None)
                if row is not None:
                    ids = linked[r.id] | ({r.merchant_id} if r.merchant_id else set())
                    row["merchants"] = [dict(id=m.id, name=m.name, merchant_type=m.merchant_type,
                                             description=m.description, contact_phone=m.contact_phone,
                                             has_operator=m.id in operator_ids, identity_verified=False)
                                         for mid in sorted(ids) if (m := merchants.get(mid))]
                    row["resource_type"] = r.resource_type
                    row["address"] = r.address
                    row["open_time"] = r.open_time
                    row["longitude"] = r.longitude or None
                    row["latitude"] = r.latitude or None
                    row["source_url"] = r.source_url
                    for alias_name in names:
                        if alias_name != reference_name and alias_name in text:
                            alias = dict(row, key=f"resource:{r.id}:{alias_name}", name=alias_name)
                            candidates[alias_name].append(alias)
    resource_map = {r.id: r for r in resources}
    for s in db.query(ScenicSpot).filter(ScenicSpot.verification_status.in_(["verified", "source_confirmed"])).all():
        v, r = villages.get(s.village_id), resource_map.get(s.resource_id)
        if v:
            images = [r.cover_image_url, *(r.images or [])] if r else []
            add("spot", s.id, s.name, v, s.description, images,
                f"/destinations/{v.id}/spots/{s.id}", "收录景点")

    # Reuse the same ownership/publication guards as the public community map.
    from app.api.community import _published_source
    for post in db.query(CommunityPost).filter(CommunityPost.status == "published").order_by(CommunityPost.id.desc()).all():
        source = _published_source(db, post) if post.itinerary_id else None
        if post.itinerary_id and not source:
            continue
        destination_villages = [v for v in villages.values() if post.destination == v.name]
        for v in destination_villages or [None]:
            add("community", post.id, post.destination, v, post.content or post.excerpt,
                [post.cover_image_url], f"/community/{post.id}", f"公开攻略：{post.title}")
        if source:
            v = villages.get(source.village_id)
            for item in public_items(source):
                meta = item.get("meta_json") or {}
                images = meta.get("images") or []
                if images:
                    region = meta.get("region") or " · ".join(str(meta[k]) for k in ("province", "city", "district") if meta.get(k))
                    # Legacy itinerary village IDs are not evidence of a point's region.
                    context = v if v and (post.destination == v.name or item["place_name"] == v.name) else None
                    add("community", post.id, item["place_name"], context, post.content or post.excerpt,
                        images, f"/community/{post.id}", f"公开攻略：{post.title}", str(region))

    result = []
    for name, rows in candidates.items():
        # Same-name places in different regions require an explicit region/village.
        locations = {(r["region"], r["village_name"]) for r in rows if r["region"]}
        if len(locations) > 1:
            specific = [r for r in rows if r["village_name"] and r["village_name"] != name and r["village_name"] in text]
            rows = specific or [r for r in rows if any(part in text for part in r["region"].split(" · ") if part)]
            if len({(r["region"], r["village_name"]) for r in rows}) > 1:
                continue
        unique = {}
        for row in rows:
            if row["key"] in unique:
                existing = unique[row["key"]]
                existing["images"] = list(dict.fromkeys([*existing["images"], *row["images"]]))[:6]
            else:
                unique[row["key"]] = row
        result.extend(list(unique.values())[:6])
    # Sourced public coordinates only; no personal request JSON, chat or owner fields.
    return {"references": result[:60]}
