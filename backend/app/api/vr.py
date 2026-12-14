"""数字乡村 VR 云游公开读取接口。

只读，不修改数据。坐标字段严格区分：
- longitude / latitude：真实地图坐标（GCJ-02），未核实时为 null；
- position_x / position_y / position_z：Three.js 三维世界坐标；
- yaw / pitch：360° 全景球面视角。
"""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, selectinload

from app.api.villages import _region_display
from app.core.database import get_db
from app.models import ScenicSpot, Village, VillageVrConfig, VrScene, VrSceneHotspot
from app.schemas.common import VillageOut
from app.schemas.vr import VrConfigOut, VrHotspotOut, VrSceneOut, VrSpotOut, VrVillageOut

router = APIRouter(prefix="/vr", tags=["vr"])


def _get_village(db: Session, village_id: int) -> Village:
    village = db.get(Village, village_id)
    if not village:
        raise HTTPException(status_code=404, detail="village not found")
    return village


def _get_config(db: Session, village_id: int) -> VillageVrConfig:
    config = db.query(VillageVrConfig).filter(VillageVrConfig.village_id == village_id).first()
    if not config:
        raise HTTPException(status_code=404, detail="该村落尚未配置 VR 云游")
    return config


def _village_out(village: Village, vr_enabled: bool) -> dict:
    data = VillageOut.model_validate(village).model_dump()
    data["region_display"] = _region_display(village)
    data["vr_enabled"] = vr_enabled
    return data


def _query_scenes(db: Session, village_id: int) -> List[VrScene]:
    return (
        db.query(VrScene)
        .options(selectinload(VrScene.hotspots))
        .filter(VrScene.village_id == village_id)
        .order_by(VrScene.sort_order.asc(), VrScene.id.asc())
        .all()
    )


def _query_spots(db: Session, village_id: int, verified_only: bool = False) -> List[ScenicSpot]:
    query = db.query(ScenicSpot).filter(ScenicSpot.village_id == village_id)
    if verified_only:
        query = query.filter(ScenicSpot.longitude.isnot(None), ScenicSpot.latitude.isnot(None))
    return query.order_by(ScenicSpot.sort_order.asc(), ScenicSpot.id.asc()).all()


@router.get("/villages/{village_id}", response_model=VrVillageOut)
def get_village_vr(village_id: int, db: Session = Depends(get_db)):
    """一次性返回村落 VR 配置、全部场景（含热点）与景点，供 VR 页面首屏加载。"""
    village = _get_village(db, village_id)
    config = _get_config(db, village_id)
    if not config.vr_enabled:
        raise HTTPException(status_code=404, detail="该村落暂未开放 VR 云游")
    scenes = [scene for scene in _query_scenes(db, village_id) if scene.status == "active"]
    spots = _query_spots(db, village_id)
    return {
        "village": _village_out(village, True),
        "config": VrConfigOut.model_validate(config),
        "scenes": [VrSceneOut.model_validate(scene) for scene in scenes],
        "spots": [VrSpotOut.model_validate(spot) for spot in spots],
    }


@router.get("/villages/{village_id}/config", response_model=VrConfigOut)
def get_village_vr_config(village_id: int, db: Session = Depends(get_db)):
    """读取村落 VR 配置（含 vr_enabled，可用于管理端预览）。"""
    _get_village(db, village_id)
    return VrConfigOut.model_validate(_get_config(db, village_id))


@router.get("/villages/{village_id}/scenes", response_model=List[VrSceneOut])
def list_village_vr_scenes(
    village_id: int,
    include_draft: bool = Query(default=False, description="是否包含 draft/archived 场景"),
    db: Session = Depends(get_db),
):
    """查询该村落全部 VR 场景及热点。"""
    _get_village(db, village_id)
    _get_config(db, village_id)
    scenes = _query_scenes(db, village_id)
    if not include_draft:
        scenes = [scene for scene in scenes if scene.status == "active"]
    return [VrSceneOut.model_validate(scene) for scene in scenes]


@router.get("/villages/{village_id}/scenes/{scene_key}", response_model=VrSceneOut)
def get_village_vr_scene(village_id: int, scene_key: str, db: Session = Depends(get_db)):
    """按 scene_key 查询单个场景。"""
    _get_village(db, village_id)
    scene = (
        db.query(VrScene)
        .options(selectinload(VrScene.hotspots))
        .filter(VrScene.village_id == village_id, VrScene.scene_key == scene_key)
        .first()
    )
    if not scene:
        raise HTTPException(status_code=404, detail="scene not found")
    return VrSceneOut.model_validate(scene)


@router.get("/villages/{village_id}/spots", response_model=List[VrSpotOut])
def list_village_scenic_spots(
    village_id: int,
    verified_only: bool = Query(default=False, description="仅返回已核实经纬度的景点"),
    db: Session = Depends(get_db),
):
    """查询村落景点与建筑；未核实坐标的景点 longitude/latitude 返回 null。"""
    _get_village(db, village_id)
    return [VrSpotOut.model_validate(spot) for spot in _query_spots(db, village_id, verified_only)]


@router.get("/scenes/{scene_id}", response_model=VrSceneOut)
def get_vr_scene(scene_id: int, db: Session = Depends(get_db)):
    scene = (
        db.query(VrScene)
        .options(selectinload(VrScene.hotspots))
        .filter(VrScene.id == scene_id)
        .first()
    )
    if not scene:
        raise HTTPException(status_code=404, detail="scene not found")
    return VrSceneOut.model_validate(scene)


@router.get("/scenes/{scene_id}/hotspots", response_model=List[VrHotspotOut])
def list_vr_scene_hotspots(
    scene_id: int,
    hotspot_type: Optional[str] = Query(default=None, description="scene_nav / spot_info"),
    db: Session = Depends(get_db),
):
    scene = db.get(VrScene, scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="scene not found")
    query = db.query(VrSceneHotspot).filter(VrSceneHotspot.scene_id == scene_id)
    if hotspot_type:
        query = query.filter(VrSceneHotspot.hotspot_type == hotspot_type)
    hotspots = query.order_by(VrSceneHotspot.sort_order.asc(), VrSceneHotspot.id.asc()).all()
    return [VrHotspotOut.model_validate(hotspot) for hotspot in hotspots]
