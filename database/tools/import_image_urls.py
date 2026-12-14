"""Import images from direct URLs (e.g. 小红书/小红书图床直链) into MinIO and attach to villages/resources.

小红书搜索接口需要签名头与登录 Cookie，无法在无头脚本里稳定调用；但它的图片直链
（sns-*.xhscdn.com 等）是可以直接下载的。本工具让你把搜到的图片 URL 批量导入：
下载 → 上传 MinIO → 写回 villages.cover_image_url / resources.cover_image_url。

用法：
  1) 编辑或生成一个映射文件 images.json：
     {
       "village:宏村": "https://sns-webpic-qc.xhscdn.com/...jpg",
       "resource:宏村:月沼": "https://sns-webpic-qc.xhscdn.com/...jpg"
     }
  2) E:/Environment/Anaconda/envs/city/python.exe database/tools/import_image_urls.py images.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.database import SessionLocal  # noqa: E402
from app.models import Resource, Village  # noqa: E402
from app.services.storage_service import StorageService  # noqa: E402

# 复用采集脚本的下载逻辑（含宽松 SSL 回退）
sys.path.insert(0, str(Path(__file__).resolve().parent))
from enrich_village_resources import _is_placeholder, download_image  # noqa: E402


def _attach(db, storage: StorageService, spec: str, url: str) -> str:
    """spec 形如 village:宏村 或 resource:宏村:月沼。返回结果说明。"""
    parts = spec.split(":")
    if parts[0] == "village" and len(parts) == 2:
        village = db.query(Village).filter(Village.name == parts[1]).first()
        if not village:
            return f"未找到村落 {parts[1]}"
        got = download_image(url)
        if not got:
            return f"下载失败 {url[:50]}"
        stored = storage.upload(got[0], filename=f"cover.{got[1]}", content_type=f"image/{got[1]}", prefix="covers/villages")
        if not stored:
            return "上传失败"
        village.cover_image_url = stored
        return f"村落 {parts[1]} 封面已更新"
    if parts[0] == "resource" and len(parts) == 3:
        village = db.query(Village).filter(Village.name == parts[1]).first()
        if not village:
            return f"未找到村落 {parts[1]}"
        resource = db.query(Resource).filter(Resource.village_id == village.id, Resource.name == parts[2]).first()
        if not resource:
            return f"未找到资源 {parts[1]}/{parts[2]}"
        got = download_image(url)
        if not got:
            return f"下载失败 {url[:50]}"
        stored = storage.upload(got[0], filename=f"cover.{got[1]}", content_type=f"image/{got[1]}", prefix=f"covers/resources/{village.id}")
        if not stored:
            return "上传失败"
        resource.cover_image_url = stored
        return f"资源 {parts[1]}/{parts[2]} 封面已更新"
    return f"无法解析的标识: {spec}"


def main():
    if len(sys.argv) < 2:
        print("用法: import_image_urls.py <images.json>")
        sys.exit(1)
    mapping = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    storage = StorageService()
    print("存储后端:", storage.active_backend())
    db = SessionLocal()
    try:
        for spec, url in mapping.items():
            print(" ", _attach(db, storage, spec, url))
        db.commit()
    finally:
        db.close()


if __name__ == "__main__":
    main()
