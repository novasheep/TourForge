from sqlalchemy import JSON, DateTime, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class RoutePlan(Base):
    """路线规划结果缓存。

    按「作用域 + 点位指纹」缓存高德路线规划结果，避免每次打开页面都调用外部
    Web 服务；用户可主动刷新（force）重算。legs_json 保存相邻点位的距离/耗时/
    polyline 与起终点坐标，供前端绘制真实路线、展示交通耗时并生成导航链接。
    """

    __tablename__ = "route_plans"
    __table_args__ = {"comment": "路线规划结果缓存表"}

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scope_type: Mapped[str] = mapped_column(String(30), index=True, comment="作用域类型：itinerary/village")
    scope_id: Mapped[int] = mapped_column(Integer, index=True, comment="作用域ID（行程ID或村落ID）")
    day: Mapped[int] = mapped_column(Integer, default=0, comment="行程内的天（0 表示不区分）")
    mode: Mapped[str] = mapped_column(String(20), default="driving", comment="交通方式：driving/walking/transit")
    provider: Mapped[str] = mapped_column(String(30), default="amap", comment="路线服务商")
    fingerprint: Mapped[str] = mapped_column(String(64), default="", comment="点位+方式指纹，变化即失效")
    status: Mapped[str] = mapped_column(String(30), default="ok", comment="缓存状态：ok/partial_failed/failed")
    legs_json: Mapped[dict] = mapped_column(JSON, default=list, comment="相邻路段数组JSON")
    total_distance_meters: Mapped[int] = mapped_column(Integer, default=0)
    total_duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str] = mapped_column(Text, default="")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="创建时间")
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now(), comment="刷新时间")
