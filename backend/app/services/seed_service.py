from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.models import (
    ActivityAvailability,
    ActivitySlot,
    CultureDocument,
    Inquiry,
    Menu,
    Merchant,
    MerchantMember,
    Permission,
    Resource,
    ResourceMerchant,
    Role,
    RoleMenu,
    RolePermission,
    SystemSetting,
    UserAccount,
    UserRole,
    Village,
)
from app.services.shuma_culture_content import SHUMA_CULTURE_CONTENT, SHUMA_SOURCE_FILES
from app.services.vr_seed_service import ensure_luotian_vr_seed


CORE_ROLES = {
    "user": ("普通用户", "游客端访问、个人行程与社区互动"),
    "merchant": ("经营者", "商户经营工作台与本商户资源管理"),
    "admin": ("系统管理员", "系统管理后台完整管理权限"),
}

ROLE_PERMISSIONS = {
    "user": [
        "tourism:view",
        "itinerary:manage:self",
        "favorite:manage:self",
        "profile:manage:self",
        "merchant:apply",
    ],
    "merchant": [
        "merchant:workspace:view",
        "merchant:resource:manage",
        "merchant:inquiry:manage",
        "merchant:availability:manage",
    ],
    "admin": [
        "admin:workspace:view",
        "system:user:manage",
        "system:role:manage",
        "system:permission:manage",
        "system:audit:view",
        "merchant:manage",
        "merchant:application:review",
        "village:manage",
        "resource:manage",
        "community:moderate",
        "ai:config:manage",
        "algorithm:experiment:manage",
    ],
}

PERMISSION_NAMES = {
    "tourism:view": ("游客端浏览", "tourism"),
    "itinerary:manage:self": ("管理个人行程", "itinerary"),
    "favorite:manage:self": ("管理个人收藏", "favorite"),
    "profile:manage:self": ("管理个人资料", "profile"),
    "merchant:apply": ("提交经营者入驻申请", "merchant"),
    "merchant:workspace:view": ("访问经营工作台", "merchant"),
    "merchant:resource:manage": ("管理本商户资源", "merchant"),
    "merchant:inquiry:manage": ("管理本商户咨询", "merchant"),
    "merchant:availability:manage": ("维护本商户开放状态", "merchant"),
    "admin:workspace:view": ("访问系统后台", "admin"),
    "system:user:manage": ("用户管理", "system"),
    "system:role:manage": ("角色管理", "system"),
    "system:permission:manage": ("权限管理", "system"),
    "system:audit:view": ("查看审计日志", "system"),
    "merchant:manage": ("商户管理", "merchant"),
    "merchant:application:review": ("经营者入驻审核", "merchant"),
    "village:manage": ("目的地与村落管理", "village"),
    "resource:manage": ("文旅资源管理", "resource"),
    "community:moderate": ("社区内容审核", "community"),
    "ai:config:manage": ("AI 服务配置管理", "ai"),
    "algorithm:experiment:manage": ("算法实验台管理", "algorithm"),
}


def ensure_seed_data(db: Session) -> None:
    _ensure_runtime_columns(db)
    _ensure_chinese_table_comments(db)
    _ensure_rbac(db)
    _ensure_menus(db)
    _ensure_settings(db)
    _ensure_activity_slot_table(db)
    _ensure_resource_merchant_links(db)
    village = db.query(Village).filter(Village.name == "东勤村").first()
    if not village:
        village = Village(
            name="东勤村",
            province="上海市",
            city="上海市",
            district="松江区",
            town="叶榭镇",
            description="东勤村位于叶榭镇东部，首版作为乡见·共生 2.0 的深度试点村落，用于验证滨江游览、手作体验、乡村消费与资源管护闭环。",
            center_lng=121.312,
            center_lat=30.958,
            cover_image_url="",
            development_stage="deep_pilot",
            verification_level="seed_public",
        )
        db.add(village)
        db.flush()

    if db.query(Resource).filter(Resource.village_id == village.id).count() > 0:
        _ensure_merchants(db, village.id)
        db.flush()
        _ensure_merchant_bindings(db, village.id)
        _ensure_user_accounts(db)
        _ensure_availability(db, village.id)
        db.commit()
        _ensure_panorama_pilot_village(db)
        ensure_luotian_vr_seed(db)
        db.commit()
        return

    resources = [
        Resource(
            village_id=village.id,
            name="泊舟里·造物集",
            resource_type="workshop",
            address="上海市松江区叶榭镇东勤村",
            description="东勤村手作与文创体验空间，适合作为非遗研学、陶艺、银艺、微景观等体验咨询入口。首版标记为需运营确认。",
            duration_minutes=90,
            estimated_cost=80,
            culture_score=0.92,
            local_benefit_score=0.88,
            tags=["手作体验", "研学", "文创", "非遗"],
            verification_status="source_confirmed",
            source_url="https://www.shobserver.com/",
        ),
        Resource(
            village_id=village.id,
            name="东勤滨江开放林地",
            resource_type="nature",
            address="黄浦江沿岸东勤村段",
            description="滨江生态休闲与慢行空间，适合自然风光、亲子散步、生态导览和管护规则展示。",
            duration_minutes=60,
            estimated_cost=0,
            culture_score=0.65,
            local_benefit_score=0.45,
            tags=["滨江", "自然风光", "慢行", "生态"],
            verification_status="source_confirmed",
            source_url="https://nyncw.sh.gov.cn/",
        ),
        Resource(
            village_id=village.id,
            name="夜榭听舟村咖",
            resource_type="cafe",
            address="东勤村 312 号（公开资料线索，需复核）",
            description="由乡村老宅改造的村咖，可承接乡村消费、本地农产品故事和休闲停留场景。",
            duration_minutes=45,
            estimated_cost=45,
            culture_score=0.55,
            local_benefit_score=0.82,
            tags=["村咖", "乡村消费", "本地食材"],
            verification_status="pending_operation",
            source_url="https://www.shobserver.com/",
        ),
        Resource(
            village_id=village.id,
            name="茂盛山房",
            resource_type="homestay",
            address="东勤村 58 号（公开资料线索，需复核）",
            description="江南园林风格精品民宿线索，可关联盆景、茶艺、乡居体验。",
            duration_minutes=45,
            estimated_cost=0,
            culture_score=0.7,
            local_benefit_score=0.78,
            tags=["民宿", "园林", "茶艺"],
            verification_status="pending_operation",
            source_url="https://hotels.ctrip.com/",
        ),
        Resource(
            village_id=village.id,
            name="东勤村村史与古建筑线索",
            resource_type="culture",
            address="东勤村",
            description="用于承载落戗屋、四岔桥、南瑞桥等地方历史文化讲解的聚合资源，具体点位需实地补全。",
            duration_minutes=40,
            estimated_cost=0,
            culture_score=0.86,
            local_benefit_score=0.35,
            tags=["村史", "古建筑", "文化讲解"],
            verification_status="source_confirmed",
            source_url="https://nyncw.sh.gov.cn/",
        ),
    ]
    db.add_all(resources)

    docs = [
        CultureDocument(
            village_id=village.id,
            title="东勤村试点定位",
            content="东勤村首版用于验证乡见·共生 2.0 的深度运营能力：以滨江游览、手作体验、乡村消费和资源管护构成游览、体验、产销、管护闭环。",
            source_url="project://planning-chat",
            tags=["项目定位", "东勤村"],
        ),
        CultureDocument(
            village_id=village.id,
            title="叶榭镇乡土文化讲解原则",
            content="文化讲解应优先引用已审核资料；如果资料不足，Agent 需要说明不确定性，不能把区域文化直接描述成东勤村固定活动。",
            source_url="project://planning-chat",
            tags=["知识库", "可信讲解"],
        ),
        CultureDocument(
            village_id=village.id,
            title="行程规划硬约束",
            content="行程必须校验预算、开放状态、体验容量、步行强度和生态管护规则。未经运营确认的体验项目只能作为咨询或候选，不应承诺可立即预约。",
            source_url="project://planning-chat",
            tags=["行程规划", "约束"],
        ),
    ]
    db.add_all(docs)
    _ensure_merchants(db, village.id)
    db.flush()
    _ensure_merchant_bindings(db, village.id)
    _ensure_user_accounts(db)
    _ensure_availability(db, village.id)
    db.commit()

    # 外部试点村落（蜀马村）数据量大（10 景点 + 57 图），放在基础种子之后执行：
    # 既保证空库仍有东勤村可演示（village_id=1 的稳定约定），也避免基础测试环境被外部数据淹没。
    _ensure_panorama_pilot_village(db)
    ensure_luotian_vr_seed(db)
    _ensure_featured_destinations(db)
    _ensure_default_cover_images(db)
    db.commit()


