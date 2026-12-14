"""写入多地区真实村落样例数据（公开资料整理，核验等级标记为 source_confirmed / seed_public）。

用途：让「发现乡野」在多个省份都有可展示的真实目的地，便于跨村搜索与行程规划演示。
数据来源：各地文旅公开资料与世界旅游组织“最佳旅游乡村”榜单等公开信息整理，
      具体开放时间、价格、营业状态需后续人工核验补充。

用法: python database/seed/real_villages_seed.py
脚本幂等：按村落名称去重，已存在则跳过。
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.core.database import SessionLocal  # noqa: E402
from app.models import Resource, Village  # noqa: E402

VILLAGES = [
    {
        "name": "余村",
        "province": "浙江省", "city": "湖州市", "district": "安吉县", "town": "天荒坪镇",
        "center_lng": 119.68, "center_lat": 30.55,
        "development_stage": "verified", "verification_level": "source_confirmed",
        "description": "“绿水青山就是金山银山”理念发源地，三面环山、竹海连绵，2021 年入选联合国世界旅游组织首批“最佳旅游乡村”。",
        "resources": [
            ("余村矿山遗址公园", "culture", "以废弃矿山生态修复为核心的纪念地，讲述从“石头经济”到生态旅游的转型故事。", 0, 0.82, ["生态修复", "研学", "乡村故事"], 60),
            ("余村竹海步道", "nature", "天目山北麓竹海中的慢行步道，适合竹林徒步与自然观察。", 0, 0.6, ["竹海", "自然风光", "徒步"], 90),
            ("余村青创农场", "workshop", "青年返乡创业的农创空间，可体验竹编、农事与乡村咖啡。", 60, 0.7, ["竹编", "手作", "农创"], 75),
        ],
    },
    {
        "name": "宏村",
        "province": "安徽省", "city": "黄山市", "district": "黟县", "town": "宏村镇",
        "center_lng": 117.99, "center_lat": 29.90,
        "development_stage": "verified", "verification_level": "source_confirmed",
        "description": "始建于南宋的徽派古村落，现存明清古建筑 138 幢，2000 年列入世界文化遗产，素有“中国画里的乡村”之称。",
        "resources": [
            ("南湖书院", "culture", "宏村南湖畔的徽派书院，是徽州崇文重教传统与书院建筑的典型代表。", 0, 0.9, ["徽派建筑", "书院", "世界遗产"], 60),
            ("月沼", "culture", "宏村中心的半月形水塘，牛形村落水系的核心，晨昏光影尤为著名。", 0, 0.88, ["水系", "摄影", "古村"], 40),
            ("徽州三雕体验坊", "workshop", "可体验砖雕、木雕、石雕等徽州传统技艺的工坊。", 80, 0.85, ["砖雕", "非遗", "手作"], 90),
        ],
    },
    {
        "name": "篁岭村",
        "province": "江西省", "city": "上饶市", "district": "婺源县", "town": "江湾镇",
        "center_lng": 117.86, "center_lat": 29.18,
        "development_stage": "verified", "verification_level": "source_confirmed",
        "description": "“挂在山崖上的古村”，以“晒秋”民俗景观闻名，2023 年入选联合国世界旅游组织“最佳旅游乡村”。",
        "resources": [
            ("篁岭晒秋人家", "culture", "依山而建的徽派民居与晒秋景观，是篁岭最具代表性的民俗场景。", 0, 0.9, ["晒秋", "徽派民居", "民俗"], 90),
            ("天街古巷", "culture", "沿山势铺展的青石板天街，串联徽派商铺与非遗业态。", 0, 0.8, ["古巷", "非遗业态"], 60),
            ("篁岭梯田花海", "nature", "春季油菜花、秋季晒秋与层叠梯田构成的乡村景观。", 0, 0.7, ["梯田", "花海", "摄影"], 75),
        ],
    },
    {
        "name": "沙溪古镇",
        "province": "云南省", "city": "大理白族自治州", "district": "剑川县", "town": "沙溪镇",
        "center_lng": 99.85, "center_lat": 26.32,
        "development_stage": "verified", "verification_level": "source_confirmed",
        "description": "茶马古道上唯一完整幸存的古集市，群山环抱、石板路与古戏台保存完好，保留着原始安宁的古镇生活。",
        "resources": [
            ("寺登街古集市", "culture", "沙溪古镇核心的四方街集市，是茶马古道上的重要贸易节点。", 0, 0.9, ["茶马古道", "古集市", "世界纪念性建筑"], 60),
            ("兴教寺", "culture", "明代白族密宗寺院，是沙溪古镇历史与建筑的重要见证。", 0, 0.85, ["白族", "古寺", "壁画"], 45),
            ("沙溪田园骑行", "nature", "沿黑潓江与周边白族村落的田园骑行路线。", 30, 0.6, ["骑行", "田园", "自然风光"], 120),
        ],
    },
    {
        "name": "袁家村",
        "province": "陕西省", "city": "咸阳市", "district": "礼泉县", "town": "烟霞镇",
        "center_lng": 108.36, "center_lat": 34.53,
        "development_stage": "verified", "verification_level": "source_confirmed",
        "description": "被誉为“关中非遗文化传承地”，将关中传统民居、作坊与活态民俗整体保护开发，是传统村落非遗利用的典型案例。",
        "resources": [
            ("关中民俗小吃街", "food", "汇集关中特色面食与手工作坊的民俗小吃街。", 40, 0.8, ["关中美食", "民俗"], 90),
            ("非遗手工作坊", "workshop", "入驻非遗传承人的作坊，可体验织布、醋坊、油坊等传统技艺。", 50, 0.85, ["非遗工坊", "手作", "传承人"], 90),
            ("袁家村民俗客栈", "homestay", "由关中传统民居改造的乡村住宿体验。", 200, 0.7, ["民宿", "关中民居"], 60),
        ],
    },
    {
        "name": "肇兴侗寨",
        "province": "贵州省", "city": "黔东南苗族侗族自治州", "district": "黎平县", "town": "肇兴镇",
        "center_lng": 109.25, "center_lat": 25.90,
        "development_stage": "verified", "verification_level": "source_confirmed",
        "description": "有“侗乡第一寨”之称，鼓楼、花桥、戏台与侗族大歌、蜡染等非遗共同构成侗寨文化景观。",
        "resources": [
            ("肇兴鼓楼群", "culture", "侗寨以鼓楼为核心，肇兴五大鼓楼是侗族建筑与社区文化的代表。", 0, 0.9, ["鼓楼", "侗族建筑", "侗寨"], 60),
            ("侗族大歌表演", "culture", "人类非物质文化遗产侗族大歌的原生态多声部演唱。", 80, 0.92, ["侗族大歌", "非遗", "演出"], 75),
            ("侗布蜡染工坊", "workshop", "可体验侗布织造与蜡染方巾制作的非遗工坊。", 70, 0.85, ["蜡染", "侗布", "手作"], 90),
        ],
    },
]


def main() -> None:
    db = SessionLocal()
    created = 0
    try:
        for item in VILLAGES:
            if db.query(Village).filter(Village.name == item["name"]).first():
                print(f"跳过（已存在）：{item['name']}")
                continue
            village = Village(
                name=item["name"],
                province=item["province"],
                city=item["city"],
                district=item["district"],
                town=item["town"],
                description=item["description"],
                center_lng=item["center_lng"],
                center_lat=item["center_lat"],
                cover_image_url="",
                development_stage=item["development_stage"],
                verification_level=item["verification_level"],
            )
            db.add(village)
            db.flush()
            for name, rtype, desc, cost, culture, tags, duration in item["resources"]:
                db.add(
                    Resource(
                        village_id=village.id,
                        name=name,
                        resource_type=rtype,
                        address=f"{item['province']}{item['city']}{item['district']}{item['town']}",
                        description=desc,
                        duration_minutes=duration,
                        estimated_cost=cost,
                        culture_score=culture,
                        local_benefit_score=0.7,
                        tags=tags,
                        verification_status="source_confirmed",
                        is_active=True,
                        source_url="",
                    )
                )
            created += 1
            print(f"已写入：{item['name']}（{len(item['resources'])} 个资源）")
        db.commit()
        total = db.query(Village).count()
        print(f"完成，新增 {created} 个村落，数据库现有村落 {total} 个。")
    finally:
        db.close()


if __name__ == "__main__":
    main()
