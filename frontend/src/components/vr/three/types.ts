import type * as THREE from "three"

export type HotspotAnchor =
  | { kind: "world"; x: number; y: number; z: number }
  | { kind: "spherical"; yaw: number; pitch: number }

export interface EngineHotspot {
  id: number
  label: string
  type: string
  anchor: HotspotAnchor
}

export interface ProjectedHotspot {
  id: number
  x: number
  y: number
  visible: boolean
  depth: number
}

export type CameraSpec =
  | {
      mode: "orbit"
      target: [number, number, number]
      distance: number
      azimuth: number
      polar: number
    }
  | {
      mode: "firstPerson"
      position: [number, number, number]
      yaw: number
      pitch: number
    }
  | { mode: "panorama"; yaw: number; pitch: number }

export interface BuiltScene {
  root: THREE.Group
  markers: THREE.Object3D[]
  interactive: THREE.Object3D[]
  camera: CameraSpec
  update?: (elapsed: number, delta: number) => void
  dispose?: () => void
}