def _ensure_default_cover_images(db: Session) -> None:
    """Populate high-resolution Unsplash cover photos for destinations missing a cover image."""
    defaults = {
        "北京": "https://images.unsplash.com/photo-1508804185872-d7badad00f7d?auto=format&fit=crop&w=1200&q=80",
        "宏村": "https://images.unsplash.com/photo-1547981609-4b6bfe67ca0b?auto=format&fit=crop&w=1200&q=80",
        "蜀马村": "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1200&q=80",
        "东勤村": "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1200&q=80",
        "罗田村": "https://images.unsplash.com/photo-1518548419970-58e3b4079ab2?auto=format&fit=crop&w=1200&q=80",
    }
    for name, url in defaults.items():
        v = db.query(Village).filter(Village.name == name).first()
        if v and (not (v.cover_image_url or "").strip() or v.cover_image_url.startswith("/images/luotian-cover")):
            v.cover_image_url = url


def _ensure_featured_destinations(db: Session) -> None:
    """Seed open-source featured destinations: Hongcun (with 3D VR) & Beijing (with 3D VR)."""
    from app.models.vr import ScenicSpot, VillageVrConfig, VrScene, VrSceneHotspot

    # 1. 宏村（安徽黄山黟县）+ 3D VR 云游
    hongcun = db.query(Village).filter(Village.name == "宏村").first()
    if not hongcun:
        hongcun = Village(
            name="宏村",
            province="安徽省",
            city="黄山市",
            district="黟县",
            town="宏村镇",
            description="世界文化遗产、徽派古村落典范，以南湖、月沼为核心构建独特的仿生水系，素有「中国画里的乡村」美誉。支持站内 3D VR 云游体验。",
            center_lng=117.9896,
            center_lat=30.0038,
            cover_image_url="",
        )
        db.add(hongcun)
        db.flush()
        db.add_all(
            [
                Resource(
                    village_id=hongcun.id,
                    name="南湖画桥",
                    resource_type="scenic",
                    address="安徽省黄山市黟县宏村南湖",
                    description="宏村最具代表性的徽派水景，湖面如镜，倒映白墙黛瓦与远山，是写生与摄影必打卡地。",
                    duration_minutes=45,
                    estimated_cost=0,
                    longitude=117.9892,
                    latitude=30.0018,
                    culture_score=0.95,
                    verification_status="verified",
                ),
                Resource(
                    village_id=hongcun.id,
                    name="月沼",
                    resource_type="scenic",
                    address="安徽省黄山市黟县宏村中心",
                    description="建于明永乐年间的半月形古水塘，四周徽派古宅环绕，晨雾与夜色极具诗意。",
                    duration_minutes=40,
                    estimated_cost=0,
                    longitude=117.9898,
                    latitude=30.0042,
                    culture_score=0.98,
                    verification_status="verified",
                ),
                Resource(
                    village_id=hongcun.id,
                    name="承志堂",
                    resource_type="culture",
                    address="安徽省黄山市黟县宏村",
                    description="清末大盐商汪定贵住宅，被誉为「民间故宫」，以精美绝伦的徽州木雕与三雕艺术闻名。",
                    duration_minutes=60,
                    estimated_cost=0,
                    longitude=117.9904,
                    latitude=30.0051,
                    culture_score=0.96,
                    verification_status="verified",
                ),
            ]
        )
        db.add(
            CultureDocument(
                village_id=hongcun.id,
                title="宏村徽派建筑与仿生水系",
                content="宏村始建于南宋绍兴年间，全村按牛形仿生学规划布局：雷岗山为牛头，参天古树为牛角，民居为牛身，月沼为牛胃，南湖为牛肚，水圳九曲十弯穿户而过，是中国古代村落规划的杰作。",
                source_url="project://tourforge-seed",
                tags=["宏村", "徽派建筑", "世界遗产", "indexed:local"],
            )
        )

    # Ensure Hongcun 3D VR Config & Scenes
    if not db.query(VillageVrConfig).filter(VillageVrConfig.village_id == hongcun.id).first():
        s_aerial = VrScene(
            village_id=hongcun.id,
            scene_key="hongcun-aerial",
            title="宏村 · 徽派水墨 3D 俯瞰",
            scene_type="aerial",
            render_mode="procedural_3d",
            category="aerial",
            description="拖拽旋转俯瞰南湖、月沼与徽派马头墙，点击地标进入沉浸式视角。",
            longitude=117.9896,
            latitude=30.0038,
            sort_order=1,
            is_demo=True,
            status="active",
        )
        s_nanhu = VrScene(
            village_id=hongcun.id,
            scene_key="hongcun-nanhu",
            title="南湖画桥",
            scene_type="ground",
            render_mode="procedural_3d",
            category="environment",
            description="立于南湖画桥之上，远眺雷岗山与白墙黛瓦倒影。",
            longitude=117.9892,
            latitude=30.0018,
            sort_order=2,
            is_demo=True,
            status="active",
        )
        s_yuezhao = VrScene(
            village_id=hongcun.id,
            scene_key="hongcun-yuezhao",
            title="月沼古塘",
            scene_type="ground",
            render_mode="procedural_3d",
            category="architecture",
            description="宏村核心半月形古水塘，四周祠堂与古民居环抱。",
            longitude=117.9898,
            latitude=30.0042,
            sort_order=3,
            is_demo=True,
            status="active",
        )
        db.add_all([s_aerial, s_nanhu, s_yuezhao])
        db.flush()
        db.add(
            VillageVrConfig(
                village_id=hongcun.id,
                vr_enabled=True,
                default_scene_id=s_aerial.id,
                longitude=117.9896,
                latitude=30.0038,
                coordinate_accuracy="scenic_reference",
                description="宏村 3D VR 云游：沉浸式漫游南湖画桥、月沼与徽派古建。",
            )
        )
        sp_nanhu = ScenicSpot(
            village_id=hongcun.id,
            name="南湖画桥",
            category="environment",
            description="宏村标志性水景与徽派写生胜地。",
            longitude=117.9892,
            latitude=30.0018,
            verification_status="verified",
            sort_order=1,
        )
        sp_yuezhao = ScenicSpot(
            village_id=hongcun.id,
            name="月沼",
            category="architecture",
            description="明代半月形古水塘，宏村仿生水系核心。",
            longitude=117.9898,
            latitude=30.0042,
            verification_status="verified",
            sort_order=2,
        )
        sp_czt = ScenicSpot(
            village_id=hongcun.id,
            name="承志堂",
            category="architecture",
            description="徽州木雕艺术巅峰，素有民间故宫之称。",
            longitude=117.9904,
            latitude=30.0051,
            verification_status="verified",
            sort_order=3,
        )
        db.add_all([sp_nanhu, sp_yuezhao, sp_czt])
        db.flush()
        db.add_all(
            [
                VrSceneHotspot(scene_id=s_aerial.id, hotspot_type="scene_nav", label="进入南湖画桥", position_x=-14.0, position_y=3.5, position_z=16.0, target_scene_id=s_nanhu.id, scenic_spot_id=sp_nanhu.id, description="点击漫游南湖画桥 3D 场景", sort_order=1),
                VrSceneHotspot(scene_id=s_aerial.id, hotspot_type="scene_nav", label="进入月沼古塘", position_x=6.0, position_y=3.5, position_z=-4.0, target_scene_id=s_yuezhao.id, scenic_spot_id=sp_yuezhao.id, description="点击漫游月沼古塘 3D 场景", sort_order=2),
                VrSceneHotspot(scene_id=s_aerial.id, hotspot_type="spot_info", label="承志堂 · 民间故宫", position_x=18.0, position_y=4.0, position_z=-14.0, scenic_spot_id=sp_czt.id, description="清末徽派木雕建筑巅峰之作", sort_order=3),
                VrSceneHotspot(scene_id=s_nanhu.id, hotspot_type="scene_nav", label="前往月沼古塘", position_x=12.0, position_y=2.5, position_z=-10.0, target_scene_id=s_yuezhao.id, description="沿水圳步行至月沼", sort_order=1),
                VrSceneHotspot(scene_id=s_yuezhao.id, hotspot_type="scene_nav", label="返回空中俯瞰", position_x=0.0, position_y=6.0, position_z=0.0, target_scene_id=s_aerial.id, description="回到宏村 3D 俯瞰全景", sort_order=1),
            ]
        )

    # 2. 北京（故宫博物院、天安门广场、天坛公园、八达岭长城）
    beijing = db.query(Village).filter(Village.name == "北京").first()
    if not beijing:
        beijing = Village(
            name="北京",
            province="北京市",
            city="北京市",
            district="东城区",
            town="中轴线核心区",
            description="三千年建城史、八百余年建都史的历史文化名城，汇聚故宫博物院、天安门广场、天坛公园、八达岭长城等世界级文化地标。",
            center_lng=116.397128,
            center_lat=39.916527,
            cover_image_url="",
        )
        db.add(beijing)
        db.flush()
        db.add_all(
            [
                Resource(
                    village_id=beijing.id,
                    name="故宫博物院",
                    resource_type="culture",
                    address="北京市东城区景山前街4号",
                    description="明清两代皇家宫殿（紫禁城），世界上现存规模最大、保存最为完整的木质结构古建筑群之一。",
                    duration_minutes=210,
                    estimated_cost=60,
                    longitude=116.397026,
                    latitude=39.918058,
                    culture_score=0.99,
                    verification_status="verified",
                ),
                Resource(
                    village_id=beijing.id,
                    name="天安门广场",
                    resource_type="scenic",
                    address="北京市东城区东长安街",
                    description="北京中轴线核心地标，毗邻人民英雄纪念碑、国家博物馆与故宫午门。",
                    duration_minutes=60,
                    estimated_cost=0,
                    longitude=116.397477,
                    latitude=39.908692,
                    culture_score=0.96,
                    verification_status="verified",
                ),
                Resource(
                    village_id=beijing.id,
                    name="天坛公园",
                    resource_type="culture",
                    address="北京市东城区天坛东里甲1号",
                    description="明清皇帝祭天祈谷之圣地，祈年殿三重檐攒尖顶建筑是中国古代建筑美学典范。",
                    duration_minutes=120,
                    estimated_cost=34,
                    longitude=116.410886,
                    latitude=39.881949,
                    culture_score=0.97,
                    verification_status="verified",
                ),
                Resource(
                    village_id=beijing.id,
                    name="八达岭长城",
                    resource_type="scenic",
                    address="北京市延庆区G6京藏高速58号出口",
                    description="明长城最具代表性的精华段，居庸关外重要关隘，登临好汉坡可俯瞰群山峻岭。",
                    duration_minutes=240,
                    estimated_cost=40,
                    longitude=116.0169,
                    latitude=40.3598,
                    culture_score=0.98,
                    verification_status="verified",
                ),
            ]
        )
        db.add(
            CultureDocument(
                village_id=beijing.id,
                title="北京中轴线与皇家建筑群",
                content="北京中轴线全长约 7.8 公里，南起永定门，经天坛、天安门广场、故宫博物院、景山至钟鼓楼，展现了中国传统都城规划「择中立国」的礼制秩序。",
                source_url="project://tourforge-seed",
                tags=["北京", "故宫", "天坛", "长城", "indexed:local"],
            )
        )

    # Ensure Beijing 3D VR Config, Scenes & Interactive Hotspots
    if not db.query(VillageVrConfig).filter(VillageVrConfig.village_id == beijing.id).first():
        bj_aerial = VrScene(
            village_id=beijing.id,
            scene_key="beijing-axis-aerial",
            title="北京中轴线 · 3D 云游俯瞰",
            scene_type="aerial",
            render_mode="procedural_3d",
            category="aerial",
            description="沉浸式 3D 俯瞰北京中轴线，一键漫游故宫博物院、天安门广场、天坛公园与八达岭长城。",
            longitude=116.397128,
            latitude=39.916527,
            sort_order=1,
            is_demo=True,
            status="active",
        )
        bj_palace = VrScene(
            village_id=beijing.id,
            scene_key="beijing-forbidden-city",
            title="故宫博物院 · 太和殿广场",
            scene_type="ground",
            render_mode="procedural_3d",
            category="architecture",
            description="红墙黄瓦、金水桥与太和殿中轴对称格局。",
            longitude=116.397026,
            latitude=39.918058,
            sort_order=2,
            is_demo=True,
            status="active",
        )
        bj_tiantan = VrScene(
            village_id=beijing.id,
            scene_key="beijing-temple-of-heaven",
            title="天坛公园 · 祈年殿",
            scene_type="ground",
            render_mode="procedural_3d",
            category="architecture",
            description="明清皇家祭天圣地，三重檐攒尖顶建筑美学典范。",
            longitude=116.410886,
            latitude=39.881949,
            sort_order=3,
            is_demo=True,
            status="active",
        )
        bj_wall = VrScene(
            village_id=beijing.id,
            scene_key="beijing-great-wall",
            title="八达岭长城 · 居庸外镇",
            scene_type="ground",
            render_mode="procedural_3d",
            category="environment",
            description="蜿蜒于崇山峻岭之巅的明长城精华段。",
            longitude=116.0169,
            latitude=40.3598,
            sort_order=4,
            is_demo=True,
            status="active",
        )
        db.add_all([bj_aerial, bj_palace, bj_tiantan, bj_wall])
        db.flush()
        db.add(
            VillageVrConfig(
                village_id=beijing.id,
                vr_enabled=True,
                default_scene_id=bj_aerial.id,
                longitude=116.397128,
                latitude=39.916527,
                coordinate_accuracy="scenic_reference",
                description="北京 3D VR 云游：故宫博物院、天安门广场、天坛公园与八达岭长城。",
            )
        )
        sp_bj1 = ScenicSpot(village_id=beijing.id, name="故宫博物院", category="architecture", description="明清皇家宫殿紫禁城。", longitude=116.397026, latitude=39.918058, verification_status="verified", sort_order=1)
        sp_bj2 = ScenicSpot(village_id=beijing.id, name="天安门广场", category="village", description="北京中轴线核心地标。", longitude=116.397477, latitude=39.908692, verification_status="verified", sort_order=2)
        sp_bj3 = ScenicSpot(village_id=beijing.id, name="天坛公园", category="architecture", description="明清皇家祭天祈谷圣地。", longitude=116.410886, latitude=39.881949, verification_status="verified", sort_order=3)
        sp_bj4 = ScenicSpot(village_id=beijing.id, name="八达岭长城", category="environment", description="万里长城明代精华段。", longitude=116.0169, latitude=40.3598, verification_status="verified", sort_order=4)
        db.add_all([sp_bj1, sp_bj2, sp_bj3, sp_bj4])
        db.flush()
        db.add_all(
            [
                VrSceneHotspot(scene_id=bj_aerial.id, hotspot_type="scene_nav", label="进入故宫博物院", position_x=0.0, position_y=4.0, position_z=-6.0, target_scene_id=bj_palace.id, scenic_spot_id=sp_bj1.id, description="点击漫游故宫太和殿广场", sort_order=1),
                VrSceneHotspot(scene_id=bj_aerial.id, hotspot_type="spot_info", label="天安门广场", position_x=0.0, position_y=3.5, position_z=12.0, scenic_spot_id=sp_bj2.id, description="北京中轴线起点核心广场", sort_order=2),
                VrSceneHotspot(scene_id=bj_aerial.id, hotspot_type="scene_nav", label="进入天坛祈年殿", position_x=14.0, position_y=4.0, position_z=20.0, target_scene_id=bj_tiantan.id, scenic_spot_id=sp_bj3.id, description="点击漫游天坛祈年殿", sort_order=3),
                VrSceneHotspot(scene_id=bj_aerial.id, hotspot_type="scene_nav", label="飞往八达岭长城", position_x=-20.0, position_y=5.0, position_z=-22.0, target_scene_id=bj_wall.id, scenic_spot_id=sp_bj4.id, description="点击登临八达岭长城", sort_order=4),
                VrSceneHotspot(scene_id=bj_palace.id, hotspot_type="scene_nav", label="返回中轴线俯瞰", position_x=0.0, position_y=6.0, position_z=0.0, target_scene_id=bj_aerial.id, description="返回北京中轴线 3D 全景", sort_order=1),
                VrSceneHotspot(scene_id=bj_tiantan.id, hotspot_type="scene_nav", label="返回中轴线俯瞰", position_x=0.0, position_y=6.0, position_z=0.0, target_scene_id=bj_aerial.id, description="返回北京中轴线 3D 全景", sort_order=1),
                VrSceneHotspot(scene_id=bj_wall.id, hotspot_type="scene_nav", label="返回中轴线俯瞰", position_x=0.0, position_y=6.0, position_z=0.0, target_scene_id=bj_aerial.id, description="返回北京中轴线 3D 全景", sort_order=1),
            ]
        )


