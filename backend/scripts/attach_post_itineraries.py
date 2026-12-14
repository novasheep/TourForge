"""为社区攻略补建结构化行程（逐日点位 + 地图），并把帖子关联到行程。

社区详情页只有帖子带 itinerary_id 时才显示「Day 逐日安排 + 右栏地图」。
脚本按每篇攻略的村落与天数，从已收录资源中挑选点位、补齐坐标（缺坐标的
用高德地理编码），写入 ChatSession / Itinerary / ItineraryItem 并回填帖子。

用法（backend 目录、city 环境）：
    python scripts/attach_post_itineraries.py
"""
from __future__ import annotations

import asyncio
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal  # noqa: E402
from app.models import ChatSession, CommunityPost, Itinerary, ItineraryItem, Resource, UserAccount, Village  # noqa: E402
from app.services.amap_service import AmapService  # noqa: E402

# 帖子 -> 行程配置：每天的点位（按资源名匹配已收录资源，找不到就按名称建点）
PLANS: dict[int, dict] = {
    16: {  # 小北在旅行 · 袁家村 2 天
        "village_id": 6,
        "destination": "陕西省咸阳市礼泉县 袁家村",
        "transport": "driving",
        "days": [
            [
                ("袁家村", "10:00", 30, 0, "从西安自驾约 1.5 小时抵达，村口停车场停好车后先熟悉一下村子。"),
                ("关中民俗小吃街", "10:30", 120, 120, "边逛边吃，四个人分食最划算；11 点左右人开始多，先玩后吃。"),
                ("袁家村传统作坊街", "14:00", 120, 100, "看油坊、醋坊、辣子坊，选一项手作体验，适合朋友一起动手。"),
                ("袁家村·烟霞巷沉浸式主题街区", "16:30", 90, 0, "傍晚光线柔和，老墙和灯笼很好拍，适合慢慢晃。"),
                ("袁家村民俗客栈", "20:00", 0, 360, "住村里客栈两间房，夜晚村子安静，适合早点休息。"),
            ],
            [
                ("礼泉袁家村自然生态观光园", "09:00", 120, 0, "早上沿着生态园和甘河湿地走一圈，呼吸新鲜空气。"),
                ("昭陵博物馆", "13:00", 120, 120, "顺路看唐昭陵的陪葬墓群与碑石，返程前收个有文化的尾。"),
            ],
        ],
    },
    12: {  # 屋顶上的猫 · 宏村 1 天
        "village_id": 3,
        "destination": "安徽省黄山市黟县 宏村",
        "transport": "walking",
        "days": [
            [
                ("南湖书院", "08:30", 60, 0, "清晨南湖水面最静，先拍倒影再去书院；人少时分分钟出片。"),
                ("月沼", "10:00", 40, 0, "上午顺光，水塘呈半月形，白墙黛瓦倒映其中，是宏村最经典的机位。"),
                ("承志堂", "11:30", 50, 0, "木雕门罩和厅堂细节值得细看，光线好的时候木纹清晰，适合拍特写。"),
                ("宏村汪氏宗祠", "13:30", 40, 0, "徽派宗祠格局完整，匾额楹联保存较好，人少时听风也舒服。"),
                ("宏村-敬德堂", "14:30", 40, 0, "偏院安静，适合慢拍门楼和天井，游客通常不会走到这里。"),
                ("宏村-古银杏树", "16:00", 60, 0, "傍晚逆光拍落叶，秋末尤其好看，记得留到最后收光。"),
            ],
        ],
    },
    18: {  # 山茶花开 · 蜀马村 1 天
        "village_id": 11,
        "destination": "安徽省宣城市绩溪县 蜀马村",
        "transport": "driving",
        "days": [
            [
                ("村口石碑", "09:30", 20, 0, "从芜湖自驾约 2.5 小时，村口石碑是第一个打卡点，先看村落导览。"),
                ("聚贤亭", "10:00", 30, 0, "村中歇脚处，看看老房子依山而建的格局，听村里的水声。"),
                ("水碓", "10:40", 60, 0, "蜀马村最有代表性的传统设施，看水车带动石碓磨米，适合带孩子体验。"),
                ("觉乘寺遗址", "12:00", 30, 0, "遗址安静，残存的石构件与老树搭配很上镜，适合拍人文。"),
                ("上村干岭洞", "14:00", 90, 0, "下午沿着村道上山到干岭洞，视野开阔，能俯瞰整个村子。"),
                ("蜀马书院田（遗址）", "15:40", 40, 0, "返程前路过书院田遗址，感受村子重教的旧传统。"),
            ],
        ],
    },
    14: {  # 刚好遇见你 · 广富林 1 天
        "village_id": 22,
        "destination": "上海市松江区 广富林文化遗址",
        "transport": "walking",
        "days": [
            [
                ("广富林文化遗址-骨针广场", "09:30", 30, 0, "进园第一站，巨大的骨针雕塑逆光时呈剪影，清晨游客最少。"),
                ("广富林文化展示馆", "10:10", 90, 50, "水下博物馆全园核心，建筑屋顶浮在水面，展厅从崧泽一路讲到广富林。"),
                ("广富林文化遗址-知也禅寺", "13:00", 40, 0, "唐风红墙灰瓦，11 月午后侧光最柔，穿素色或浅色衣服更衬红墙。"),
                ("朵云书院(广富林店)", "14:00", 60, 0, "老宅改的书店，天井、木格窗与素色书架，天井斜切下来的光最好看。"),
                ("广富林文化遗址考古遗址展示馆", "15:20", 40, 0, "看考古现场剖面与先民生活复原，理解「上海之根」四个字的分量。"),
            ],
        ],
    },
    15: {  # 小舟从此去 · 西古堡 2 天
        "village_id": 20,
        "destination": "河北省张家口市蔚县 西古堡村",
        "transport": "driving",
        "days": [
            [
                ("暖泉古镇-西古堡", "10:30", 120, 0, "从北京自驾约 3.5 小时，先逛西古堡的瓮城与南北主街，看明清堡墙。"),
                ("地藏寺", "14:00", 60, 0, "堡内古庙，殿内彩塑与梁架保存得不错，适合安静看建筑。"),
            ],
            [
                ("西古堡村", "09:30", 180, 0, "第二天慢慢走巷子，老宅门楼和土墙很有年代感；傍晚去暖泉古镇看打树花。"),
            ],
        ],
    },
    21: {  # 拾光旅人 · 宏村 2 天
        "village_id": 3,
        "destination": "安徽省黄山市黟县 宏村",
        "transport": "walking",
        "days": [
            [
                ("南湖书院", "11:40", 60, 0, "高铁到黄山北再转大巴，中午进村先去南湖书院，看徽派书院的空间秩序。"),
                ("月沼", "14:00", 50, 0, "下午在水塘边等光，白墙黛瓦的倒影是整个宏村最稳的一张。"),
                ("承志堂", "15:30", 60, 0, "木雕是这趟的重点，承志堂的门罩和厅堂雕工最值得细看。"),
            ],
            [
                ("宏村传统木雕建筑艺术", "09:30", 90, 0, "早上人少，专门看木雕纹样，阴天反而能看清细节。"),
                ("宏村汪氏宗祠", "11:00", 40, 0, "顺路看宗祠，了解徽州宗族与村落格局。"),
                ("宏村-古银杏树", "13:30", 60, 0, "返程前去看老银杏，秋末落叶铺满石板路，拍完再走。"),
            ],
        ],
    },
}


