"""Import eight museum villages, their six sections and verified Amap POIs.

Run with the city Python from repository root. --collect saves source evidence;
--apply writes the reviewed bundle to MySQL. Existing rows are never deleted.
"""
import argparse
import asyncio
import concurrent.futures
import html
import json
import math
import re
import sys
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
BUNDLE = ROOT / "database/seed/dmctv_villages.json"
SELECTION = [("山西省", "14052210101"), ("湖南省", "43112510301"), ("湖北省", "6420000000054"),
             ("河南省", "541058111508"), ("江苏省", "32050610701"), ("福建省", "35082521001"),
             ("重庆市", "50024211101"), ("河北省", "13072610502")]
SECTIONS = {"历史文化": ["clls", "lsrw", "lssj"], "环境格局": ["clfm", "clgj", "clxz"],
            "民俗文化": ["jqhd", "jscl", "hsjq", "tswh"], "美食物产": ["tswc", "syjs", "mwms"],
            "旅游导览": ["rclx", "cndl"]}
PAGES = {"村落介绍": "Index.html", "历史文化": "VillageProfile.html", "环境格局": "History.html",
         "民俗文化": "FolkCulture.html", "美食物产": "Living.html", "旅游导览": "TravelGuide.html"}


def clean(value):
    value = re.sub(r"<br\s*/?>|</p>", "\n\n", str(value or ""), flags=re.I)
    return html.unescape(re.sub(r"<[^>]*>", "", value)).replace("\xa0", " ").strip()


def collect_one(pair):
    import httpx
    province, code = pair
    base = f"https://www.dmctv.cn/main/villages/{code}/"
    raw = {}
    keys = ["clgs", "qjzs", "clgktp", "clgkbanner"] + [key for group in SECTIONS.values() for key in group]
    with httpx.Client(trust_env=False, timeout=25, follow_redirects=True) as client:
        for key in keys:
            response = client.get(base + f"data/{key}.json")
            if response.status_code == 200:
                try:
                    raw[key] = response.json()
                except ValueError:
                    pass
        info = raw["clgs"][0]
        # Read the real panorama configuration, then verify the same-host viewer.
        panorama = urljoin("https://www.dmctv.cn", raw["qjzs"][0]["weburl"])
        if not panorama.startswith("https://www.dmctv.cn/"):
            panorama = f"https://www.dmctv.cn/media/360/{code}/360VR/index.html"
        viewer = client.get(panorama)
        if viewer.status_code != 200 or "<html" not in viewer.text.lower():
            raise RuntimeError(f"Panorama unavailable: {code}")
    name, region = info["clname"], info["fname"]
    parts = re.match(r"(?:(.*?市|.*?自治州))?(.*?(?:县|区|市))(.*)", region)
    city, district, town = parts.groups() if parts else (province, "", region)
    if province == "重庆市":
        city, district, town = province, "酉阳土家族苗族自治县", "酉水河镇"
    sections = [{"title": "村落介绍", "content": f"{region}\n{name}\n{clean(info.get('cltd'))}\n\n{clean(info['clzs'])}", "source_url": base + "Index.html", "images": []}]

    def images(rows):
        result = []
        for row in rows if isinstance(rows, list) else []:
            if not isinstance(row, dict):
                continue
            image = row.get("img") or row.get("url") or row.get("src")
            if image:
                result.append({"url": urljoin(base, image), "caption": clean(row.get("title") or row.get("name") or name), "source_url": base + "Index.html"})
            if isinstance(row.get("imgs"), list):
                result.extend(images(row["imgs"]))
        return result

    sections[0]["images"] = (images(raw.get("clgktp", [])) or images(raw.get("clgkbanner", [])))[:3]
    cover = images(raw.get("clgkbanner", [])) or sections[0]["images"]
    for title, keys in SECTIONS.items():
        text, pictures = [], []
        for key in keys:
            for row in raw.get(key, []) if isinstance(raw.get(key), list) else []:
                if isinstance(row, dict):
                    body = clean(row.get("content") or row.get("info") or "")
                    if body:
                        text.append(clean(row.get("title")) + "\n\n" + body)
                    pictures.extend(images([row]))
        sections.append({"title": title, "content": "\n\n".join(text).strip() or "该栏目原站暂未提供文字资料。", "source_url": base + PAGES[title], "images": pictures[:2]})
    return {"code": code, "name": name, "province": province, "city": city or province, "district": district, "town": town,
            "description": clean(info["clzs"]), "source_url": base + "panorama.html", "panorama_url": panorama,
            "cover_image_url": cover[0]["url"] if cover else "", "sections": sections, "raw": raw}