def _ensure_panorama_pilot_village(db: Session) -> None:
    """Import attributable Shuma village data, cultural summaries, and unlocated highlights."""
    source_root = "https://www.dmctv.cn/main/villages/534182420101"
    source_url = f"{source_root}/panorama.html"
    village = (
        db.query(Village)
        .filter(Village.name == "蜀马村", Village.district == "绩溪县")
        .first()
    )
    if village:
        # Preserve any operator-maintained fields; only fill missing source metadata.
        if village.province == "安徽省" and village.district == "绩溪县" and village.city == "黄山市":
            village.city = "宣城市"
        if village.description.startswith("蜀马村位于安徽省黄山市绩溪县"):
            village.description = village.description.replace("安徽省黄山市绩溪县", "安徽省宣城市绩溪县", 1)
        if not village.source_url:
            village.source_url = source_url
        if not village.description:
            village.description = (
                "蜀马村位于安徽省黄山市绩溪县板桥头乡。数字博物馆资料介绍其为山清水秀的田园山村，"
                "周边有山岭、田地与山林资源。"
            )
        if not village.center_lng or not village.center_lat:
            village.center_lng = 118.615346
            village.center_lat = 30.239566
        if not village.amap_poi_id:
            village.amap_poi_id = "B0FFK85ECI"
        db.commit()
    else:
        village = Village(
            name="蜀马村",
            province="安徽省",
            city="宣城市",
            district="绩溪县",
            town="板桥头乡",
            description=(
                "蜀马村位于安徽省宣城市绩溪县板桥头乡。数字博物馆资料介绍其为山清水秀的田园山村，"
                "周边有山岭、田地与山林资源。"
            ),
            center_lng=118.615346,
            center_lat=30.239566,
            amap_poi_id="B0FFK85ECI",
            cover_image_url="",
            images=[],
            village_type="village",
            development_stage="external_pilot",
            verification_level="source_confirmed",
            source_url=source_url,
        )
        db.add(village)
        db.flush()

    document_tags = {
        "村落介绍": ["村落概况", "基本介绍"],
        "历史文化": ["历史文化", "建村历史", "历史人物", "族谱"],
        "环境格局": ["环境格局", "自然环境", "历史环境要素"],
        "民俗文化": ["民俗文化", "非遗", "节庆"],
        "美食物产": ["美食物产", "传统技艺", "地方特产"],
        "旅游导览": ["旅游导览", "入村路线", "村内导览"],
    }
    for title, content in SHUMA_CULTURE_CONTENT.items():
        filename = SHUMA_SOURCE_FILES[title]
        tags = document_tags[title]
        url = f"{source_root}/{filename}"
        doc = (
            db.query(CultureDocument)
            .filter(CultureDocument.village_id == village.id, CultureDocument.title == title)
            .first()
        )
        if not doc:
            db.add(
                CultureDocument(
                    village_id=village.id,
                    title=title,
                    content=content,
                    images=[],
                    source_url=url,
                    review_status="source_confirmed",
                    tags=tags,
                )
            )
        else:
            doc.content = content
            doc.source_url = url
            doc.tags = tags

    highlights = [
        ("村口石碑", "村口稻田东侧的石碑刻有“状元故里 蜀马”字样。", "culture", "TravelGuide.html", ["村口", "历史文化"]),
        ("蜘蛛墩", "村西水口的圆丘状地貌，当地称蜘蛛墩；原站将其列为蜀马水口文化要素。", "nature", "History.html", ["水口", "历史环境要素"]),
        ("水碓", "蜀马村水口的传统水力舂米设施，数字博物馆环境格局页列为历史环境要素。", "culture", "History.html", ["水口", "历史环境要素"]),
        ("聚贤亭", "位于村西水口外的路亭，原站资料称其重建于清光绪年间。", "culture", "History.html", ["古亭", "历史环境要素"]),
        ("上村干岭洞", "村内导览提及的传统环境节点，具体位置以现场及原站导览为准。", "culture", "TravelGuide.html", ["历史环境要素", "村内导览"]),
        ("陈明花宅", "传统民居，以木雕、石雕等装饰细节见长；具体开放情况未核实。", "culture", "TravelGuide.html", ["传统民居", "徽派建筑"]),
        ("郑大本宅（陈于泰故居）", "原站村内导览介绍为状元陈于泰相关故居，当前使用情况可能变化。", "culture", "TravelGuide.html", ["历史人物", "传统民居"]),
        ("水井亭", "蜀马村内历史环境节点，原站导览提及其与“三尺皇墙”故事相关。", "culture", "TravelGuide.html", ["历史环境要素", "村内导览"]),
        ("觉乘寺遗址", "来龙山上的古寺遗址，原站环境资料记载留存有寺碑；遗址游览条件需现场核验。", "culture", "History.html", ["古寺", "历史遗迹"]),
        ("蜀马书院田（遗址）", "原蜀马书院遗址，原站资料称现为农田并作为村落水口环境的一部分。", "culture", "TravelGuide.html", ["书院", "历史遗迹"]),
    ]
    for name, description, resource_type, filename, tags in highlights:
        exists = (
            db.query(Resource)
            .filter(Resource.village_id == village.id, Resource.name == name)
            .first()
        )
        if not exists:
            db.add(
                Resource(
                    village_id=village.id,
                    name=name,
                    resource_type=resource_type,
                    address="绩溪县板桥头乡蜀马村（具体点位坐标待核实）",
                    description=description,
                    longitude=0,
                    latitude=0,
                    amap_poi_id="",
                    duration_minutes=0,
                    estimated_cost=0,
                    culture_score=0,
                    local_benefit_score=0,
                    popularity_score=0,
                    hub_distance_meters=0,
                    tags=tags,
                    verification_status="source_loc_pending",
                    is_active=True,
                    source_url=f"{source_root}/{filename}",
                )
            )
    db.commit()


