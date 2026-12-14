import * as THREE from "three"
import type { VrHotspot, VrScene } from "@/lib/vr-api"
import { buildAerialScene } from "./aerial"
import { buildBeijingScene } from "./beijing-3d"
import { buildGroundScene } from "./ground"
import { buildHongcunScene } from "./hongcun-3d"
import { buildPanoramaScene } from "./panorama"
import { disposeObject3D } from "./helpers"
import type { BuiltScene, CameraSpec, EngineHotspot, HotspotAnchor, ProjectedHotspot } from "./types"

export interface VrEngineCallbacks {
  onProject: (items: ProjectedHotspot[]) => void
  onHotspotClick: (id: number) => void
  onReady: () => void
  onError: (message: string) => void
  onProgress?: (value: number) => void
}

const TWO_PI = Math.PI * 2

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function lerpAngle(current: number, target: number, t: number) {
  let diff = (target - current) % TWO_PI
  if (diff > Math.PI) diff -= TWO_PI
  if (diff < -Math.PI) diff += TWO_PI
  return current + diff * t
}

function sphericalToWorld(anchor: Extract<HotspotAnchor, { kind: "spherical" }>, radius = 80) {
  const yaw = THREE.MathUtils.degToRad(anchor.yaw)
  const pitch = THREE.MathUtils.degToRad(anchor.pitch)
  return new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch) * radius,
    Math.sin(pitch) * radius,
    -Math.cos(yaw) * Math.cos(pitch) * radius,
  )
}

function worldToSpherical(x: number, y: number, z: number) {
  const horizontal = Math.sqrt(x * x + z * z)
  return {
    yaw: THREE.MathUtils.radToDeg(Math.atan2(x, -z)),
    pitch: THREE.MathUtils.radToDeg(Math.atan2(y, horizontal || 0.0001)),
  }
}

function resolveAnchor(scene: VrScene, hotspot: VrHotspot): HotspotAnchor {
  const hasWorld =
    hotspot.position_x !== null && hotspot.position_y !== null && hotspot.position_z !== null
  const hasSpherical = hotspot.yaw !== null && hotspot.pitch !== null
  if (scene.render_mode === "panorama_360") {
    if (hasSpherical) {
      return { kind: "spherical", yaw: hotspot.yaw as number, pitch: hotspot.pitch as number }
    }
    if (hasWorld) {
      const converted = worldToSpherical(
        hotspot.position_x as number,
        hotspot.position_y as number,
        hotspot.position_z as number,
      )
      return { kind: "spherical", yaw: converted.yaw, pitch: converted.pitch }
    }
    return { kind: "spherical", yaw: 0, pitch: 0 }
  }
  if (hasWorld) {
    return {
      kind: "world",
      x: hotspot.position_x as number,
      y: hotspot.position_y as number,
      z: hotspot.position_z as number,
    }
  }
  if (hasSpherical) {
    return { kind: "spherical", yaw: hotspot.yaw as number, pitch: hotspot.pitch as number }
  }
  return { kind: "world", x: 0, y: 1, z: 0 }
}

/**
 * Three.js 渲染引擎（与 React 解耦）。
 * - 负责 renderer / camera / input / 热点投影 / 场景生命周期；
 * - 场景内容由 aerial / ground / panorama builder 提供；
 * - dispose() 会释放 geometry、material、texture、renderer 与事件监听。
 */
export class VrEngine {
  private container: HTMLElement
  private callbacks: VrEngineCallbacks
  private renderer: THREE.WebGLRenderer
  private canvas: HTMLCanvasElement
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private lastFrame = performance.now()
  private resizeObserver: ResizeObserver | null = null
  private intersectionObserver: IntersectionObserver | null = null
  private root: THREE.Group | null = null
  private built: BuiltScene | null = null
  private hotspots: EngineHotspot[] = []
  private animationFrame = 0
  private destroyed = false
  private loadToken = 0
  private intersecting = true
  private documentVisible = true

  private cameraSpec: CameraSpec = {
    mode: "firstPerson",
    position: [0, 1.7, 0],
    yaw: 0,
    pitch: 0,
  }
  private azimuth = 0
  private targetAzimuth = 0
  private polar = Math.PI / 3
  private targetPolar = Math.PI / 3
  private distance = 90
  private targetDistance = 90
  private yaw = 0
  private targetYaw = 0
  private pitch = 0
  private targetPitch = 0
  private fov = 62
  private targetFov = 62

