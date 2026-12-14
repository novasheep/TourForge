"""对象存储服务：优先用 MinIO，未配置或不可用时回退到本地文件存储。"""
import io
import uuid
from pathlib import Path
from typing import Optional

from app.core.config import get_settings

# 默认本地回退目录（backend/uploads，由 FastAPI 以 /uploads 静态目录对外提供服务）
DEFAULT_LOCAL_DIR = Path(__file__).resolve().parents[2] / "uploads"


def local_upload_dir() -> Path:
    """本地回退目录，可通过 STORAGE_LOCAL_DIR 配置为项目内任意目录。"""
    settings = get_settings()
    if settings.storage_local_dir:
        path = Path(settings.storage_local_dir)
        if not path.is_absolute():
            path = Path(__file__).resolve().parents[2] / path
        return path
    return DEFAULT_LOCAL_DIR


class StorageService:
    def __init__(self):
        self.settings = get_settings()
        self.local_dir = local_upload_dir()
        self._client = None
        self._minio_checked = False

    def _get_client(self):
        if self._minio_checked:
            return self._client
        self._minio_checked = True
        if not self.settings.minio_endpoint:
            return None
        try:
            from minio import Minio

            client = Minio(
                self.settings.minio_endpoint,
                access_key=self.settings.minio_access_key,
                secret_key=self.settings.minio_secret_key,
                secure=self.settings.minio_endpoint.startswith("https"),
            )
            if not client.bucket_exists(self.settings.minio_bucket):
                client.make_bucket(self.settings.minio_bucket)
            # 公共只读策略，便于前端 <img> 直接引用对象 URL
            try:
                import json

                policy = {
                    "Version": "2012-10-17",
                    "Statement": [
                        {
                            "Effect": "Allow",
                            "Principal": {"AWS": ["*"]},
                            "Action": ["s3:GetObject"],
                            "Resource": [f"arn:aws:s3:::{self.settings.minio_bucket}/*"],
                        }
                    ],
                }
                client.set_bucket_policy(self.settings.minio_bucket, json.dumps(policy))
            except Exception:
                pass  # 策略设置失败不影响上传，仅影响匿名读取
            self._client = client
        except Exception:
            self._client = None
        return self._client

    def active_backend(self) -> str:
        """当前实际生效的存储后端：minio（可连通）或 local。"""
        return "minio" if self._get_client() else "local"

    def upload(self, data: bytes, filename: str, content_type: str = "image/jpeg", prefix: str = "images") -> Optional[str]:
        """上传文件，返回可访问 URL。MinIO 可用时走 MinIO，否则存本地并返回 /uploads 路径。"""
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "jpg"
        object_name = f"{prefix}/{uuid.uuid4().hex}.{ext}"

        client = self._get_client()
        if client:
            try:
                client.put_object(
                    self.settings.minio_bucket,
                    object_name,
                    io.BytesIO(data),
                    length=len(data),
                    content_type=content_type,
                )
                base = (self.settings.minio_public_url or f"http://{self.settings.minio_endpoint}").rstrip("/")
                return f"{base}/{self.settings.minio_bucket}/{object_name}"
            except Exception:
                pass  # 回退到本地

        try:
            target = self.local_dir / object_name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            return f"/uploads/{object_name}"
        except Exception:
            return None

    def remove(self, url: str) -> bool:
        """删除对象存储中的文件（MinIO 或本地），返回是否成功。"""
        if not url:
            return False
        client = self._get_client()
        if client:
            try:
                base = (self.settings.minio_public_url or f"http://{self.settings.minio_endpoint}").rstrip("/")
                prefix = f"{base}/{self.settings.minio_bucket}/"
                if url.startswith(prefix):
                    object_name = url[len(prefix):]
                    client.remove_object(self.settings.minio_bucket, object_name)
                    return True
            except Exception:
                pass
        if url.startswith("/uploads/"):
            try:
                target = self.local_dir / url[len("/uploads/"):]
                if target.exists():
                    target.unlink()
                    return True
            except Exception:
                pass
        return False

    def object_name_from_url(self, url: str) -> str:
        """从可访问 URL 反推对象名（object_name），非本存储返回空串。"""
        if not url:
            return ""
        client = self._get_client()
        if client:
            base = (self.settings.minio_public_url or f"http://{self.settings.minio_endpoint}").rstrip("/")
            prefix = f"{base}/{self.settings.minio_bucket}/"
            if url.startswith(prefix):
                return url[len(prefix):]
        if url.startswith("/uploads/"):
            return url[len("/uploads/"):]
        return ""