def _ensure_runtime_columns(db: Session) -> None:
    if db.get_bind().dialect.name == "mysql":
        columns = inspect(db.get_bind()).get_columns("community_posts")
        content = next((column for column in columns if column["name"] == "content"), None)
        if content and str(content["type"]).upper() != "LONGTEXT":
            db.execute(text("ALTER TABLE community_posts MODIFY COLUMN content LONGTEXT COMMENT '攻略正文'"))
            db.commit()
    for ddl in (
        "ALTER TABLE community_posts ADD COLUMN knowledge_consent TINYINT(1) NOT NULL DEFAULT 0",
        "ALTER TABLE resources ADD COLUMN merchant_id INTEGER NULL",
        "ALTER TABLE resources ADD COLUMN cover_image_url VARCHAR(500) DEFAULT ''",
        "ALTER TABLE resources ADD COLUMN images JSON",
        "ALTER TABLE resources ADD COLUMN open_time_json JSON",
        "ALTER TABLE inquiries ADD COLUMN merchant_id INTEGER NULL",
        "ALTER TABLE villages ADD COLUMN cover_image_url VARCHAR(500) DEFAULT ''",
        "ALTER TABLE villages ADD COLUMN images JSON",
        "ALTER TABLE villages ADD COLUMN development_stage VARCHAR(30) DEFAULT 'pilot'",
        "ALTER TABLE chat_messages ADD COLUMN reasoning TEXT",
        "ALTER TABLE itinerary_items ADD COLUMN longitude DOUBLE DEFAULT 0",
        "ALTER TABLE itinerary_items ADD COLUMN latitude DOUBLE DEFAULT 0",
        "ALTER TABLE villages ADD COLUMN village_type VARCHAR(20) DEFAULT 'village'",
        "ALTER TABLE villages ADD COLUMN sort_order INT NOT NULL DEFAULT 0",
        "ALTER TABLE villages ADD COLUMN source_url VARCHAR(500) DEFAULT ''",
        "ALTER TABLE villages ADD COLUMN amap_poi_id VARCHAR(80) DEFAULT ''",
        "ALTER TABLE culture_documents ADD COLUMN images JSON NULL",
        "ALTER TABLE resources ADD COLUMN amap_poi_id VARCHAR(80) DEFAULT ''",
        "ALTER TABLE resources ADD COLUMN popularity_score DOUBLE DEFAULT 0",
        "ALTER TABLE resources ADD COLUMN hub_name VARCHAR(120) DEFAULT ''",
        "ALTER TABLE resources ADD COLUMN hub_type VARCHAR(20) DEFAULT ''",
        "ALTER TABLE resources ADD COLUMN hub_distance_meters INT DEFAULT 0",
        "ALTER TABLE user_accounts ADD COLUMN avatar_url VARCHAR(500) DEFAULT ''",
        "ALTER TABLE user_accounts ADD COLUMN location_enabled TINYINT(1) DEFAULT 0",
        "ALTER TABLE user_accounts ADD COLUMN session_memory_enabled TINYINT(1) DEFAULT 1",
        "ALTER TABLE user_accounts ADD COLUMN long_memory_enabled TINYINT(1) DEFAULT 0",
        "ALTER TABLE user_accounts ADD COLUMN user_profile_json JSON",
        "ALTER TABLE user_accounts ADD COLUMN profile_updated_at DATETIME NULL",
        "ALTER TABLE chat_sessions ADD COLUMN share_token VARCHAR(64) NULL",
        "ALTER TABLE chat_sessions ADD COLUMN shared_at DATETIME NULL",
        "CREATE INDEX ix_chat_sessions_share_token ON chat_sessions (share_token)",
        "ALTER TABLE itineraries ADD COLUMN deleted_at DATETIME NULL",
        "ALTER TABLE itineraries ADD COLUMN guide_text TEXT",
        "ALTER TABLE itineraries ADD COLUMN weather_json JSON",
        "ALTER TABLE itineraries ADD COLUMN pinned TINYINT(1) DEFAULT 0",
        "ALTER TABLE community_posts ADD COLUMN view_count INT NOT NULL DEFAULT 0",
        "ALTER TABLE community_comments ADD COLUMN parent_id INTEGER NULL",
        "ALTER TABLE community_comments ADD COLUMN reply_to_name VARCHAR(80) DEFAULT ''",
        "ALTER TABLE community_comments ADD COLUMN like_count INT NOT NULL DEFAULT 0",
        "CREATE INDEX ix_community_comments_parent_id ON community_comments (parent_id)",
        """CREATE TABLE IF NOT EXISTS community_comment_likes (
            id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            comment_id BIGINT NOT NULL,
            user_id BIGINT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (comment_id) REFERENCES community_comments (id),
            FOREIGN KEY (user_id) REFERENCES user_accounts (id),
            INDEX ix_community_comment_likes_comment_id (comment_id),
            INDEX ix_community_comment_likes_user_id (user_id)
        )""",
    ):
        try:
            db.execute(text(ddl))
            db.commit()
        except Exception:
            db.rollback()