def distance(a, b):
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * math.cos(lat), a[1] - b[1]) * 111


async def locate(rows):
    from app.services.amap_service import AmapService
    amap = AmapService()
    async def search(query, city, offset=10):
        for attempt in range(3):
            await asyncio.sleep(0.65 + attempt)
            found = await amap.search_places(query, city=city, offset=offset)
            if found:
                return found
        return []
    for v in rows:
        center_query = {"乘马岗村": "乘马会馆", "高家台村": "高家台村民委员会", "河湾村": "河湾村村民委员会", "培田村": "培田古民居"}.get(v["name"], v["name"])
        found = await search(center_query, city=v["district"] or v["city"])

        exact = [p for p in found if (v["name"].removesuffix("村") in p["name"] or center_query == p["name"]) and p["district"] == v["district"]]
        if not exact:
            found = await search(v["name"], city=v["district"], offset=10)
            exact = [p for p in found if (v["name"].removesuffix("村") in p["name"] or center_query == p["name"]) and p["district"] == v["district"]]
        if not exact and v.get("center"):
            exact = [v["center"]]
        if not exact:
            raise RuntimeError(f"Village coordinate needs review: {v['name']}: {[p['name'] for p in found]}")
        if v["name"] in {"高家台村", "河湾村", "乘马岗村"}:
            admin = await search(v["name"].removesuffix("村") + "村民委员会", city=v["district"], offset=5)
            verified_admin = [p for p in admin if v["name"].removesuffix("村") in p["name"] and "村民委员会" in p["name"] and p["district"] == v["district"]]
            if verified_admin:
                exact = verified_admin + exact
        center = sorted(exact, key=lambda p: (0 if p["name"] == center_query else 1 if p["name"] == v["name"] else 2 if "村民委员会" in p["name"] else 4 if "政府机构" in p["type"] else 3))[0]
        v["center"] = center
        # Search scoped POIs and retain only actual scenic/cultural POIs nearby.
        scenic = await search(v["name"] + " 景点", city=v["city"], offset=10)
        queries = {"乘马岗村": ["乘马会馆", "三条半枪纪念馆"], "培田村": ["培田古民居", "培田南山书院"], "上甘棠村": ["文昌阁", "上甘棠博物馆"], "陆巷古村": ["陆巷惠和堂"]}
        for query in queries.get(v["name"], []):
            scenic.extend(await search(query, city=v["district"], offset=5))
        source_text = "\n".join(d["content"] for d in v["sections"])
        stem = v["name"].removesuffix("村")
        scenic = [p for p in scenic if p["name"] in source_text or stem in p["name"] or any(q in p["name"] for q in queries.get(v["name"], []))]
        v["resources"] = [p for p in scenic if p["district"] == v["district"] and distance((p["longitude"], p["latitude"]), (center["longitude"], center["latitude"])) < 6 and ("风景" in p["type"] or "文物" in p["type"])]
        if not v["resources"]:
            v["resources"] = [p for p in exact if "风景" in p["type"] or "文物" in p["type"]][:3]
        v["resources"] = list({p["poi_id"]: p for p in v["resources"]}.values())
        print(v["name"], center["name"], center["longitude"], center["latitude"], "scenic", [p["name"] for p in v["resources"]], flush=True)