async def ensure_coords(db, amap: AmapService, name: str, village: Village, fallback: tuple[float, float]) -> tuple[float, float]:
    """优先用已收录资源坐标，其次高德地理编码，最后回退到村落中心附近。"""
    res = db.query(Resource).filter(Resource.village_id == village.id, Resource.name.ilike(f"%{name}%")).first()
    if res and res.longitude and res.latitude:
        return float(res.longitude), float(res.latitude)
    query = f"{village.province}{village.city}{village.district}{name}"
    coords = None
    try:
        coords = await amap.geocode(query)
        if not coords:
            coords = await amap.search_place(name, city=village.city or village.province)
    except Exception:
        pass
    if coords:
        return float(coords[0]), float(coords[1])
    return fallback


async def main() -> None:
    db = SessionLocal()
    amap = AmapService()
    try:
        for post_id, plan in PLANS.items():
            post = db.get(CommunityPost, post_id)
            if not post:
                print(f"跳过 #{post_id}：帖子不存在")
                continue
            village = db.get(Village, plan["village_id"])
            if not village:
                print(f"跳过 #{post_id}：村落不存在")
                continue

            itinerary = None
            if post.itinerary_id:
                itinerary = db.get(Itinerary, post.itinerary_id)
            if itinerary is None:
                session = ChatSession(
                    user_id=post.user_id,
                    guest_id=f"user:{post.user_id}" if post.user_id else "",
                    village_id=village.id,
                    title=post.title[:200],
                )
                db.add(session)
                db.flush()
                itinerary = Itinerary(
                    session_id=session.id,
                    village_id=village.id,
                    title=post.title[:160],
                    status="published",
                    request_json={
                        "destination": plan["destination"],
                        "days": len(plan["days"]),
                        "transport": plan["transport"],
                        "source": "community_post",
                    },
                    score_json={},
                    map_url="",
                    total_cost=0,
                    total_minutes=0,
                )
                db.add(itinerary)
                db.flush()
            else:
                db.query(ItineraryItem).filter(ItineraryItem.itinerary_id == itinerary.id).delete(synchronize_session=False)
                db.flush()

            total_cost = 0.0
            total_minutes = 0
            center = (float(village.center_lng or 0), float(village.center_lat or 0))
            for day_index, items in enumerate(plan["days"], start=1):
                for order, (name, arrival, duration, cost, reason) in enumerate(items, start=1):
                    lng, lat = await ensure_coords(db, amap, name, village, center)
                    res = db.query(Resource).filter(Resource.village_id == village.id, Resource.name.ilike(f"%{name}%")).first()
                    images = [u for u in (res.images or [])] if res else []
                    if res and res.cover_image_url and res.cover_image_url not in images:
                        images.insert(0, res.cover_image_url)
                    db.add(ItineraryItem(
                        itinerary_id=itinerary.id,
                        resource_id=res.id if res else None,
                        day=day_index,
                        order_no=order,
                        place_name=name,
                        longitude=lng,
                        latitude=lat,
                        arrival_time=arrival,
                        duration_minutes=duration,
                        estimated_cost=float(cost),
                        reservation_status="not_required",
                        verification_status="verified" if lng and lat else "pending",
                        reason=reason,
                        meta_json={
                            "edited": False,
                            "point_type": "scenic",
                            "include_in_route": True,
                            "show_in_community": True,
                            "region": plan["destination"],
                            "images": images[:6],
                        },
                    ))
                    total_cost += float(cost)
                    total_minutes += duration
                    print(f"  #{post_id} Day{day_index}-{order} {name} ({lng:.5f}, {lat:.5f})")

            itinerary.total_cost = total_cost
            itinerary.total_minutes = total_minutes
            post.itinerary_id = itinerary.id
            db.commit()
            print(f"[OK] #{post_id} 已关联行程 #{itinerary.id}（{len(plan['days'])} 天）")

        # 清理：为不带行程的旧帖保留原样
        print("完成。")
    finally:
        db.close()


if __name__ == "__main__":
    asyncio.run(main())
