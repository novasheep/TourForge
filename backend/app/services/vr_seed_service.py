"""罗田村 VR 云游数据的幂等初始化。

数据原则：
- 村落史实、古街长度、世大夫第、绣花楼、更楼等文字均来自公开资料，并在 source_url 中保留来源；
- 地图坐标只采用可核实的高德地图 POI 点位（GCJ-02）。前街/横街/后街/更楼/绣花楼没有
  可靠公开点位，longitude/latitude 保持 NULL，verification_status='pending'；
- 三维场景为概念演示，不冒充实景航拍或测绘成果；
- 重复执行不会产生重复记录，也不会覆盖已导入的真实全景图地址。
"""

from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models import CultureDocument, ScenicSpot, Village, VillageVrConfig, VrScene, VrSceneHotspot

SOURCE_GOV_SHIDAFUDI = "https://anyi.nc.gov.cn/ayxzf/ltsdfd/nav_tt.shtml"
SOURCE_FANGZHI = "https://ysgc.jxnews.com.cn/system/2022/07/08/019702403.shtml"
SOURCE_BAIKE_LUOTIAN = "https://baike.baidu.com/item/%E7%BD%97%E7%94%B0%E6%9D%91/22914753"
SOURCE_BAIKE_XIUHUALOU = "https://baike.baidu.com/item/%E7%BB%A3%E8%8A%B1%E6%A5%BC/22187088"

# 高德地图 POI：安义古村群景区 B031700138 的参考点为 115.602528,28.746630；
# 该点仅代表景区范围参考，不作为村内建筑坐标。
AMAP_SCENIC_AREA_REFERENCE = (115.602528, 28.746630)
AMAP_LUOTIAN_VILLAGE_COMMITTEE = ("B031704ZVD", 115.604214, 28.748004)
AMAP_SHIDAFUDI = ("B0KUFC6HA3", 115.608735, 28.748560)
AMAP_ANCIENT_CAMPHOR = ("B0FFKF2DS8", 115.609504, 28.749030)

VILLAGE = {
    "name": "罗田村",
    "province": "江西省",
    "city": "南昌市",
    "district": "安义县",
    "town": "石鼻镇",
    "description": (
        "罗田村位于江西省南昌市安义县石鼻镇，是安义古村群的核心村落之一。据《黄氏宗谱》记载，"
        "唐僖宗广明元年（880），湖北蕲州罗田县人黄克昌为避战乱迁居于此，成为罗田黄氏开基祖，"
        "村名沿用祖籍地名，至今已有1100余年历史。村内现有明末清初古民居44幢，其中明代建筑3幢、"
        "清代建筑41幢，建筑面积17630平方米；前街、横街、后街三条古街总长约615米。"
        "罗田村为第一批中国传统村落，世大夫第为江西省重点文物保护单位。"
    ),
    "center_lng": AMAP_LUOTIAN_VILLAGE_COMMITTEE[1],
    "center_lat": AMAP_LUOTIAN_VILLAGE_COMMITTEE[2],
    "amap_poi_id": AMAP_LUOTIAN_VILLAGE_COMMITTEE[0],
    "cover_image_url": "/images/luotian-cover-concept.svg",
    "images": [],
    "village_type": "village",
    "sort_order": 12,
    "development_stage": "vr_pilot",
    "verification_level": "source_confirmed",
    "source_url": SOURCE_FANGZHI,
}

VR_CONFIG = {
    "vr_enabled": True,
    "longitude": AMAP_LUOTIAN_VILLAGE_COMMITTEE[1],
    "latitude": AMAP_LUOTIAN_VILLAGE_COMMITTEE[2],
    "coordinate_system": "GCJ-02",
    "coordinate_accuracy": "poi_village_committee",
    "coordinate_note": (
        "村落参考点采用高德地图 POI「罗田村委会」(B031704ZVD) 115.604214,28.748004；"
        "安义古村群景区参考点 B031700138 位于 115.602528,28.746630，仅用于景区范围参考，"
        "不代表村域几何中心或村内建筑精确位置。"
    ),
    "description": (
        "以 Three.js 程序化三维场景呈现罗田村的空间格局与重要建筑方位。"
        "当前为概念演示，不是实景航拍、实景三维或测绘复原；后续可替换为真实 360° 全景素材。"
    ),
    "cover_image": "/images/luotian-cover-concept.svg",
    "data_source_url": SOURCE_GOV_SHIDAFUDI,
}

