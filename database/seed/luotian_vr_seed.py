#!/usr/bin/env python
"""罗田村 VR 云游数据初始化脚本（幂等，可重复执行）。

用法（在仓库根目录）：
    E:/Environment/Anaconda/envs/city/python.exe database/seed/luotian_vr_seed.py

脚本会：
1. 使用当前 DATABASE_URL（默认读取仓库根目录 .env）创建缺失的 VR 表；
2. 写入/补齐罗田村、4 个 VR 场景、7 个景点、场景热点与 3 篇有来源的文化资料；
3. 不删除其他村落、资源或历史数据；重复执行不会生成重复记录；
4. 已核实地图坐标只在有高德 POI 依据时写入，其余保持 NULL。
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.models import ScenicSpot, Village, VillageVrConfig, VrScene, VrSceneHotspot  # noqa: E402
from app.services.vr_seed_service import ensure_luotian_vr_seed  # noqa: E402


def main() -> int:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        result = ensure_luotian_vr_seed(db)
        db.commit()

        village = db.query(Village).filter(Village.name == "罗田村").first()
        config = (
            db.query(VillageVrConfig)
            .filter(VillageVrConfig.village_id == village.id)
            .first()
        )
        scenes = (
            db.query(VrScene)
            .filter(VrScene.village_id == village.id)
            .order_by(VrScene.sort_order)
            .all()
        )
        spots = (
            db.query(ScenicSpot)
            .filter(ScenicSpot.village_id == village.id)
            .order_by(ScenicSpot.sort_order)
            .all()
        )
        hotspot_total = (
            db.query(VrSceneHotspot)
            .filter(VrSceneHotspot.scene_id.in_([scene.id for scene in scenes] or [0]))
            .count()
        )

        print("罗田村 VR 数据初始化完成")
        print(f"  village_id = {village.id}  name = {village.name}")
        print(f"  vr_enabled = {config.vr_enabled}  default_scene_id = {config.default_scene_id}")
        print(f"  本次新建文化资料 = {result['new_culture_documents']}")
        print(f"  scenes = {len(scenes)}  spots = {len(spots)}  hotspots = {hotspot_total}")
        print("  已核实坐标：")
        for spot in spots:
            if spot.longitude is not None and spot.latitude is not None:
                print(
                    f"    - {spot.name}: {spot.longitude:.6f}, {spot.latitude:.6f} "
                    f"({spot.coordinate_system}, {spot.accuracy_level}, POI {spot.amap_poi_id or '-'})"
                )
        pending = [spot.name for spot in spots if spot.longitude is None or spot.latitude is None]
        if pending:
            print(f"  坐标待核实（保持 NULL）：{'、'.join(pending)}")
        return 0
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
