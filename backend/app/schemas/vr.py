"""VR 云游 API 响应模型。"""

from typing import List, Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import VillageOut


class VrSpotOut(BaseModel):
    id: int
    village_id: int
    resource_id: Optional[int] = None
    name: str
    category: str = "architecture"
    description: str = ""
    longitude: Optional[float] = None
    latitude: Optional[float] = None
    coordinate_system: str = "GCJ-02"
    accuracy_level: str = "unverified"
    amap_poi_id: str = ""
    heritage_level: str = ""
    source_url: str = ""
    verification_status: str = "pending"
    sort_order: int = 0

    model_config = {"from_attributes": True}


class VrHotspotOut(BaseModel):
    id: int
    scene_id: int
    hotspot_type: str = "spot_info"
    label: str
    yaw: Optional[float] = None
    pitch: Optional[float] = None
    position_x: Optional[float] = None
    position_y: Optional[float] = None
    position_z: Optional[float] = None
    target_scene_id: Optional[int] = None
    scenic_spot_id: Optional[int] = None
    description: str = ""
    sort_order: int = 0

    model_config = {"from_attributes": True}


class VrSceneOut(BaseModel):
    id: int
    village_id: int
    scene_key: str
    title: str
    scene_type: str = "ground"
    render_mode: str = "procedural_3d"
    category: str = "architecture"
    description: str = ""
    panorama_url: str = ""
    thumbnail_url: str = ""
    longitude: Optional[float] = None
    latitude: Optional[float] = None
    coordinate_system: str = "GCJ-02"
    initial_yaw: float = 0
    initial_pitch: float = 0
    sort_order: int = 0
    is_demo: bool = True
    status: str = "active"
    hotspots: List[VrHotspotOut] = Field(default_factory=list)

    @field_validator("hotspots", mode="before")
    @classmethod
    def normalize_missing_hotspots(cls, value: object) -> object:
        return [] if value is None else value

    model_config = {"from_attributes": True}


class VrConfigOut(BaseModel):
    id: int
    village_id: int
    vr_enabled: bool = False
    default_scene_id: Optional[int] = None
    longitude: Optional[float] = None
    latitude: Optional[float] = None
    coordinate_system: str = "GCJ-02"
    coordinate_accuracy: str = "unverified"
    coordinate_note: str = ""
    description: str = ""
    cover_image: str = ""
    data_source_url: str = ""

    model_config = {"from_attributes": True}


class VrVillageOut(BaseModel):
    village: VillageOut
    config: VrConfigOut
    scenes: List[VrSceneOut] = Field(default_factory=list)
    spots: List[VrSpotOut] = Field(default_factory=list)