SPOTS: List[Dict[str, Any]] = [
    {
        "name": "罗田前街",
        "category": "street",
        "sort_order": 10,
        "description": (
            "罗田村三条古街之一，长约220米。前街与横街、后街呈“匚”字形布局，"
            "是旧时安义至南昌商道所经之处，沿街留下豆干店、金银店、中药店、小吃店、"
            "饭庄、茶食铺等老字号记忆，现仍保存传统街巷尺度与麻石路面。"
        ),
        "longitude": None,
        "latitude": None,
        "accuracy_level": "unverified",
        "amap_poi_id": "",
        "heritage_level": "",
        "source_url": SOURCE_BAIKE_LUOTIAN,
        "verification_status": "pending",
    },
    {
        "name": "罗田横街",
        "category": "street",
        "sort_order": 20,
        "description": (
            "罗田村三条古街之一，长约105米，连接前街与后街。前街与横街接壤处有一座更楼，"
            "是村落防御与报时的历史设施；横街也是罗田古村“匚”字形街巷格局的重要转折段。"
        ),
        "longitude": None,
        "latitude": None,
        "accuracy_level": "unverified",
        "amap_poi_id": "",
        "heritage_level": "",
        "source_url": SOURCE_BAIKE_LUOTIAN,
        "verification_status": "pending",
    },
    {
        "name": "罗田后街",
        "category": "street",
        "sort_order": 30,
        "description": (
            "罗田村三条古街之一，长约290米。后街一带集中展示织造坊、染坊、绣庄、豆腐坊、"
            "灯笼坊、酒坊、竹编坊、米粉作坊等民间技艺，是罗田村传统手工业记忆的集中地段。"
        ),
        "longitude": None,
        "latitude": None,
        "accuracy_level": "unverified",
        "amap_poi_id": "",
        "heritage_level": "",
        "source_url": SOURCE_BAIKE_LUOTIAN,
        "verification_status": "pending",
    },
    {
        "name": "罗田世大夫第",
        "category": "architecture",
        "sort_order": 40,
        "description": (
            "坐落于石鼻镇罗田村，始建于清乾隆辛巳年（1762），占地面积4400余平方米，"
            "由11幢房屋组合而成。主体建筑由三幢房屋在同一轴线上纵向排列、相互连接，"
            "面阔15.3米，进深51.8米，四重进。主屋正厅大木构架采用穿斗式与抬梁式相结合的营造方式，"
            "室内装饰讲究、雕刻精美，为清代赣派建筑中少有的精品，现为江西省重点文物保护单位。"
            "村内旧有“四十八个天井”之说。"
        ),
        "longitude": AMAP_SHIDAFUDI[1],
        "latitude": AMAP_SHIDAFUDI[2],
        "accuracy_level": "amap_poi",
        "amap_poi_id": AMAP_SHIDAFUDI[0],
        "heritage_level": "江西省重点文物保护单位",
        "source_url": SOURCE_GOV_SHIDAFUDI,
        "verification_status": "verified",
    },
    {
        "name": "绣花楼",
        "category": "architecture",
        "sort_order": 50,
        "description": (
            "位于罗田古村内，为二层砖木结构小楼，原为罗田村地主黄本谦于清宣统元年（1909）所建，"
            "专供女儿绣花读书。现为安义县文物保护单位。"
        ),
        "longitude": None,
        "latitude": None,
        "accuracy_level": "unverified",
        "amap_poi_id": "",
        "heritage_level": "安义县文物保护单位",
        "source_url": SOURCE_BAIKE_XIUHUALOU,
        "verification_status": "pending",
    },
    {
        "name": "更楼",
        "category": "architecture",
        "sort_order": 60,
        "description": (
            "位于罗田村前街与横街接壤处，是古代村落用于防御与报时的设施。"
            "更楼所在位置是前街、横街交会处，也是罗田古村历史环境要素之一。"
            "现有公开资料未给出其建造年代与精确地图点位。"
        ),
        "longitude": None,
        "latitude": None,
        "accuracy_level": "unverified",
        "amap_poi_id": "",
        "heritage_level": "",
        "source_url": SOURCE_BAIKE_LUOTIAN,
        "verification_status": "pending",
    },
    {
        "name": "千年古樟",
        "category": "environment",
        "sort_order": 70,
        "description": (
            "罗田村内的千年古樟，是村落重要历史环境要素和游线节点（千年古樟园）。"
            "古樟位于安义古村群景区东侧，具体树龄、树高、树围等数据未见权威公开资料，"
            "现场以保护标识为准。"
        ),
        "longitude": AMAP_ANCIENT_CAMPHOR[1],
        "latitude": AMAP_ANCIENT_CAMPHOR[2],
        "accuracy_level": "amap_poi",
        "amap_poi_id": AMAP_ANCIENT_CAMPHOR[0],
        "heritage_level": "",
        "source_url": SOURCE_BAIKE_LUOTIAN,
        "verification_status": "verified",
    },
]