TABLE_COMMENTS = {
    "activity_availability": "活动开放状态与容量表",
    "activity_slots": "活动日期与场次容量表",
    "agent_tool_calls": "智能体工具调用日志表",
    "algorithm_experiments": "算法研究实验主表",
    "algorithm_run_items": "算法实验点位结果表",
    "algorithm_runs": "算法实验运行记录表",
    "chat_messages": "AI会话消息表",
    "chat_sessions": "AI导游与行程助手会话表",
    "community_comments": "旅行攻略社区评论表",
    "community_comment_likes": "旅行攻略社区评论点赞表",
    "community_likes": "旅行攻略社区点赞表",
    "community_posts": "旅行攻略社区帖子表",
    "culture_documents": "文化知识与讲解资料表",
    "favorites": "游客收藏表",
    "inquiries": "游客体验咨询表",
    "itineraries": "用户智能行程主表",
    "itinerary_items": "用户智能行程明细表",
    "itinerary_versions": "行程版本与重规划记录表",
    "map_exports": "地图导出与高德专属地图记录表",
    "menus": "后台菜单与页面权限表",
    "merchant_members": "商户成员绑定表",
    "merchants": "村落经营主体表",
    "operation_audit_logs": "后台操作审计日志表",
    "permissions": "系统权限定义表",
    "resource_merchants": "文旅资源与经营商户关联表",
    "resource_sources": "资源来源与核验依据表",
    "resources": "文旅资源与体验点表",
    "role_menus": "角色菜单授权关联表",
    "role_permissions": "角色权限授权关联表",
    "roles": "系统角色定义表",
    "system_settings": "系统参数配置表",
    "user_accounts": "平台用户账号与偏好设置表",
    "user_roles": "用户角色绑定表",
    "villages": "乡村目的地基础信息表",
}

