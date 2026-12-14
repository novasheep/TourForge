from typing import Optional

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.mysql import LONGTEXT

from app.core.database import Base

BIGINT_ID = BigInteger().with_variant(Integer, "sqlite")


class Village(Base):
    __tablename__ = "villages"
    __table_args__ = {"comment": "乡村目的地基础信息表"}

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True, comment="村落ID")
    name: Mapped[str] = mapped_column(String(100), index=True, comment="村落名称")
    province: Mapped[str] = mapped_column(String(50), default="", comment="省份")
    city: Mapped[str] = mapped_column(String(50), default="", comment="城市")
    district: Mapped[str] = mapped_column(String(50), default="", comment="区县")
    town: Mapped[str] = mapped_column(String(50), default="", comment="乡镇街道")
    description: Mapped[str] = mapped_column(Text, default="", comment="村落简介")
    center_lng: Mapped[float] = mapped_column(Float, default=0, comment="中心点经度")
    center_lat: Mapped[float] = mapped_column(Float, default=0, comment="中心点纬度")
    cover_image_url: Mapped[str] = mapped_column(String(500), default="", comment="封面图片地址")
    images: Mapped[dict] = mapped_column(JSON, default=list, comment="图库图片URL数组")
    village_type: Mapped[str] = mapped_column(String(20), default="village", comment="类型：village村落/scenic景区")
    sort_order: Mapped[int] = mapped_column(Integer, default=0, comment="展示排序序号，越小越靠前")
    development_stage: Mapped[str] = mapped_column(String(30), default="pilot", comment="建设阶段")
    verification_level: Mapped[str] = mapped_column(String(30), default="seed", comment="资料核验等级")
    source_url: Mapped[str] = mapped_column(String(500), default="", comment="村落资料来源链接")
    amap_poi_id: Mapped[str] = mapped_column(String(80), default="", comment="高德地图POI ID")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="创建时间")

    resources = relationship("Resource", back_populates="village")


class Resource(Base):
    __tablename__ = "resources"
    __table_args__ = {"comment": "文旅资源与体验点表"}

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), index=True)
    merchant_id: Mapped[Optional[int]] = mapped_column(ForeignKey("merchants.id"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    resource_type: Mapped[str] = mapped_column(String(40), index=True)
    address: Mapped[str] = mapped_column(String(255), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    cover_image_url: Mapped[str] = mapped_column(String(500), default="")
    images: Mapped[dict] = mapped_column(JSON, default=list, comment="图库图片URL数组（轮播）")
    longitude: Mapped[float] = mapped_column(Float, default=0)
    latitude: Mapped[float] = mapped_column(Float, default=0)
    amap_poi_id: Mapped[str] = mapped_column(String(80), default="", comment="高德地图POI ID")
    open_time: Mapped[str] = mapped_column(String(120), default="")
    open_time_json: Mapped[dict] = mapped_column(JSON, default=dict)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=45)
    estimated_cost: Mapped[float] = mapped_column(Float, default=0)
    culture_score: Mapped[float] = mapped_column(Float, default=0)
    local_benefit_score: Mapped[float] = mapped_column(Float, default=0)
    popularity_score: Mapped[float] = mapped_column(Float, default=0, comment="热度评分（高德评分 0-5）")
    hub_name: Mapped[str] = mapped_column(String(120), default="", comment="最近交通枢纽名称")
    hub_type: Mapped[str] = mapped_column(String(20), default="", comment="枢纽类型：火车站/高铁站/地铁站")
    hub_distance_meters: Mapped[int] = mapped_column(Integer, default=0, comment="到最近枢纽的距离（米）")
    tags: Mapped[dict] = mapped_column(JSON, default=list)
    verification_status: Mapped[str] = mapped_column(String(30), default="pending")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    source_url: Mapped[str] = mapped_column(String(500), default="")
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    village = relationship("Village", back_populates="resources")


class ResourceMerchant(Base):
    """资源与经营商户的多对多关联：一个资源可挂在多个商户下。"""

    __tablename__ = "resource_merchants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"), index=True)
    merchant_id: Mapped[int] = mapped_column(ForeignKey("merchants.id"), index=True)
    created_at = mapped_column(DateTime, server_default=func.now())


class ResourceSource(Base):
    __tablename__ = "resource_sources"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"), index=True)
    source_type: Mapped[str] = mapped_column(String(40), default="official")
    title: Mapped[str] = mapped_column(String(160), default="")
    url: Mapped[str] = mapped_column(String(500), default="")
    reliability_level: Mapped[str] = mapped_column(String(30), default="unverified")
    review_status: Mapped[str] = mapped_column(String(30), default="pending")
    created_at = mapped_column(DateTime, server_default=func.now())