SCENES: List[Dict[str, Any]] = [
    {
        "scene_key": "luotian-aerial",
        "title": "罗田村空中总览",
        "scene_type": "aerial",
        "render_mode": "procedural_3d",
        "category": "aerial",
        "sort_order": 10,
        "initial_yaw": 32,
        "initial_pitch": 34,
        "description": (
            "从空中俯瞰罗田村的概念示意：前街、横街、后街构成“匚”字形街巷骨架，"
            "世大夫第位于村落中部偏东，更楼在前街与横街交会处，千年古樟在村落东南侧。"
            "地形、建筑体量与街巷比例均为演示模型，不代表实测数据。"
        ),
        "longitude": None,
        "latitude": None,
        "is_demo": True,
        "hotspots": [
            {
                "label": "进入前街",
                "hotspot_type": "scene_nav",
                "position": (-2, 7, 18),
                "target_scene": "luotian-front-street",
                "spot": "罗田前街",
                "description": "沿前街进入罗田古商道，观察赣派民居与老街尺度。",
            },
            {
                "label": "世大夫第",
                "hotspot_type": "scene_nav",
                "position": (8, 13, -2),
                "target_scene": "luotian-shi-dafu-di",
                "spot": "罗田世大夫第",
                "description": "进入世大夫第外观场景，了解这座清代赣派大宅。",
            },
            {
                "label": "更楼",
                "hotspot_type": "scene_nav",
                "position": (-30, 15, 18),
                "target_scene": "luotian-watchtower",
                "spot": "更楼",
                "description": "前往前街与横街交会处的更楼。",
            },
            {
                "label": "千年古樟",
                "hotspot_type": "spot_info",
                "position": (26, 19, 24),
                "target_scene": None,
                "spot": "千年古樟",
                "description": "查看千年古樟的资料与坐标核验状态。",
            },
            {
                "label": "横街",
                "hotspot_type": "spot_info",
                "position": (-30, 8, 0),
                "target_scene": None,
                "spot": "罗田横街",
                "description": "查看横街资料。",
            },
            {
                "label": "后街",
                "hotspot_type": "spot_info",
                "position": (0, 7, -18),
                "target_scene": None,
                "spot": "罗田后街",
                "description": "查看后街传统手工业资料。",
            },
        ],
    },
    {
        "scene_key": "luotian-front-street",
        "title": "罗田前街",
        "scene_type": "ground",
        "render_mode": "procedural_3d",
        "category": "environment",
        "sort_order": 20,
        "initial_yaw": 0,
        "initial_pitch": -2,
        "description": (
            "罗田前街第一人称概念漫游。前街长约220米，旧时为安义至南昌商道所经，"
            "沿街有老字号店铺记忆。场景中的街道宽度、建筑高度与店面细节均为示意。"
        ),
        "longitude": None,
        "latitude": None,
        "is_demo": True,
        "hotspots": [
            {
                "label": "前往世大夫第",
                "hotspot_type": "scene_nav",
                "position": (7.5, 4.6, -8),
                "target_scene": "luotian-shi-dafu-di",
                "spot": "罗田世大夫第",
                "description": "沿前街前行，转入世大夫第外观场景。",
            },
            {
                "label": "前往更楼",
                "hotspot_type": "scene_nav",
                "position": (-7, 5, -18),
                "target_scene": "luotian-watchtower",
                "spot": "更楼",
                "description": "前往前街与横街交会处的更楼。",
            },
            {
                "label": "千年古樟",
                "hotspot_type": "spot_info",
                "position": (9, 4.5, 6),
                "target_scene": None,
                "spot": "千年古樟",
                "description": "查看千年古樟资料。",
            },
            {
                "label": "罗田前街",
                "hotspot_type": "spot_info",
                "position": (0, 3.2, 2),
                "target_scene": None,
                "spot": "罗田前街",
                "description": "查看前街历史与街巷格局。",
            },
            {
                "label": "升空俯瞰",
                "hotspot_type": "scene_nav",
                "position": (-11, 4.5, 4),
                "target_scene": "luotian-aerial",
                "spot": None,
                "description": "返回罗田村空中总览。",
            },
        ],
    },
    {
        "scene_key": "luotian-shi-dafu-di",
        "title": "世大夫第",
        "scene_type": "ground",
        "render_mode": "procedural_3d",
        "category": "architecture",
        "sort_order": 30,
        "initial_yaw": 0,
        "initial_pitch": 2,
        "description": (
            "世大夫第外观概念展示。建筑始建于清乾隆辛巳年（1762），由罗田富商黄秀文创建，"
            "为江西省重点文物保护单位。模型只示意门楼、天井式院落与赣派马头墙特征，"
            "不还原真实测绘尺寸。"
        ),
        "longitude": AMAP_SHIDAFUDI[1],
        "latitude": AMAP_SHIDAFUDI[2],
        "is_demo": True,
        "hotspots": [
            {
                "label": "世大夫第",
                "hotspot_type": "spot_info",
                "position": (4.4, 6.2, -3.6),
                "target_scene": None,
                "spot": "罗田世大夫第",
                "description": "查看世大夫第历史、建筑形制与保护级别。",
            },
            {
                "label": "返回前街",
                "hotspot_type": "scene_nav",
                "position": (-7, 2.6, 7),
                "target_scene": "luotian-front-street",
                "spot": "罗田前街",
                "description": "返回前街继续漫游。",
            },
            {
                "label": "前往更楼",
                "hotspot_type": "scene_nav",
                "position": (3.2, 2.8, 5.5),
                "target_scene": "luotian-watchtower",
                "spot": "更楼",
                "description": "前往更楼附近场景。",
            },
            {
                "label": "空中总览",
                "hotspot_type": "scene_nav",
                "position": (-11, 4.2, 3),
                "target_scene": "luotian-aerial",
                "spot": None,
                "description": "返回罗田村空中总览。",
            },
        ],
    },
    {
        "scene_key": "luotian-watchtower",
        "title": "更楼附近",
        "scene_type": "ground",
        "render_mode": "procedural_3d",
        "category": "architecture",
        "sort_order": 40,
        "initial_yaw": 0,
        "initial_pitch": 3,
        "description": (
            "更楼附近概念环境。更楼位于前街与横街接壤处，是古代村落防御与报时的设施。"
            "现有公开资料未给出其建造年代与精确地图点位，场景为示意性复原。"
        ),
        "longitude": None,
        "latitude": None,
        "is_demo": True,
        "hotspots": [
            {
                "label": "更楼",
                "hotspot_type": "spot_info",
                "position": (4.6, 6.4, -9.4),
                "target_scene": None,
                "spot": "更楼",
                "description": "查看更楼历史资料。",
            },
            {
                "label": "返回前街",
                "hotspot_type": "scene_nav",
                "position": (3.4, 2.6, -1.5),
                "target_scene": "luotian-front-street",
                "spot": "罗田前街",
                "description": "返回前街。",
            },
            {
                "label": "前往世大夫第",
                "hotspot_type": "scene_nav",
                "position": (-4.8, 2.8, -1.5),
                "target_scene": "luotian-shi-dafu-di",
                "spot": "罗田世大夫第",
                "description": "前往世大夫第外观场景。",
            },
            {
                "label": "空中总览",
                "hotspot_type": "scene_nav",
                "position": (-6.2, 5.8, 0),
                "target_scene": "luotian-aerial",
                "spot": None,
                "description": "返回罗田村空中总览。",
            },
        ],
    },
]

