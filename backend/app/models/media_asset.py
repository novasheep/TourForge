from sqlalchemy import DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class MediaAsset(Base):
    """用户/管理员上传到对象存储（MinIO）的文件记录，供「资源管理」页浏览、预览、删除。

    owner_key 与业务归属键一致（user:{id} / merchant:{id} / admin），便于各角色只看到自己上传的文件。
    """

    __tablename__ = "media_assets"
    __table_args__ = {"comment": "对象存储上传文件记录表"}

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    owner_key: Mapped[str] = mapped_column(String(64), index=True, comment="归属键：user:{id}/merchant:{id}/admin")
    uploader_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True, comment="上传者用户ID")
    url: Mapped[str] = mapped_column(String(500), default="", comment="可访问URL")
    object_name: Mapped[str] = mapped_column(String(300), default="", comment="对象存储对象名")
    filename: Mapped[str] = mapped_column(String(200), default="", comment="原始文件名")
    content_type: Mapped[str] = mapped_column(String(80), default="", comment="MIME类型")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, comment="文件大小")
    scope: Mapped[str] = mapped_column(String(30), default="user", comment="范围：user/admin/merchant")
    created_at = mapped_column(DateTime, server_default=func.now(), comment="上传时间")
