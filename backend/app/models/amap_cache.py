from sqlalchemy import DateTime, Integer, String, func
from sqlalchemy import JSON
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AmapCache(Base):
    """高德 Web 服务结果的持久缓存（地理编码/逆地理/POI/天气等）。

    命中的调用不再请求高德 API；坐标类结果长期有效，天气类按 TTL 过期。
    """

    __tablename__ = "amap_cache"
    __table_args__ = {"comment": "高德 Web 服务结果缓存表"}

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    key: Mapped[str] = mapped_column(String(160), unique=True, index=True, comment="操作+参数的哈希")
    value: Mapped[dict] = mapped_column(JSON, default=dict, comment="缓存的结果")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="写入时间")