CULTURE_DOCS: List[Dict[str, str]] = [
    {
        "title": "村落介绍",
        "source_url": SOURCE_FANGZHI,
        "content": """江西省南昌市安义县石鼻镇
罗田村
千年古村，赣商故里

罗田村位于江西省南昌市安义县石鼻镇，是安义古村群的核心村落之一。据安义县《黄氏宗谱》记载，唐僖宗广明元年（880），湖北蕲州罗田县人黄克昌为避战乱迁居于此，成为罗田黄氏开基祖；为让子孙不忘祖籍，他将村落定名为“罗田”，至今已有1100余年历史。

罗田古村是早年安义至南昌的必经之地，商贾云集，曾有店铺近两百家，是赣商文化的发源地之一。“小小安义县、大大罗田村”的民谣流传至今。村内现有明末清初古民居44幢，其中明代建筑3幢、清代建筑41幢，建筑面积17630平方米，古建民居85%以上保存完好；古街3条，分别为罗田前街、横街、后街，总长615米，另有古商铺32个和千年古樟。

村落以宗祠为核心，各房系以里甲为单元平行发展，形成完整的宗族里甲聚落格局。罗田村先后被评为第一批中国传统村落、全国美丽宜居示范村庄、2018年中国美丽休闲乡村、国家森林乡村、第二批全国乡村旅游重点村等。

村落属性：行政村
所属地区：江西省南昌市安义县石鼻镇
村落形成年代：唐代末年（880年）
主要民族：汉族
传统建筑：明末清初古民居44幢
古街：前街、横街、后街，总长615米
文物保护：世大夫第（江西省重点文物保护单位）""",
    },
    {
        "title": "历史文化",
        "source_url": SOURCE_FANGZHI,
        "content": """建村历史
唐僖宗广明元年（880），黄克昌自湖北蕲州罗田县迁至安义石鼻，被当地何员外收留，后成为罗田村黄氏开基祖。为不忘祖籍，他将村落定名为“罗田”。

村落发展
罗田古村是早年安义至南昌的必经之地，商家云集，曾有店铺近两百家，是赣商文化的发源地之一。村内现有明末清初古民居44幢，建筑面积17630平方米，古建民居85%以上保存完好。

宗族与里甲
罗田村是江夏黄姓一支的血缘村落，以宗祠为核心，各房系以里甲为单元平行发展。每一甲都有本甲的门头、香火堂、水塘、碾槽、坪场、水井等公共设施，各甲之间给排水系统融会贯通、小巷蜿蜒相连。

历史人物与建筑
清代赣商黄秀文于乾隆年间创建世大夫第，旧有“四十八个天井”之称，是罗田村规模最大的古宅。黄秀文因捐纳取得监生名分，六个儿子分别获得举人、贡生、明经、监生等名号，故大门立“世大夫第”匾额，意为世代做官的人家。

民俗文化
罗田村保留有吹唢呐、踩火龙、舞板凳龙、耍采莲船等文艺表演。电影《睡城》和电视剧《古村故事》《十五贯》《可爱的中国》《古村女人》曾在此拍摄。""",
    },
    {
        "title": "环境格局",
        "source_url": SOURCE_BAIKE_LUOTIAN,
        "content": """村落选址
罗田村位于西山梅岭脚下，与京台、水南两个古村落簇团相伴，村间田园阡陌、四野湖光山色。村落选址布局体现“天人合一”的自然生态观，背靠西山、面临潦河，形成“负阴抱阳、背山面水”的格局。

街巷格局
村内以前街、横街、后街为轴线，三条古街呈“匚”字形布局，总长615米。前街长约220米，横街长约105米，后街长约290米。前街与横街接壤处有一座更楼。主要民居包括世大夫第、“辰晖遥暎”古屋、“星绕瑶枢”古屋、必友家屋、“西岭来青”古屋、“瑞绕南极”古屋、绣花楼等。

排水系统
罗田村有一套完整的排水系统，从东到西引村东湖之水贯穿全村，蓄于水塘，排于水道，泄于稻田，集洗涤、消防、养殖、排污、灌溉等作用于一体。主管道分布在后街、横街、前街的麻石板下，支管道分布在二十多条巷道之下，各家天井的细管道再汇入支管道，呈叶脉状布局。

历史环境要素
村内有千年古樟、古井、水塘、门头、香火堂等历史环境要素，村西有夏莲院。主要游线包括黄氏宗祠、太婆樟、西门头、五甲塘、后街民间技艺传承区、世大夫第、千年古樟园、长春井、横街更楼、必友家屋、六甲香火堂、前街古商道、十甲香火堂、荷花塘、古村南门头等。""",
    },
]