COLUMN_COMMENTS = {
    "chat_messages": {"reasoning": "模型推理过程内容"},
    "chat_sessions": {"share_token": "会话公开分享令牌", "shared_at": "最近一次分享时间"},
    "community_comments": {
        "id": "评论ID", "post_id": "所属攻略帖子ID", "user_id": "评论用户ID",
        "author_name": "评论者显示名称", "content": "评论正文", "created_at": "评论创建时间",
        "parent_id": "回复的评论ID（为空表示直接评论帖子）", "reply_to_name": "被回复者显示名称",
        "like_count": "评论点赞数",
    },
    "community_comment_likes": {"id": "点赞ID", "comment_id": "评论ID", "user_id": "点赞用户ID", "created_at": "点赞创建时间"},
    "community_likes": {"id": "点赞ID", "post_id": "所属攻略帖子ID", "user_id": "点赞用户ID", "created_at": "点赞创建时间"},
    "community_posts": {
        "id": "攻略帖子ID", "user_id": "发布用户ID", "author_name": "作者显示名称", "title": "攻略标题",
        "excerpt": "攻略摘要", "content": "攻略正文", "cover_image_url": "攻略封面图片地址",
        "destination": "攻略目的地", "days": "行程天数", "itinerary_id": "关联的结构化行程ID",        "status": "帖子状态：draft/published/withdrawn", "like_count": "点赞数量",
        "collect_count": "收藏数量", "comment_count": "评论数量", "view_count": "阅读数（详情页打开次数）", "created_at": "帖子创建时间",
        "published_at": "帖子发布时间",
    },
    "itineraries": {"deleted_at": "软删除时间"},
    "itinerary_items": {"longitude": "行程点位经度", "latitude": "行程点位纬度"},
    "menus": {
        "id": "菜单ID", "parent_id": "父级菜单ID", "name": "菜单名称", "menu_type": "菜单类型：目录/页面/按钮",
        "icon": "菜单图标标识", "path": "前端路由路径", "permission_code": "访问所需权限编码",
        "order_no": "同级显示顺序", "visible": "是否显示", "status": "菜单状态", "created_at": "创建时间",
    },
    "permissions": {
        "id": "权限ID", "code": "权限唯一编码", "name": "权限名称", "module": "所属业务模块",
        "description": "权限用途说明", "status": "权限状态", "created_at": "创建时间",
    },
    "resource_merchants": {"id": "关联记录ID", "resource_id": "文旅资源ID", "merchant_id": "经营商户ID", "created_at": "关联创建时间"},
    "resources": {"cover_image_url": "资源封面图片地址", "open_time_json": "结构化开放时间JSON"},
    "role_menus": {"id": "角色菜单关联ID", "role_id": "角色ID", "menu_id": "菜单ID", "created_at": "授权创建时间"},
    "role_permissions": {"id": "角色权限关联ID", "role_id": "角色ID", "permission_id": "权限ID", "created_at": "授权创建时间"},
    "roles": {"id": "角色ID", "code": "角色唯一编码", "name": "角色名称", "description": "角色说明", "status": "角色状态", "created_at": "创建时间"},
    "system_settings": {"id": "配置记录ID", "key": "配置项唯一键", "value": "配置项内容", "label": "配置项显示名称", "group": "配置分组", "updated_at": "最后更新时间"},
    "user_accounts": {
        "avatar_url": "用户头像地址", "location_enabled": "是否授权使用当前位置",
        "session_memory_enabled": "是否启用当前会话记忆", "long_memory_enabled": "是否启用长期旅行记忆",
        "user_profile_json": "用户长期旅行偏好画像JSON", "profile_updated_at": "用户画像最后更新时间",
    },
    "user_roles": {"id": "用户角色关联ID", "user_id": "用户ID", "role_id": "角色ID", "status": "绑定状态", "created_at": "绑定创建时间"},
    "resources": {"amap_poi_id": "高德地图POI ID"},
    "villages": {"amap_poi_id": "高德地图POI ID"},
}


def _ensure_chinese_table_comments(db: Session) -> None:
    bind = db.get_bind()
    if bind.dialect.name != "mysql":
        return
    inspector = inspect(bind)
    existing = set(inspector.get_table_names())
    quote = bind.dialect.identifier_preparer.quote
    for table_name in sorted(existing):
        if table_name not in existing:
            continue
        table = ActivitySlot.metadata.tables.get(table_name)
        rows = db.execute(text(f"SHOW FULL COLUMNS FROM {quote(table_name)}")).mappings().all()
        live_columns = {row["Field"]: row for row in rows}
        column_comments = COLUMN_COMMENTS.get(table_name, {})
        if table is not None:
            column_comments = {
                **{column.name: column.comment for column in table.columns if column.comment},
                **column_comments,
            }
        for column_name, comment in column_comments.items():
            live = live_columns.get(column_name)
            if live is None or not comment or live.get("Comment") == comment:
                continue
            nullability = "NULL" if live["Null"] == "YES" else "NOT NULL"
            default = live.get("Default")
            if default is None:
                default_sql = ""
            elif any(kind in live["Type"].lower() for kind in ("char", "text", "enum", "set")):
                default_sql = f" DEFAULT '{str(default).replace(chr(39), chr(39) * 2)}'"
            else:
                default_sql = f" DEFAULT {default}"
            extra = (live.get("Extra") or "").lower()
            extra_sql = " AUTO_INCREMENT" if "auto_increment" in extra else ""
            if "on update" in extra:
                extra_sql += " ON UPDATE CURRENT_TIMESTAMP"
            comment_sql = comment.replace("'", "''")
            db.execute(text(
                f"ALTER TABLE {quote(table_name)} MODIFY COLUMN {quote(column_name)} "
                f"{live['Type']} {nullability}{default_sql}{extra_sql} COMMENT '{comment_sql}'"
            ))
        current_comment = inspector.get_table_comment(table_name).get("text")
        table_comment = TABLE_COMMENTS.get(table_name) or (table.comment if table is not None else None)
        if table_comment and current_comment != table_comment:
            comment_sql = table_comment.replace("'", "''")
            db.execute(text(f"ALTER TABLE {quote(table_name)} COMMENT = '{comment_sql}'"))
        db.commit()


def _ensure_activity_slot_table(db: Session) -> None:
    try:
        ActivitySlot.__table__.create(bind=db.get_bind(), checkfirst=True)
        db.commit()
    except Exception:
        db.rollback()


