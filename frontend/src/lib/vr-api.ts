import { api } from "@/lib/api"
import type { Village } from "@/lib/user-api"

/** 景点坐标核验状态：verified=有公开 POI 依据；pending=坐标待核实。 */
export type VrSpotVerification = "verified" | "source_confirmed" | "pending"

export interface VrSpot {
  id: number
  village_id: number
  resource_id?: number | null
  name: string
  category: string
  description: string
  longitude: number | null
  latitude: number | null
  coordinate_system: string
  accuracy_level: string
  amap_poi_id: string
  heritage_level: string
  source_url: string
  verification_status: VrSpotVerification | string
  sort_order: number
}

export interface VrHotspot {
  id: number
  scene_id: number
  hotspot_type: "scene_nav" | "spot_info" | string
  label: string
  /** 全景球面坐标（度）。0=正北/-Z，90=正东/+X，顺时针递增。 */
  yaw: number | null
  pitch: number | null
  /** Three.js 三维世界坐标。与 yaw/pitch 互斥使用。 */
  position_x: number | null
  position_y: number | null
  position_z: number | null
  target_scene_id: number | null
  scenic_spot_id: number | null
  description: string
  sort_order: number
}

export type VrRenderMode = "procedural_3d" | "panorama_360"
export type VrSceneType = "aerial" | "ground"
export type VrSceneCategory = "aerial" | "architecture" | "environment"

export interface VrScene {
  id: number
  village_id: number
  scene_key: string
  title: string
  scene_type: VrSceneType | string
  render_mode: VrRenderMode | string
  category: VrSceneCategory | string
  description: string
  panorama_url: string
  thumbnail_url: string
  longitude: number | null
  latitude: number | null
  coordinate_system: string
  initial_yaw: number
  initial_pitch: number
  sort_order: number
  is_demo: boolean
  status: string
  hotspots: VrHotspot[]
}

export interface VrConfig {
  id: number
  village_id: number
  vr_enabled: boolean
  default_scene_id: number | null
  longitude: number | null
  latitude: number | null
  coordinate_system: string
  coordinate_accuracy: string
  coordinate_note: string
  description: string
  cover_image: string
  data_source_url: string
}

export interface VrVillagePayload {
  village: Village
  config: VrConfig
  scenes: VrScene[]
  spots: VrSpot[]
}

/** 一次性读取村落 VR 配置、场景（含热点）与景点。 */
export async function fetchVillageVr(villageId: number) {
  const { data } = await api.get<VrVillagePayload>(`/vr/villages/${villageId}`)
  return data
}

export async function fetchVillageVrScenes(villageId: number) {
  const { data } = await api.get<VrScene[]>(`/vr/villages/${villageId}/scenes`)
  return data
}

export async function fetchVrScene(villageId: number, sceneKey: string) {
  const { data } = await api.get<VrScene>(`/vr/villages/${villageId}/scenes/${sceneKey}`)
  return data
}

export async function fetchVrHotspots(sceneId: number, hotspotType?: string) {
  const { data } = await api.get<VrHotspot[]>(`/vr/scenes/${sceneId}/hotspots`, {
    params: hotspotType ? { hotspot_type: hotspotType } : undefined,
  })
  return data
}

export async function fetchVrSpots(villageId: number, verifiedOnly = false) {
  const { data } = await api.get<VrSpot[]>(`/vr/villages/${villageId}/spots`, {
    params: verifiedOnly ? { verified_only: true } : undefined,
  })
  return data
}