  private pointers = new Map<number, { x: number; y: number }>()
  private primaryPointerId: number | null = null
  private lastX = 0
  private lastY = 0
  private downX = 0
  private downY = 0
  private moved = false
  private pinchDistance = 0

  constructor(container: HTMLElement, callbacks: VrEngineCallbacks) {
    this.container = container
    this.callbacks = callbacks
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.02
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap

    this.canvas = this.renderer.domElement
    this.canvas.style.display = "block"
    this.canvas.style.width = "100%"
    this.canvas.style.height = "100%"
    this.canvas.style.touchAction = "none"
    this.canvas.style.cursor = "grab"
    this.canvas.setAttribute("aria-label", "罗田村三维场景，可拖动环视、滚轮缩放")
    container.appendChild(this.canvas)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0xdfe7dc)
    this.scene.fog = new THREE.Fog(0xdfe7dc, 90, 260)
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1200)
    this.camera.rotation.order = "YXZ"

    this.attachEvents()
    this.observe()
    this.resize()
    this.animate()
  }

  async loadScene(sceneData: VrScene, hotspotRows: VrHotspot[]) {
    if (this.destroyed) return
    const token = ++this.loadToken
    const engineHotspots: EngineHotspot[] = hotspotRows.map((hotspot) => ({
      id: hotspot.id,
      label: hotspot.label,
      type: hotspot.hotspot_type,
      anchor: resolveAnchor(sceneData, hotspot),
    }))

    if (this.root) {
      this.scene.remove(this.root)
      disposeObject3D(this.root)
      this.root = null
    }
    this.built?.dispose?.()
    this.built = null
    this.hotspots = []

    try {
      let built: BuiltScene
      if (sceneData.render_mode === "panorama_360") {
        built = await buildPanoramaScene(sceneData, {
          onProgress: this.callbacks.onProgress,
          onError: this.callbacks.onError,
        })
      } else if (sceneData.scene_key.startsWith("beijing-")) {
        built = buildBeijingScene(sceneData.scene_key, engineHotspots)
      } else if (sceneData.scene_key.startsWith("hongcun-")) {
        built = buildHongcunScene(sceneData.scene_key, engineHotspots)
      } else if (sceneData.scene_type === "aerial") {
        built = buildAerialScene(engineHotspots)
      } else {
        built = buildGroundScene(sceneData.scene_key, engineHotspots)
      }

      if (this.destroyed || token !== this.loadToken) {
        disposeObject3D(built.root)
        built.dispose?.()
        return
      }

      this.hotspots = engineHotspots
      this.built = built
      this.root = built.root
      this.scene.add(built.root)

      if (sceneData.render_mode === "panorama_360") {
        this.scene.background = new THREE.Color(0x0b1511)
        this.scene.fog = null
      } else if (sceneData.scene_type === "aerial") {
        this.scene.background = new THREE.Color(0xdfe7dc)
        this.scene.fog = new THREE.Fog(0xdfe7dc, 110, 300)
      } else {
        this.scene.background = new THREE.Color(0xdde8dc)
        this.scene.fog = new THREE.Fog(0xdde8dc, 48, 170)
      }

      this.applyCamera(built.camera, sceneData)
      this.resize()
      this.callbacks.onReady()
    } catch (error) {
      this.callbacks.onError(error instanceof Error ? error.message : "三维场景构建失败")
    }
  }

  private applyCamera(spec: CameraSpec, sceneData: VrScene) {
    this.cameraSpec = spec
    const yawDeg = Number(sceneData.initial_yaw) || 0
    const pitchDeg = Number(sceneData.initial_pitch) || 0
    const portrait = window.matchMedia("(max-width: 767px)").matches
    if (spec.mode === "orbit") {
      this.targetAzimuth = THREE.MathUtils.degToRad(yawDeg)
      this.targetPolar = THREE.MathUtils.degToRad(clamp(90 - pitchDeg, 18, 82))
      this.targetDistance = spec.distance
      this.azimuth = this.targetAzimuth
      this.polar = this.targetPolar
      this.distance = this.targetDistance
      this.targetFov = portrait ? 58 : 48
      this.fov = this.targetFov
    } else {
      this.targetYaw = THREE.MathUtils.degToRad(yawDeg)
      this.targetPitch = THREE.MathUtils.degToRad(pitchDeg)
      this.yaw = this.targetYaw
      this.pitch = this.targetPitch
      this.targetFov =
        spec.mode === "panorama" ? (portrait ? 84 : 75) : portrait ? 78 : 62
      this.fov = this.targetFov
    }
    this.camera.fov = this.fov
    this.camera.updateProjectionMatrix()
  }

  private animate = () => {
    if (this.destroyed) return
    this.animationFrame = window.requestAnimationFrame(this.animate)
    const now = performance.now()
    const delta = Math.min((now - this.lastFrame) / 1000, 0.05)
    this.lastFrame = now
    const elapsed = now / 1000
    if (!this.intersecting || !this.documentVisible) return

    this.updateCamera(delta)
    this.updateMarkers(elapsed)
    this.built?.update?.(elapsed, delta)
    this.renderer.render(this.scene, this.camera)
    this.projectHotspots()
  }

  private updateCamera(delta: number) {
    const ease = 1 - Math.pow(0.001, delta)
    if (this.cameraSpec.mode === "orbit") {
      this.azimuth = lerpAngle(this.azimuth, this.targetAzimuth, ease)
      this.polar = THREE.MathUtils.lerp(this.polar, this.targetPolar, ease)
      this.distance = THREE.MathUtils.lerp(this.distance, this.targetDistance, ease)
      const [tx, ty, tz] = this.cameraSpec.target
      this.camera.position.set(
        tx + Math.sin(this.polar) * Math.sin(this.azimuth) * this.distance,
        ty + Math.cos(this.polar) * this.distance,
        tz + Math.sin(this.polar) * Math.cos(this.azimuth) * this.distance,
      )
      this.camera.lookAt(tx, ty, tz)
    } else {
      this.yaw = lerpAngle(this.yaw, this.targetYaw, ease)
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, ease)
      if (this.cameraSpec.mode === "panorama") {
        this.camera.position.set(0, 0, 0)
      } else {
        const [px, py, pz] = this.cameraSpec.position
        this.camera.position.set(px, py, pz)
      }
      this.camera.rotation.set(this.pitch, -this.yaw, 0, "YXZ")
      if (Math.abs(this.fov - this.targetFov) > 0.05) {
        this.fov = THREE.MathUtils.lerp(this.fov, this.targetFov, ease)
        this.camera.fov = this.fov
        this.camera.updateProjectionMatrix()
      }
    }
  }

  private updateMarkers(elapsed: number) {
    if (!this.built) return
    for (const marker of this.built.markers) {
      const bob = marker.userData.bob as THREE.Group | undefined
      if (!bob) continue
      const baseY = Number(bob.userData.baseY) || 0
      const phase = Number(bob.userData.phase) || 0
      bob.position.y = baseY + Math.sin(elapsed * 1.6 + phase) * 0.18
      bob.rotation.y = elapsed * 0.55 + phase
    }
  }

  private projectHotspots() {
    if (!this.built) return
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    if (!width || !height) return
    const cameraDirection = new THREE.Vector3()
    this.camera.getWorldDirection(cameraDirection)
    const projected: ProjectedHotspot[] = []
    const world = new THREE.Vector3()

    for (const hotspot of this.hotspots) {
      if (hotspot.anchor.kind === "world") {
        world.set(hotspot.anchor.x, hotspot.anchor.y, hotspot.anchor.z)
      } else {
        world.copy(sphericalToWorld(hotspot.anchor))
      }
      const toPoint = world.clone().sub(this.camera.position)
      const depth = toPoint.length()
      const inFront = toPoint.dot(cameraDirection) > 0
      const ndc = world.clone().project(this.camera)
      const x = (ndc.x * 0.5 + 0.5) * width
      const y = (-ndc.y * 0.5 + 0.5) * height
      const visible =
        inFront &&
        ndc.z > -1 &&
        ndc.z < 1 &&
        x > -60 &&
        x < width + 60 &&
        y > -60 &&
        y < height + 60
      projected.push({ id: hotspot.id, x, y, visible, depth })
    }
    this.callbacks.onProject(projected)
  }

  private raycast(clientX: number, clientY: number) {
    if (!this.built) return
    const rect = this.canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObjects(this.built.interactive, true)
    if (!hits.length) return
    let object: THREE.Object3D | null = hits[0].object
    while (object) {
      const id = object.userData.hotspotId
      if (typeof id === "number") {
        this.callbacks.onHotspotClick(id)
        return
      }
      object = object.parent
    }
  }

  private onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === "mouse") return
    this.canvas.setPointerCapture(event.pointerId)
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (this.pointers.size === 1) {
      this.primaryPointerId = event.pointerId
      this.lastX = event.clientX
      this.lastY = event.clientY
      this.downX = event.clientX
      this.downY = event.clientY
      this.moved = false
      this.canvas.style.cursor = "grabbing"
    } else if (this.pointers.size === 2) {
      this.pinchDistance = this.currentPinchDistance()
      this.moved = true
    }
  }

  private onPointerMove = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (this.pointers.size === 2) {
      const next = this.currentPinchDistance()
      const delta = next - this.pinchDistance
      this.pinchDistance = next
      if (this.cameraSpec.mode === "orbit") {
        this.targetDistance = clamp(this.targetDistance * (1 - delta * 0.004), 32, 175)
      } else {
        this.targetFov = clamp(this.targetFov - delta * 0.06, 38, 88)
      }
      return
    }

    if (event.pointerId !== this.primaryPointerId) return
    const dx = event.clientX - this.lastX
    const dy = event.clientY - this.lastY
    this.lastX = event.clientX
    this.lastY = event.clientY
    if (Math.abs(event.clientX - this.downX) + Math.abs(event.clientY - this.downY) > 4) {
      this.moved = true
    }
    if (this.cameraSpec.mode === "orbit") {
      this.targetAzimuth -= dx * 0.0055
      this.targetPolar = clamp(this.targetPolar + dy * 0.004, 0.2, 1.42)
    } else {
      this.targetYaw -= dx * 0.0042
      this.targetPitch = clamp(this.targetPitch + dy * 0.0034, -1.02, 1.02)
    }
  }

  private onPointerUp = (event: PointerEvent) => {
    const wasPrimary = event.pointerId === this.primaryPointerId
    this.pointers.delete(event.pointerId)
    if (this.pointers.size < 2) this.pinchDistance = 0
    if (wasPrimary) {
      this.primaryPointerId = null
      this.canvas.style.cursor = "grab"
      if (!this.moved && this.pointers.size === 0) {
        this.raycast(event.clientX, event.clientY)
      }
    }
  }

  private onPointerCancel = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId)
    if (event.pointerId === this.primaryPointerId) {
      this.primaryPointerId = null
      this.canvas.style.cursor = "grab"
    }
  }

  private currentPinchDistance() {
    const values = Array.from(this.pointers.values())
    if (values.length < 2) return 0
    return Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y)
  }

  private onWheel = (event: WheelEvent) => {
    event.preventDefault()
    if (this.cameraSpec.mode === "orbit") {
      this.targetDistance = clamp(this.targetDistance * Math.exp(event.deltaY * 0.0012), 32, 175)
    } else {
      this.targetFov = clamp(this.targetFov + event.deltaY * 0.03, 38, 88)
    }
  }

  private onContextMenu = (event: Event) => event.preventDefault()

  private onVisibilityChange = () => {
    this.documentVisible = document.visibilityState === "visible"
  }

  private attachEvents() {
    this.canvas.addEventListener("pointerdown", this.onPointerDown)
    this.canvas.addEventListener("pointermove", this.onPointerMove)
    this.canvas.addEventListener("pointerup", this.onPointerUp)
    this.canvas.addEventListener("pointercancel", this.onPointerCancel)
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false })
    this.canvas.addEventListener("contextmenu", this.onContextMenu)
    document.addEventListener("visibilitychange", this.onVisibilityChange)
  }

  private observe() {
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.container)
    if (typeof IntersectionObserver !== "undefined") {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          this.intersecting = entries.some((entry) => entry.isIntersecting)
        },
        { threshold: 0 },
      )
      this.intersectionObserver.observe(this.container)
    }
  }

  private resize() {
    if (this.destroyed) return
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  dispose() {
    if (this.destroyed) return
    this.destroyed = true
    window.cancelAnimationFrame(this.animationFrame)
    this.loadToken += 1
    this.canvas.removeEventListener("pointerdown", this.onPointerDown)
    this.canvas.removeEventListener("pointermove", this.onPointerMove)
    this.canvas.removeEventListener("pointerup", this.onPointerUp)
    this.canvas.removeEventListener("pointercancel", this.onPointerCancel)
    this.canvas.removeEventListener("wheel", this.onWheel)
    this.canvas.removeEventListener("contextmenu", this.onContextMenu)
    document.removeEventListener("visibilitychange", this.onVisibilityChange)
    this.resizeObserver?.disconnect()
    this.intersectionObserver?.disconnect()
    if (this.root) {
      this.scene.remove(this.root)
      disposeObject3D(this.root)
      this.root = null
    }
    this.built?.dispose?.()
    this.built = null
    this.scene.clear()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
    this.pointers.clear()
  }
}