def _ensure_merchants(db: Session, village_id: int) -> None:
    if db.query(Merchant).filter(Merchant.village_id == village_id).count() > 0:
        return
    db.add_all(
        [
            Merchant(
                village_id=village_id,
                name="泊舟里·造物集运营方",
                merchant_type="workshop",
                description="手作研学与文创体验候选经营主体，首版用于承接体验咨询流转。",
                status="pending_contact",
            ),
            Merchant(
                village_id=village_id,
                name="夜榭听舟村咖",
                merchant_type="cafe",
                description="乡村消费与本地农产品故事候选经营主体，联系方式待核验后补全。",
                status="pending_contact",
            ),
            Merchant(
                village_id=village_id,
                name="茂盛山房",
                merchant_type="homestay",
                description="乡居体验与江南园林文化候选经营主体，首版仅展示咨询入口。",
                status="pending_contact",
            ),
        ]
    )


def _ensure_merchant_bindings(db: Session, village_id: int) -> None:
    merchants = {merchant.name: merchant.id for merchant in db.query(Merchant).filter(Merchant.village_id == village_id).all()}
    resource_to_merchant = {
        "泊舟里·造物集": merchants.get("泊舟里·造物集运营方"),
        "夜榭听舟村咖": merchants.get("夜榭听舟村咖"),
        "茂盛山房": merchants.get("茂盛山房"),
    }
    resources = db.query(Resource).filter(Resource.village_id == village_id).all()
    resource_merchants = {}
    for resource in resources:
        merchant_id = resource_to_merchant.get(resource.name)
        if merchant_id and resource.merchant_id != merchant_id:
            resource.merchant_id = merchant_id
        resource_merchants[resource.id] = merchant_id

    inquiries = db.query(Inquiry).filter(Inquiry.village_id == village_id, Inquiry.resource_id.isnot(None)).all()
    for inquiry in inquiries:
        merchant_id = resource_merchants.get(inquiry.resource_id)
        if merchant_id and inquiry.merchant_id != merchant_id:
            inquiry.merchant_id = merchant_id


def _ensure_resource_merchant_links(db: Session) -> None:
    """把既有的单一 resources.merchant_id 回填到多对多关联表（幂等）。"""
    # 先清理指向不存在资源的悬空关联
    valid_ids = {r.id for r in db.query(Resource.id).all()}
    for link in db.query(ResourceMerchant).all():
        if link.resource_id not in valid_ids:
            db.query(ResourceMerchant).filter(ResourceMerchant.id == link.id).delete(synchronize_session=False)
    existing = {(rm.resource_id, rm.merchant_id) for rm in db.query(ResourceMerchant).all()}
    added = 0
    for resource in db.query(Resource).filter(Resource.merchant_id.isnot(None)).all():
        if (resource.id, resource.merchant_id) not in existing:
            db.add(ResourceMerchant(resource_id=resource.id, merchant_id=resource.merchant_id))
            added += 1
    if added:
        db.commit()


def _ensure_user_accounts(db: Session) -> None:
    settings = get_settings()
    username = settings.bootstrap_admin_username.strip()
    password = settings.bootstrap_admin_password
    if username or password:
        if not username or not password:
            raise RuntimeError("BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD must be configured together")
        if len(password) < 8:
            raise RuntimeError("BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters")
        account = db.query(UserAccount).filter(UserAccount.username == username).first()
        if account:
            account.password_hash = hash_password(password)
            account.role = "admin"
            account.name = account.name or settings.bootstrap_admin_name.strip() or username
            account.status = "active"
        else:
            account = (
                UserAccount(
                    username=username,
                    password_hash=hash_password(password),
                    role="admin",
                    name=settings.bootstrap_admin_name.strip() or username,
                    status="active",
                )
            )
            db.add(account)
            db.flush()
        _assign_role(db, account.id, "admin")

    for user in db.query(UserAccount).all():
        normalized = _normalize_role(user.role)
        user.role = _primary_role([normalized])
        if normalized == "merchant":
            _assign_role(db, user.id, "user")
        _assign_role(db, user.id, normalized)


def _ensure_rbac(db: Session) -> None:
    roles: dict[str, Role] = {}
    for code, (name, desc) in CORE_ROLES.items():
        role = db.query(Role).filter(Role.code == code).first()
        if not role:
            role = Role(code=code, name=name, description=desc, status="active")
            db.add(role)
            db.flush()
        else:
            role.name = name
            role.description = desc
            role.status = "active"
        roles[code] = role

    permissions: dict[str, Permission] = {}
    for code, (name, module) in PERMISSION_NAMES.items():
        permission = db.query(Permission).filter(Permission.code == code).first()
        if not permission:
            permission = Permission(code=code, name=name, module=module, status="active")
            db.add(permission)
            db.flush()
        else:
            permission.name = name
            permission.module = module
            permission.status = "active"
        permissions[code] = permission

    for role_code, permission_codes in ROLE_PERMISSIONS.items():
        role = roles[role_code]
        for permission_code in permission_codes:
            permission = permissions[permission_code]
            exists = (
                db.query(RolePermission)
                .filter(RolePermission.role_id == role.id, RolePermission.permission_id == permission.id)
                .first()
            )
            if not exists:
                db.add(RolePermission(role_id=role.id, permission_id=permission.id))


def _normalize_role(role: str) -> str:
    if role in {"admin", "platform_admin", "super_admin"}:
        return "admin"
    if role in {"merchant", "merchant_owner", "merchant_staff"}:
        return "merchant"
    return "user"


def _primary_role(roles: list[str]) -> str:
    if "admin" in roles:
        return "admin"
    if "merchant" in roles:
        return "merchant"
    return "user"


def _assign_role(db: Session, user_id: int, role_code: str) -> None:
    role = db.query(Role).filter(Role.code == role_code, Role.status == "active").first()
    if not role:
        return
    exists = (
        db.query(UserRole)
        .filter(UserRole.user_id == user_id, UserRole.role_id == role.id)
        .first()
    )
    if exists:
        exists.status = "active"
    else:
        db.add(UserRole(user_id=user_id, role_id=role.id, status="active"))


def _ensure_availability(db: Session, village_id: int) -> None:
    resources = db.query(Resource).filter(Resource.village_id == village_id).all()
    existing_ids = {
        row.resource_id
        for row in db.query(ActivityAvailability).filter(
            ActivityAvailability.resource_id.in_([resource.id for resource in resources] or [0])
        )
    }
    for resource in resources:
        if resource.id in existing_ids:
            continue
        if resource.resource_type == "workshop":
            status, capacity, remaining, note = "requires_confirmation", 20, 12, "体验活动需经营者确认具体场次"
        elif resource.resource_type in {"nature", "culture", "cafe"}:
            status, capacity, remaining, note = "open", 0, 0, "公开资料确认，仍需现场核验入口和开放时间"
        else:
            status, capacity, remaining, note = "requires_confirmation", 0, 0, "运营信息待核验"
        db.add(
            ActivityAvailability(
                resource_id=resource.id,
                status=status,
                capacity=capacity,
                remaining=remaining,
                note=note,
            )
        )