def _fill_missing(instance: Any, payload: Dict[str, Any], fields: List[str]) -> None:
    """只补空字段，不覆盖运营人员已维护的内容。"""
    for field in fields:
        current = getattr(instance, field, None)
        value = payload.get(field)
        if current in (None, "", 0, False) and value not in (None, ""):
            setattr(instance, field, value)


def _ensure_village(db: Session) -> Village:
    village = (
        db.query(Village)
        .filter(Village.name == VILLAGE["name"], Village.district == VILLAGE["district"])
        .first()
    )
    if village is None:
        village = Village(**VILLAGE)
        db.add(village)
        db.flush()
        return village
    _fill_missing(
        village,
        VILLAGE,
        [
            "province",
            "city",
            "town",
            "description",
            "center_lng",
            "center_lat",
            "cover_image_url",
            "amap_poi_id",
            "village_type",
            "development_stage",
            "verification_level",
            "source_url",
            "sort_order",
        ],
    )
    if village.center_lng in (None, 0):
        village.center_lng = VILLAGE["center_lng"]
    if village.center_lat in (None, 0):
        village.center_lat = VILLAGE["center_lat"]
    db.flush()
    return village


def _ensure_culture_docs(db: Session, village_id: int) -> int:
    count = 0
    for doc in CULTURE_DOCS:
        existing = (
            db.query(CultureDocument)
            .filter(CultureDocument.village_id == village_id, CultureDocument.title == doc["title"])
            .first()
        )
        if existing is None:
            db.add(
                CultureDocument(
                    village_id=village_id,
                    title=doc["title"],
                    content=doc["content"],
                    images=[],
                    source_url=doc["source_url"],
                    review_status="source_confirmed",
                    tags=["罗田村", doc["title"]],
                )
            )
            count += 1
        else:
            existing.content = doc["content"]
            existing.source_url = doc["source_url"]
            existing.review_status = "source_confirmed"
    return count


