from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Itinerary(Base):
    __tablename__ = "itineraries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    session_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True)
    village_id: Mapped[int] = mapped_column(Integer, index=True)
    title: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(30), default="draft")
    request_json: Mapped[dict] = mapped_column(JSON, default=dict)
    score_json: Mapped[dict] = mapped_column(JSON, default=dict)
    map_url: Mapped[str] = mapped_column(String(500), default="")
    guide_text: Mapped[str] = mapped_column(Text, default="", comment="大模型生成的文字版旅行攻略正文")
    weather_json: Mapped[dict] = mapped_column(JSON, default=dict, comment="出行期间天气与建议（仅在用户指明日期时）")
    pinned: Mapped[bool] = mapped_column(Boolean, default=False, comment="是否置顶到个人中心")
    total_cost: Mapped[float] = mapped_column(Float, default=0)
    total_minutes: Mapped[int] = mapped_column(Integer, default=0)
    deleted_at = mapped_column(DateTime, nullable=True)
    created_at = mapped_column(DateTime, server_default=func.now())

    items = relationship("ItineraryItem", back_populates="itinerary", cascade="all, delete-orphan")


class ItineraryVersion(Base):
    __tablename__ = "itinerary_versions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    itinerary_id: Mapped[int] = mapped_column(ForeignKey("itineraries.id"), index=True)
    version_no: Mapped[int] = mapped_column(Integer, default=1)
    reason: Mapped[str] = mapped_column(String(255), default="")
    snapshot_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at = mapped_column(DateTime, server_default=func.now())


class MapExport(Base):
    __tablename__ = "map_exports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    itinerary_id: Mapped[int] = mapped_column(ForeignKey("itineraries.id"), index=True)
    version_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True)
    provider: Mapped[str] = mapped_column(String(40), default="amap")
    export_type: Mapped[str] = mapped_column(String(40), default="app_link")
    status: Mapped[str] = mapped_column(String(30), default="pending")
    url: Mapped[str] = mapped_column(String(500), default="")
    request_json: Mapped[dict] = mapped_column(JSON, default=dict)
    response_json: Mapped[dict] = mapped_column(JSON, default=dict)
    error_message: Mapped[str] = mapped_column(Text, default="")
    created_at = mapped_column(DateTime, server_default=func.now())


class ItineraryItem(Base):
    __tablename__ = "itinerary_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    itinerary_id: Mapped[int] = mapped_column(ForeignKey("itineraries.id"), index=True)
    resource_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True)
    day: Mapped[int] = mapped_column(Integer, default=1)
    order_no: Mapped[int] = mapped_column(Integer, default=1)
    place_name: Mapped[str] = mapped_column(String(160))
    longitude: Mapped[float] = mapped_column(Float, default=0)
    latitude: Mapped[float] = mapped_column(Float, default=0)
    arrival_time: Mapped[str] = mapped_column(String(20), default="")
    duration_minutes: Mapped[int] = mapped_column(Integer, default=45)
    estimated_cost: Mapped[float] = mapped_column(Float, default=0)
    reservation_status: Mapped[str] = mapped_column(String(40), default="not_required")
    verification_status: Mapped[str] = mapped_column(String(40), default="pending")
    reason: Mapped[str] = mapped_column(Text, default="")
    meta_json: Mapped[dict] = mapped_column(JSON, default=dict)

    itinerary = relationship("Itinerary", back_populates="items")