class CultureDocument(Base):
    __tablename__ = "culture_documents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), index=True)
    title: Mapped[str] = mapped_column(String(160), index=True)
    content: Mapped[str] = mapped_column(Text)
    images: Mapped[dict] = mapped_column(JSON, default=list, comment="文化资料配图JSON数组，含MinIO地址、说明与来源")
    source_url: Mapped[str] = mapped_column(String(500), default="")
    review_status: Mapped[str] = mapped_column(String(30), default="reviewed")
    tags: Mapped[dict] = mapped_column(JSON, default=list)
    created_at = mapped_column(DateTime, server_default=func.now())


class ActivityAvailability(Base):
    __tablename__ = "activity_availability"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"), index=True)
    status: Mapped[str] = mapped_column(String(30), default="requires_confirmation")
    capacity: Mapped[int] = mapped_column(Integer, default=0)
    remaining: Mapped[int] = mapped_column(Integer, default=0)
    note: Mapped[str] = mapped_column(String(255), default="")
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class ActivitySlot(Base):
    __tablename__ = "activity_slots"
    __table_args__ = {"comment": "活动日期与场次容量表"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True, comment="活动场次ID")
    resource_id: Mapped[int] = mapped_column(BIGINT_ID, ForeignKey("resources.id"), index=True, comment="关联资源ID")
    slot_date: Mapped[str] = mapped_column(String(20), default="", index=True, comment="场次日期YYYY-MM-DD")
    start_time: Mapped[str] = mapped_column(String(20), default="", comment="开始时间HH:mm")
    end_time: Mapped[str] = mapped_column(String(20), default="", comment="结束时间HH:mm")
    capacity: Mapped[int] = mapped_column(Integer, default=0, comment="场次容量")
    remaining: Mapped[int] = mapped_column(Integer, default=0, comment="剩余容量")
    status: Mapped[str] = mapped_column(String(30), default="open", comment="场次状态")
    note: Mapped[str] = mapped_column(String(255), default="", comment="场次备注")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="创建时间")
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now(), comment="更新时间")


class Merchant(Base):
    __tablename__ = "merchants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), index=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    contact_name: Mapped[str] = mapped_column(String(80), default="")
    contact_phone: Mapped[str] = mapped_column(String(40), default="")
    merchant_type: Mapped[str] = mapped_column(String(40), default="local_operator")
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(30), default="active")
    created_at = mapped_column(DateTime, server_default=func.now())


class UserAccount(Base):
    __tablename__ = "user_accounts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(30), index=True)
    name: Mapped[str] = mapped_column(String(80), default="")
    avatar_url: Mapped[str] = mapped_column(String(500), default="")
    status: Mapped[str] = mapped_column(String(30), default="active")
    # 会话管理开关（用户自主控制）
    location_enabled: Mapped[bool] = mapped_column(Boolean, default=False)          # 位置授权，默认关
    session_memory_enabled: Mapped[bool] = mapped_column(Boolean, default=True)     # 会话记忆，默认开
    long_memory_enabled: Mapped[bool] = mapped_column(Boolean, default=False)       # 长期记忆，默认关
    user_profile_json: Mapped[dict] = mapped_column(JSON, default=dict)             # 用户画像（长期记忆）
    profile_updated_at = mapped_column(DateTime, nullable=True)
    created_at = mapped_column(DateTime, server_default=func.now())


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80), default="")
    description: Mapped[str] = mapped_column(String(255), default="")
    status: Mapped[str] = mapped_column(String(30), default="active")
    created_at = mapped_column(DateTime, server_default=func.now())


class UserRole(Base):
    __tablename__ = "user_roles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_accounts.id"), index=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"), index=True)
    status: Mapped[str] = mapped_column(String(30), default="active")
    created_at = mapped_column(DateTime, server_default=func.now())


class Permission(Base):
    __tablename__ = "permissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="")
    module: Mapped[str] = mapped_column(String(60), default="")
    description: Mapped[str] = mapped_column(String(255), default="")
    status: Mapped[str] = mapped_column(String(30), default="active")
    created_at = mapped_column(DateTime, server_default=func.now())


class RolePermission(Base):
    __tablename__ = "role_permissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"), index=True)
    permission_id: Mapped[int] = mapped_column(ForeignKey("permissions.id"), index=True)
    created_at = mapped_column(DateTime, server_default=func.now())


class Menu(Base):
    __tablename__ = "menus"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    parent_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(80), default="")
    menu_type: Mapped[str] = mapped_column(String(20), default="page")  # dir / page / button
    icon: Mapped[str] = mapped_column(String(60), default="")
    path: Mapped[str] = mapped_column(String(160), default="")
    permission_code: Mapped[str] = mapped_column(String(120), default="")
    order_no: Mapped[int] = mapped_column(Integer, default=0)
    visible: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(20), default="active")
    created_at = mapped_column(DateTime, server_default=func.now())


