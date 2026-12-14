"""数字乡村 VR 漫游相关模型。

设计约定（与迁移 003_vr_digital_village.sql 一致）：
- 真实地图坐标（GCJ-02）只放在 longitude / latitude；
- Three.js 三维世界坐标只放在 vr_scene_hotspots.position_x / position_y / position_z；
- 全景球面视角只放在 vr_scene_hotspots.yaw / pitch。
三类坐标互不复用，未核实的地图坐标必须保持 NULL，不能用景区中心点代替。
"""

from typing import Optional

from sqlalchemy import Boolean, DateTime, Double, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.domain import BIGINT_ID


class VillageVrConfig(Base):
    __tablename__ = "village_vr_configs"
    __table_args__ = {"comment": "村落VR漫游总配置表"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True, comment="配置ID")
    village_id: Mapped[int] = mapped_column(
        BIGINT_ID, ForeignKey("villages.id"), unique=True, index=True, comment="关联村落ID"
    )
    vr_enabled: Mapped[bool] = mapped_column(Boolean, default=False, comment="是否开放VR云游")
    default_scene_id: Mapped[Optional[int]] = mapped_column(
        BIGINT_ID, ForeignKey("vr_scenes.id"), nullable=True, comment="默认进入的VR场景ID"
    )
    longitude: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="村落参考点经度 GCJ-02")
    latitude: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="村落参考点纬度 GCJ-02")
    coordinate_system: Mapped[str] = mapped_column(String(20), default="GCJ-02", comment="坐标系统")
    coordinate_accuracy: Mapped[str] = mapped_column(
        String(50), default="unverified", comment="坐标精度级别：poi/scenic_reference/unverified"
    )
    coordinate_note: Mapped[str] = mapped_column(String(500), default="", comment="坐标来源与精度说明")
    description: Mapped[str] = mapped_column(Text, default="", comment="VR 云游说明")
    cover_image: Mapped[str] = mapped_column(String(500), default="", comment="VR 封面图地址")
    data_source_url: Mapped[str] = mapped_column(String(500), default="", comment="主要资料来源链接")
    updated_at = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), comment="更新时间"
    )


class VrScene(Base):
    __tablename__ = "vr_scenes"
    __table_args__ = {"comment": "VR漫游场景表"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True, comment="场景ID")
    village_id: Mapped[int] = mapped_column(BIGINT_ID, ForeignKey("villages.id"), index=True, comment="关联村落ID")
    scene_key: Mapped[str] = mapped_column(String(80), index=True, comment="场景唯一键")
    title: Mapped[str] = mapped_column(String(120), comment="场景名称")
    scene_type: Mapped[str] = mapped_column(
        String(20), default="ground", comment="场景类型：aerial空中/ground地面"
    )
    render_mode: Mapped[str] = mapped_column(
        String(30), default="procedural_3d", comment="渲染模式：procedural_3d/panorama_360"
    )
    category: Mapped[str] = mapped_column(
        String(30), default="architecture", comment="底部分类：aerial/architecture/environment"
    )
    description: Mapped[str] = mapped_column(Text, default="", comment="场景导览说明")
    panorama_url: Mapped[str] = mapped_column(String(500), default="", comment="360全景图地址（等距柱状投影）")
    thumbnail_url: Mapped[str] = mapped_column(String(500), default="", comment="场景缩略图地址")
    longitude: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="场景真实经度 GCJ-02")
    latitude: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="场景真实纬度 GCJ-02")
    coordinate_system: Mapped[str] = mapped_column(String(20), default="GCJ-02", comment="坐标系统")
    initial_yaw: Mapped[float] = mapped_column(Double, default=0, comment="初始水平朝向（度）")
    initial_pitch: Mapped[float] = mapped_column(Double, default=0, comment="初始俯仰角（度）")
    sort_order: Mapped[int] = mapped_column(Integer, default=0, comment="展示排序")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True, comment="是否概念演示场景")
    status: Mapped[str] = mapped_column(String(20), default="active", comment="状态：active/draft/archived")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="创建时间")
    updated_at = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), comment="更新时间"
    )

    hotspots = relationship(
        "VrSceneHotspot",
        back_populates="scene",
        cascade="all, delete-orphan",
        order_by="VrSceneHotspot.sort_order",
        foreign_keys="VrSceneHotspot.scene_id",
    )


class ScenicSpot(Base):
    __tablename__ = "scenic_spots"
    __table_args__ = {"comment": "VR景点与历史建筑表"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True, comment="景点ID")
    village_id: Mapped[int] = mapped_column(BIGINT_ID, ForeignKey("villages.id"), index=True, comment="关联村落ID")
    resource_id: Mapped[Optional[int]] = mapped_column(
        BIGINT_ID, ForeignKey("resources.id"), nullable=True, index=True, comment="可选关联文旅资源ID"
    )
    name: Mapped[str] = mapped_column(String(120), index=True, comment="景点名称")
    category: Mapped[str] = mapped_column(
        String(40), default="architecture", comment="分类：architecture/street/environment/village"
    )
    description: Mapped[str] = mapped_column(Text, default="", comment="景点介绍")
    longitude: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="真实经度 GCJ-02")
    latitude: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="真实纬度 GCJ-02")
    coordinate_system: Mapped[str] = mapped_column(String(20), default="GCJ-02", comment="坐标系统")
    accuracy_level: Mapped[str] = mapped_column(
        String(50), default="unverified", comment="坐标精度：amap_poi/scenic_reference/unverified"
    )
    amap_poi_id: Mapped[str] = mapped_column(String(80), default="", comment="高德地图POI ID")
    heritage_level: Mapped[str] = mapped_column(String(120), default="", comment="文物保护级别")
    source_url: Mapped[str] = mapped_column(String(500), default="", comment="资料来源链接")
    verification_status: Mapped[str] = mapped_column(
        String(30), default="pending", comment="核验状态：verified/source_confirmed/pending"
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0, comment="展示排序")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="创建时间")
    updated_at = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), comment="更新时间"
    )


class VrSceneHotspot(Base):
    __tablename__ = "vr_scene_hotspots"
    __table_args__ = {"comment": "VR场景热点表"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True, comment="热点ID")
    scene_id: Mapped[int] = mapped_column(BIGINT_ID, ForeignKey("vr_scenes.id"), index=True, comment="所属场景ID")
    hotspot_type: Mapped[str] = mapped_column(
        String(30), default="spot_info", comment="热点类型：scene_nav场景导航/spot_info景点说明"
    )
    label: Mapped[str] = mapped_column(String(120), comment="热点显示名称")
    yaw: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="全景球面水平角（度）")
    pitch: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="全景球面俯仰角（度）")
    position_x: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="Three.js世界坐标X")
    position_y: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="Three.js世界坐标Y")
    position_z: Mapped[Optional[float]] = mapped_column(Double, nullable=True, comment="Three.js世界坐标Z")
    target_scene_id: Mapped[Optional[int]] = mapped_column(
        BIGINT_ID, ForeignKey("vr_scenes.id"), nullable=True, index=True, comment="导航目标场景ID"
    )
    scenic_spot_id: Mapped[Optional[int]] = mapped_column(
        BIGINT_ID, ForeignKey("scenic_spots.id"), nullable=True, index=True, comment="关联景点ID"
    )
    description: Mapped[str] = mapped_column(Text, default="", comment="热点说明")
    sort_order: Mapped[int] = mapped_column(Integer, default=0, comment="展示排序")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="创建时间")

    scene = relationship("VrScene", back_populates="hotspots", foreign_keys=[scene_id])