def apply(rows):
    from app.core.database import SessionLocal
    from app.models import CultureDocument, Resource, ResourceSource, Village, MediaAsset, UserAccount
    from app.services.storage_service import StorageService
    import httpx
    storage = StorageService()
    with SessionLocal() as db, httpx.Client(trust_env=False, timeout=30, follow_redirects=True) as client:
        admin = db.query(UserAccount).filter(UserAccount.role == "admin").first()
        for row in rows:
            v = db.query(Village).filter(Village.name == row["name"], Village.province == row["province"]).first()
            if not v:
                v = Village(name=row["name"], province=row["province"])
                db.add(v)
                db.flush()
            v.city, v.district, v.town = row["city"], row["district"], row["town"]
            v.description, v.source_url = row["description"], row["source_url"]
            v.center_lng, v.center_lat = row["center"]["longitude"], row["center"]["latitude"]
            v.amap_poi_id = row["center"]["poi_id"]
            v.verification_level = "source_confirmed"

            def archive_image(image):
                url = image["url"]
                try:
                    response = client.get(url)
                    response.raise_for_status()
                    if not response.headers.get("content-type", "").startswith("image/"):
                        return None
                    stored = storage.upload(response.content, url.rsplit("/", 1)[-1].split("?")[0], response.headers["content-type"], prefix="villages")
                    if stored:
                        db.add(MediaAsset(owner_key=f"user:{admin.id}" if admin else "admin", uploader_id=admin.id if admin else None, url=stored, object_name=storage.object_name_from_url(stored), filename=url.rsplit("/", 1)[-1].split("?")[0][:200], content_type=response.headers["content-type"], size_bytes=len(response.content), scope="admin"))
                    return {**image, "url": stored, "original_url": url} if stored else None
                except httpx.HTTPError:
                    return None

            if row["cover_image_url"] and not v.cover_image_url:
                cover = archive_image({"url": row["cover_image_url"], "caption": v.name, "source_url": v.source_url})
                if cover:
                    v.cover_image_url = cover["url"]
            for section in row["sections"]:
                doc = db.query(CultureDocument).filter(CultureDocument.village_id == v.id, CultureDocument.title == section["title"]).first()
                if not doc:
                    doc = CultureDocument(village_id=v.id, title=section["title"])
                    db.add(doc)
                doc.content, doc.source_url, doc.review_status = section["content"], section["source_url"], "source_confirmed"
                doc.tags = ["dmctv", "display-only", row["code"]]
                if not doc.images:
                    doc.images = [pic for image in section["images"] if (pic := archive_image(image))]
            existing_docs = db.query(CultureDocument).filter(CultureDocument.village_id == v.id).all()
            fallback_images = [image for doc in existing_docs for image in (doc.images or [])]
            if not v.cover_image_url and fallback_images:
                v.cover_image_url = fallback_images[0]["url"]
            intro_doc = next((doc for doc in existing_docs if doc.title == "村落介绍"), None)
            if intro_doc and not intro_doc.images and fallback_images:
                intro_doc.images = fallback_images[:2]
            for point in row["resources"]:
                resource = db.query(Resource).filter(Resource.village_id == v.id, Resource.amap_poi_id == point["poi_id"]).first()
                if not resource:
                    resource = Resource(village_id=v.id, name=point["name"], resource_type="culture")
                    db.add(resource)
                    db.flush()
                resource.address = point["address"]
                resource.longitude, resource.latitude, resource.amap_poi_id = point["longitude"], point["latitude"], point["poi_id"]
                resource.source_url, resource.verification_status = row["source_url"], "source_confirmed"
                resource.description = f"高德收录的{point['name']}，位于{point['province']}{point['city']}{point['district']}。具体开放及费用请以当地公告为准。"
                source_url = f"https://www.amap.com/place/{point['poi_id']}"
                if not db.query(ResourceSource).filter(ResourceSource.resource_id == resource.id, ResourceSource.url == source_url).first():
                    db.add(ResourceSource(resource_id=resource.id, title=point["name"] + " · 高德POI", url=source_url, reliability_level="official", review_status="source_confirmed"))
            db.commit()
            print("saved", v.id, v.name, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--collect", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.collect:
        rows = list(concurrent.futures.ThreadPoolExecutor(8).map(collect_one, SELECTION))
        BUNDLE.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
        asyncio.run(locate(rows))
        BUNDLE.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    if args.apply:
        apply(json.loads(BUNDLE.read_text(encoding="utf-8")))