def _ensure_spots(db: Session, village_id: int) -> Dict[str, ScenicSpot]:
    result: Dict[str, ScenicSpot] = {}
    for payload in SPOTS:
        spot = (
            db.query(ScenicSpot)
            .filter(ScenicSpot.village_id == village_id, ScenicSpot.name == payload["name"])
            .first()
        )
        if spot is None:
            spot = ScenicSpot(village_id=village_id, **payload)
            db.add(spot)
            db.flush()
        else:
            spot.category = payload["category"]
            spot.description = payload["description"]
            spot.sort_order = payload["sort_order"]
            spot.source_url = payload["source_url"]
            spot.heritage_level = payload["heritage_level"]
            if payload.get("longitude") is not None and spot.longitude is None:
                spot.longitude = payload["longitude"]
                spot.latitude = payload["latitude"]
                spot.accuracy_level = payload["accuracy_level"]
                spot.amap_poi_id = payload["amap_poi_id"]
                spot.verification_status = payload["verification_status"]
            elif spot.longitude is not None:
                # 已核实坐标保持不变，避免种子覆盖人工修正。
                spot.verification_status = "verified"
            else:
                spot.verification_status = payload["verification_status"]
        result[spot.name] = spot
    return result


def _ensure_scenes(db: Session, village_id: int) -> Dict[str, VrScene]:
    result: Dict[str, VrScene] = {}
    for payload in SCENES:
        scene = (
            db.query(VrScene)
            .filter(VrScene.village_id == village_id, VrScene.scene_key == payload["scene_key"])
            .first()
        )
        if scene is None:
            scene = VrScene(
                village_id=village_id,
                scene_key=payload["scene_key"],
                title=payload["title"],
                scene_type=payload["scene_type"],
                render_mode=payload["render_mode"],
                category=payload["category"],
                description=payload["description"],
                panorama_url="",
                thumbnail_url="",
                longitude=payload["longitude"],
                latitude=payload["latitude"],
                coordinate_system="GCJ-02",
                initial_yaw=payload["initial_yaw"],
                initial_pitch=payload["initial_pitch"],
                sort_order=payload["sort_order"],
                is_demo=payload["is_demo"],
                status="active",
            )
            db.add(scene)
            db.flush()
        else:
            scene.scene_type = payload["scene_type"]
            scene.category = payload["category"]
            scene.sort_order = payload["sort_order"]
            # 真实全景素材一旦导入，启动种子不得把它改回演示模式，
            # 也不覆盖运营人员为全景图校准的标题、说明与初始朝向。
            if not scene.panorama_url:
                scene.title = payload["title"]
                scene.description = payload["description"]
                scene.is_demo = payload["is_demo"]
                scene.render_mode = payload["render_mode"]
                scene.initial_yaw = payload["initial_yaw"]
                scene.initial_pitch = payload["initial_pitch"]
            if scene.longitude is None and payload["longitude"] is not None:
                scene.longitude = payload["longitude"]
                scene.latitude = payload["latitude"]
        result[scene.scene_key] = scene
    return result