class RoleMenu(Base):
    __tablename__ = "role_menus"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"), index=True)
    menu_id: Mapped[int] = mapped_column(ForeignKey("menus.id"), index=True)
    created_at = mapped_column(DateTime, server_default=func.now())


class MerchantMember(Base):
    __tablename__ = "merchant_members"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    merchant_id: Mapped[int] = mapped_column(ForeignKey("merchants.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_accounts.id"), index=True)
    role: Mapped[str] = mapped_column(String(30), default="owner")
    status: Mapped[str] = mapped_column(String(30), default="active")
    created_at = mapped_column(DateTime, server_default=func.now())


class OperationAuditLog(Base):
    __tablename__ = "operation_audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    actor_user_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    actor_role: Mapped[str] = mapped_column(String(30), default="")
    action: Mapped[str] = mapped_column(String(80), index=True)
    target_type: Mapped[str] = mapped_column(String(60), index=True)
    target_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    detail_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at = mapped_column(DateTime, server_default=func.now())


class Favorite(Base):
    __tablename__ = "favorites"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    guest_id: Mapped[str] = mapped_column(String(64), index=True)
    target_type: Mapped[str] = mapped_column(String(40), index=True)
    target_id: Mapped[int] = mapped_column(Integer, index=True)
    note: Mapped[str] = mapped_column(String(255), default="")
    created_at = mapped_column(DateTime, server_default=func.now())


class Inquiry(Base):
    __tablename__ = "inquiries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), index=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"), nullable=True, index=True)
    merchant_id: Mapped[Optional[int]] = mapped_column(ForeignKey("merchants.id"), nullable=True, index=True)
    itinerary_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True)
    session_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True)
    guest_id: Mapped[str] = mapped_column(String(64), default="", index=True)
    visitor_name: Mapped[str] = mapped_column(String(80), default="")
    contact: Mapped[str] = mapped_column(String(120), default="")
    preferred_time: Mapped[str] = mapped_column(String(120), default="")
    people_count: Mapped[int] = mapped_column(Integer, default=1)
    message: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(30), default="submitted")
    created_at = mapped_column(DateTime, server_default=func.now())
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class SystemSetting(Base):
    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    key: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    value: Mapped[str] = mapped_column(Text, default="")
    label: Mapped[str] = mapped_column(String(120), default="")
    group: Mapped[str] = mapped_column(String(40), default="general")
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())




class CommunityPost(Base):
    __tablename__ = "community_posts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("user_accounts.id"), nullable=True, index=True)
    knowledge_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    author_name: Mapped[str] = mapped_column(String(80), default="")
    title: Mapped[str] = mapped_column(String(160), default="")
    excerpt: Mapped[str] = mapped_column(Text, default="")
    content: Mapped[str] = mapped_column(Text().with_variant(LONGTEXT(), "mysql"), default="")
    cover_image_url: Mapped[str] = mapped_column(String(500), default="")
    destination: Mapped[str] = mapped_column(String(120), default="")
    days: Mapped[int] = mapped_column(Integer, default=1)
    itinerary_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(20), default="draft", index=True)  # draft/published/withdrawn
    like_count: Mapped[int] = mapped_column(Integer, default=0)
    collect_count: Mapped[int] = mapped_column(Integer, default=0)
    comment_count: Mapped[int] = mapped_column(Integer, default=0)
    view_count: Mapped[int] = mapped_column(Integer, default=0, comment="阅读数（详情页打开次数）")
    created_at = mapped_column(DateTime, server_default=func.now())
    published_at: Mapped[Optional[str]] = mapped_column(DateTime, nullable=True)


class CommunityLike(Base):
    __tablename__ = "community_likes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("community_posts.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user_accounts.id"), index=True)
    created_at = mapped_column(DateTime, server_default=func.now())


class CommunityComment(Base):
    __tablename__ = "community_comments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("community_posts.id"), index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("user_accounts.id"), nullable=True, index=True)
    parent_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True, comment="回复的评论ID（为空表示直接评论帖子）")
    reply_to_name: Mapped[str] = mapped_column(String(80), default="", comment="被回复者的显示名称")
    author_name: Mapped[str] = mapped_column(String(80), default="")
    content: Mapped[str] = mapped_column(Text, default="")
    like_count: Mapped[int] = mapped_column(Integer, default=0, comment="评论点赞数")
    created_at = mapped_column(DateTime, server_default=func.now())


class CommunityCommentLike(Base):
    __tablename__ = "community_comment_likes"
    __table_args__ = {"mysql_engine": "InnoDB"}

    id: Mapped[int] = mapped_column(BIGINT_ID, primary_key=True, index=True)
    comment_id: Mapped[int] = mapped_column(BIGINT_ID, ForeignKey("community_comments.id"), index=True)
    user_id: Mapped[int] = mapped_column(BIGINT_ID, ForeignKey("user_accounts.id"), index=True)
    created_at = mapped_column(DateTime, server_default=func.now())
