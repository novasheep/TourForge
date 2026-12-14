"""Generate dashboard cover images and upload them through the configured storage backend.

Usage:
  python database/tools/upload_cover_images.py generate
  backend/.venv/Scripts/python.exe database/tools/upload_cover_images.py upload
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Iterable

from sqlalchemy import create_engine, text


ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
OUTPUT_DIR = ROOT / "data" / "generated-covers"
MANIFEST_PATH = OUTPUT_DIR / "manifest.json"


def _load_env() -> None:
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def _engine():
    _load_env()
    url = os.environ.get("DATABASE_URL", "sqlite:///./xiangjian_dev.db")
    return create_engine(url, future=True)


def _slug(text_value: str) -> str:
    value = re.sub(r"[^\w\u4e00-\u9fff-]+", "-", text_value.strip(), flags=re.UNICODE)
    return value.strip("-") or "cover"


def _rows() -> tuple[list[dict], list[dict]]:
    with _engine().connect() as conn:
        villages = [
            dict(row)
            for row in conn.execute(
                text(
                    """
                    SELECT id, name, village_type, province, city, district
                    FROM villages
                    ORDER BY id
                    """
                )
            ).mappings()
        ]
        resources = [
            dict(row)
            for row in conn.execute(
                text(
                    """
                    SELECT r.id, r.name, r.resource_type, v.name AS village_name, v.city
                    FROM resources r
                    LEFT JOIN villages v ON v.id = r.village_id
                    ORDER BY r.id
                    """
                )
            ).mappings()
        ]
    return villages, resources


def _font(size: int):
    from PIL import ImageFont

    for path in (
        Path("C:/Windows/Fonts/msyh.ttc"),
        Path("C:/Windows/Fonts/simhei.ttf"),
        Path("C:/Windows/Fonts/simsun.ttc"),
    ):
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def _wrap_text(draw, value: str, font, max_width: int) -> list[str]:
    lines: list[str] = []
    current = ""
    for ch in value:
        test = current + ch
        bbox = draw.textbbox((0, 0), test, font=font)
        if bbox[2] - bbox[0] > max_width and current:
            lines.append(current)
            current = ch
        else:
            current = test
    if current:
        lines.append(current)
    return lines[:2]


def _draw_cover(path: Path, title: str, subtitle: str, tag: str, palette: tuple[str, str, str]) -> None:
    from PIL import Image, ImageDraw

    width, height = 1200, 675
    base, accent, dark = palette
    image = Image.new("RGB", (width, height), base)
    draw = ImageDraw.Draw(image)

    for y in range(height):
        ratio = y / height
        shade = tuple(
            int(int(base[i : i + 2], 16) * (1 - ratio) + int(accent[i : i + 2], 16) * ratio)
            for i in (1, 3, 5)
        )
        draw.line([(0, y), (width, y)], fill=shade)

    draw.rectangle((0, 0, width, height), fill=(255, 255, 255, 36))
    draw.ellipse((width - 360, 70, width + 120, 550), fill=dark)
    draw.ellipse((-160, height - 280, 360, height + 150), fill=accent)
    draw.rounded_rectangle((72, 70, 250, 122), radius=26, fill=(255, 255, 255))
    draw.text((104, 82), tag, fill=dark, font=_font(24))

    title_font = _font(76)
    subtitle_font = _font(30)
    y = 260
    for line in _wrap_text(draw, title, title_font, 900):
        draw.text((78, y), line, fill=(255, 255, 255), font=title_font)
        y += 88
    draw.text((82, y + 18), subtitle or "乡见·共生文旅资源", fill=(255, 255, 255), font=subtitle_font)

    draw.line((82, height - 92, 360, height - 92), fill=(255, 255, 255), width=3)
    draw.text((82, height - 68), "Xiangjian Gongsheng 2.0", fill=(255, 255, 255), font=_font(22))
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, "PNG", optimize=True)


def generate() -> None:
    villages, resources = _rows()
    palettes = [
        ("#3f7d5c", "#86b97b", "#28543c"),
        ("#356d8f", "#72a9bd", "#214a63"),
        ("#7a5c3a", "#c7a36a", "#4e3824"),
        ("#6f6d4b", "#b7b47a", "#44442f"),
        ("#6f5f8f", "#a79ac6", "#483d62"),
    ]
    manifest: dict[str, list[dict]] = {"villages": [], "resources": []}
    for index, row in enumerate(villages):
        palette = palettes[index % len(palettes)]
        kind = "景区" if row.get("village_type") == "scenic" else "村落"
        subtitle = " · ".join([v for v in (row.get("province"), row.get("city"), row.get("district")) if v])
        path = OUTPUT_DIR / "villages" / f"{row['id']}-{_slug(row['name'])}.png"
        _draw_cover(path, row["name"], subtitle, kind, palette)
        manifest["villages"].append({"id": row["id"], "path": str(path.relative_to(ROOT)).replace("\\", "/")})

    for index, row in enumerate(resources):
        palette = palettes[(index + 2) % len(palettes)]
        subtitle = " · ".join([v for v in (row.get("village_name"), row.get("city")) if v])
        path = OUTPUT_DIR / "resources" / f"{row['id']}-{_slug(row['name'])}.png"
        _draw_cover(path, row["name"], subtitle, _resource_type_label(row.get("resource_type") or ""), palette)
        manifest["resources"].append({"id": row["id"], "path": str(path.relative_to(ROOT)).replace("\\", "/")})

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"generated {len(villages)} village covers and {len(resources)} resource covers")


def _resource_type_label(value: str) -> str:
    return {
        "culture": "历史文化",
        "nature": "自然景观",
        "heritage": "非遗文化",
        "food": "特色美食",
        "homestay": "乡村民宿",
        "workshop": "手作体验",
        "experience": "文化体验",
        "cafe": "咖啡茶饮",
    }.get(value, "文旅资源")


def _upload_many(items: Iterable[dict], table: str, column: str, prefix: str) -> int:
    sys.path.insert(0, str(BACKEND))
    from app.services.storage_service import StorageService

    service = StorageService()
    if service.active_backend() != "minio":
        raise RuntimeError("MinIO is not available; aborting to avoid writing fallback local URLs.")

    count = 0
    with _engine().begin() as conn:
        for item in items:
            path = ROOT / item["path"]
            if not path.exists():
                continue
            url = service.upload(path.read_bytes(), path.name, "image/png", prefix=prefix)
            if not url or not url.startswith("http"):
                raise RuntimeError(f"upload failed for {path}")
            conn.execute(
                text(f"UPDATE {table} SET {column} = :url WHERE id = :id"),
                {"url": url, "id": item["id"]},
            )
            count += 1
    return count


def upload() -> None:
    if not MANIFEST_PATH.exists():
        raise FileNotFoundError(f"missing manifest: {MANIFEST_PATH}")
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    villages = _upload_many(manifest.get("villages", []), "villages", "cover_image_url", "covers/villages")
    resources = _upload_many(manifest.get("resources", []), "resources", "cover_image_url", "covers/resources")
    print(f"uploaded {villages} village covers and {resources} resource covers to MinIO")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["generate", "upload"])
    args = parser.parse_args()
    if args.command == "generate":
        generate()
    else:
        upload()


if __name__ == "__main__":
    main()