# 管理后台菜单（目录 / 页面 / 按钮），与前端路由和权限码对应
MENU_SEED = [
    # (父级 key, name, type, icon, path, permission_code)
    ("root", "平台运营", "dir", "LayoutDashboard", "", ""),
    ("平台运营", "运营概览", "page", "LayoutDashboard", "/admin", ""),
    ("平台运营", "数据分析", "page", "ChartArea", "/admin/analytics", ""),
    ("root", "文旅业务", "dir", "Map", "", ""),
    ("文旅业务", "文旅资源管理", "page", "Landmark", "/admin/resources", "resource:manage"),
    ("root", "用户与权限", "dir", "Users", "", ""),
    ("用户与权限", "用户管理", "page", "Users", "/admin/users", "system:user:manage"),
    ("用户与权限", "角色管理", "page", "ShieldCheck", "/admin/roles", "system:role:manage"),
    ("用户与权限", "菜单管理", "page", "ListTree", "/admin/menus", "system:permission:manage"),
    ("root", "内容与智能服务", "dir", "BookOpen", "", ""),
    ("内容与智能服务", "内容资源库", "page", "FileText", "/admin/library", ""),
    ("内容与智能服务", "文化知识库", "page", "BookOpen", "/admin/knowledge", ""),
    ("内容与智能服务", "资源管理", "page", "Image", "/admin/assets", ""),
    ("内容与智能服务", "AI 工作流编排", "page", "Workflow", "/admin/workflows", "system:setting:manage"),
    ("内容与智能服务", "算法研究实验台", "page", "ChartArea", "/admin/algorithm-lab", "algorithm:experiment:manage"),
    ("root", "系统管理", "dir", "Settings", "", ""),
    ("系统管理", "系统设置", "page", "Settings", "/admin/settings", ""),
    ("系统管理", "操作日志", "page", "ScrollText", "/admin/logs", "system:audit:view"),
]

# 经营者工作台菜单（父级 key, 名称, 类型, 图标, 路径, 权限码）
MERCHANT_MENU_SEED = [
    ("root", "经营工作台", "dir", "Store", "", ""),
    ("经营工作台", "经营概览", "page", "LayoutDashboard", "/merchant", "merchant:workspace:view"),
    ("经营工作台", "资源维护", "page", "Landmark", "/merchant/resources", "merchant:resource:manage"),
    ("经营工作台", "咨询记录", "page", "MessagesSquare", "/merchant/inquiries", "merchant:inquiry:manage"),
]

# 可在管理端编辑并持久化到数据库的系统设置项（key, 默认值, 中文标签, 分组）
SETTING_SEED = [
    ("site_name", "TourForge", "平台名称（全站同步）", "basic"),
    ("site_subtitle", "AI 智能文旅与可视化工作流平台", "平台副标题", "basic"),
    ("site_logo_url", "", "平台 Logo 图片 URL（留空使用默认图标）", "basic"),
    ("contact_email", "", "联系邮箱", "basic"),
    ("contact_phone", "", "联系电话", "basic"),
    ("service_agreement", "", "服务说明", "basic"),
    ("record_number", "", "备案号", "basic"),
    ("home_featured_village_id", "", "首页推荐村落ID", "basic"),
    ("ai_generate_enabled", "true", "允许 AI 生成景点文案", "ai"),
    ("ai_knowledge_write_enabled", "true", "知识库显示「AI 帮我写」", "ai"),
    ("ai_itinerary_stop_write_enabled", "true", "行程点位显示「AI 帮我写」", "ai"),
    ("ai_village_detail_buttons_enabled", "true", "村落详情显示 AI 生成按钮", "ai"),
    ("ai_algorithm_auto_conclusion", "false", "实验跑完自动生成结论解读", "ai"),
    ("ai_experiment_conclusion_button", "true", "实验详情显示「生成解读」按钮", "ai"),
]


def _ensure_settings(db: Session) -> None:
    for key, value, label_text, group in SETTING_SEED:
        existing = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if not existing:
            db.add(SystemSetting(key=key, value=value, label=label_text, group=group))
    db.commit()


def _ensure_menus(db: Session) -> None:
    # 清理已废弃的冗余菜单（其内容已并入「文旅资源管理」）
    for legacy_path in ("/admin/villages", "/admin/reviews", "/admin/ai"):
        legacy = db.query(Menu).filter(Menu.path == legacy_path).first()
        if legacy and legacy.menu_type == "page":
            db.query(RoleMenu).filter(RoleMenu.menu_id == legacy.id).delete(synchronize_session=False)
            db.flush()
            db.delete(legacy)
            db.flush()
    db.commit()

    if db.query(Menu).count() == 0:
        key_to_id: dict[str, int] = {}
        order = 0
        for parent_key, name, menu_type, icon, path, perm in MENU_SEED:
            order += 1
            parent_id = None if parent_key == "root" else key_to_id.get(parent_key)
            menu = Menu(
                parent_id=parent_id,
                name=name,
                menu_type=menu_type,
                icon=icon,
                path=path,
                permission_code=perm,
                order_no=order,
                visible=True,
                status="active",
            )
            db.add(menu)
            db.flush()
            if menu_type == "dir":
                key_to_id[name] = menu.id

    # 既有数据库补齐新增后台菜单（按 path / 目录名幂等）。
    key_to_id = {m.name: m.id for m in db.query(Menu).filter(Menu.menu_type == "dir").all()}
    order = max([m.order_no for m in db.query(Menu).all()] or [0])
    for parent_key, name, menu_type, icon, path, perm in MENU_SEED:
        if menu_type == "dir":
            if name not in key_to_id:
                order += 1
                menu = Menu(
                    parent_id=None,
                    name=name,
                    menu_type=menu_type,
                    icon=icon,
                    path=path,
                    permission_code=perm,
                    order_no=order,
                    visible=True,
                    status="active",
                )
                db.add(menu)
                db.flush()
                key_to_id[name] = menu.id
            continue
        if path and db.query(Menu).filter(Menu.path == path).first():
            continue
        order += 1
        db.add(
            Menu(
                parent_id=None if parent_key == "root" else key_to_id.get(parent_key),
                name=name,
                menu_type=menu_type,
                icon=icon,
                path=path,
                permission_code=perm,
                order_no=order,
                visible=True,
                status="active",
            )
        )
        db.flush()

    # 经营者工作台菜单（幂等播种，按 path 去重）
    if db.query(Menu).filter(Menu.path == "/merchant").count() == 0:
        key_to_id = {m.name: m.id for m in db.query(Menu).filter(Menu.menu_type == "dir").all()}
        order = 100
        for parent_key, name, menu_type, icon, path, perm in MERCHANT_MENU_SEED:
            order += 1
            parent_id = None if parent_key == "root" else key_to_id.get(parent_key)
            menu = Menu(
                parent_id=parent_id,
                name=name,
                menu_type=menu_type,
                icon=icon,
                path=path,
                permission_code=perm,
                order_no=order,
                visible=True,
                status="active",
            )
            db.add(menu)
            db.flush()
            if menu_type == "dir":
                key_to_id[name] = menu.id

    # 管理员角色拥有全部菜单（重新播种新菜单后补齐授权）
    admin_role = db.query(Role).filter(Role.code == "admin").first()
    if admin_role:
        existing_admin_menus = {rm.menu_id for rm in db.query(RoleMenu).filter(RoleMenu.role_id == admin_role.id).all()}
        for menu in db.query(Menu).all():
            if menu.id not in existing_admin_menus:
                db.add(RoleMenu(role_id=admin_role.id, menu_id=menu.id))

    # 经营者角色拥有经营者工作台菜单
    merchant_role = db.query(Role).filter(Role.code == "merchant").first()
    if merchant_role:
        merchant_paths = ["/merchant", "/merchant/resources", "/merchant/inquiries"]
        merchant_menu_ids = {m.id for m in db.query(Menu).filter(Menu.path.in_(merchant_paths)).all()}
        existing = {rm.menu_id for rm in db.query(RoleMenu).filter(RoleMenu.role_id == merchant_role.id).all()}
        for mid in merchant_menu_ids:
            if mid not in existing:
                db.add(RoleMenu(role_id=merchant_role.id, menu_id=mid))
    db.commit()