def _ensure_hotspots(
    db: Session,
    scene_map: Dict[str, VrScene],
    spot_map: Dict[str, ScenicSpot],
) -> int:
    count = 0
    for scene_payload in SCENES:
        scene = scene_map[scene_payload["scene_key"]]
        for index, hotspot_payload in enumerate(scene_payload["hotspots"]):
            hotspot = (
                db.query(VrSceneHotspot)
                .filter(
                    VrSceneHotspot.scene_id == scene.id,
                    VrSceneHotspot.label == hotspot_payload["label"],
                    VrSceneHotspot.hotspot_type == hotspot_payload["hotspot_type"],
                )
                .first()
            )
            x, y, z = hotspot_payload["position"]
            target_key = hotspot_payload.get("target_scene")
            spot_name = hotspot_payload.get("spot")
            values = {
                "target_scene_id": scene_map[target_key].id if target_key else None,
                "scenic_spot_id": spot_map[spot_name].id if spot_name else None,
                "description": hotspot_payload["description"],
                "sort_order": (index + 1) * 10,
            }
            # 已导入真实全景图的场景，热点 yaw/pitch 由运营人员在编辑器中校准，
            # 启动种子不得用演示坐标覆盖。
            if not (scene.panorama_url and scene.render_mode == "panorama_360"):
                values.update(
                    {
                        "position_x": x,
                        "position_y": y,
                        "position_z": z,
                        "yaw": None,
                        "pitch": None,
                    }
                )
            if hotspot is None:
                db.add(
                    VrSceneHotspot(
                        scene_id=scene.id,
                        hotspot_type=hotspot_payload["hotspot_type"],
                        label=hotspot_payload["label"],
                        **values,
                    )
                )
                count += 1
            else:
                for field, value in values.items():
                    setattr(hotspot, field, value)
    return count


def _ensure_config(db: Session, village_id: int, scene_map: Dict[str, VrScene]) -> None:
    config = db.query(VillageVrConfig).filter(VillageVrConfig.village_id == village_id).first()
    default_scene_id = scene_map["luotian-aerial"].id
    if config is None:
        config = VillageVrConfig(
            village_id=village_id,
            default_scene_id=default_scene_id,
            **VR_CONFIG,
        )
        db.add(config)
        db.flush()
        return
    # 运营人员若主动关闭 VR，种子不重新打开。
    if config.default_scene_id is None:
        config.default_scene_id = default_scene_id
    _fill_missing(
        config,
        VR_CONFIG,
        [
            "longitude",
            "latitude",
            "coordinate_system",
            "coordinate_accuracy",
            "coordinate_note",
            "description",
            "cover_image",
            "data_source_url",
        ],
    )


def ensure_luotian_vr_seed(db: Session) -> Dict[str, Any]:
    """幂等写入罗田村 VR 数据；返回本次新建数量，便于 CLI 与测试核对。"""
    village = _ensure_village(db)
    new_docs = _ensure_culture_docs(db, village.id)
    spot_map = _ensure_spots(db, village.id)
    scene_map = _ensure_scenes(db, village.id)
    new_hotspots = _ensure_hotspots(db, scene_map, spot_map)
    _ensure_config(db, village.id, scene_map)
    db.flush()
    return {
        "village_id": village.id,
        "village_name": village.name,
        "new_culture_documents": new_docs,
        "spots": len(spot_map),
        "scenes": len(scene_map),
        "new_hotspots": new_hotspots,
        "amap_scenic_reference": AMAP_SCENIC_AREA_REFERENCE,
    }
