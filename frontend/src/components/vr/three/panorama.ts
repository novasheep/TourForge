import * as THREE from "three"
import type { VrScene } from "@/lib/vr-api"
import type { BuiltScene } from "./types"

const TEST_PANORAMA_SIZE = { width: 2048, height: 1024 }

/**
 * 程序生成的全景引擎自检图。仅用于验证等距柱状投影/拖动/FOV/热点投影链路，
 * 画面上会明确标注“非罗田实景”，不得当作真实素材使用。
 */
function createTestPanoramaTexture() {
  const { width, height } = TEST_PANORAMA_SIZE
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("无法创建全景测试画布")

  // 先铺满底色，避免未绘制像素在全景球上显示为黑块。
  ctx.fillStyle = "#5d7d70"
  ctx.fillRect(0, 0, width, height)

  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.62)
  sky.addColorStop(0, "#6b9ab4")
  sky.addColorStop(0.55, "#b9d2d8")
  sky.addColorStop(1, "#efe8d4")
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height * 0.62)

  const sun = ctx.createRadialGradient(width * 0.68, height * 0.26, 8, width * 0.68, height * 0.26, 120)
  sun.addColorStop(0, "rgba(255,244,206,0.95)")
  sun.addColorStop(0.35, "rgba(255,232,170,0.45)")
  sun.addColorStop(1, "rgba(255,232,170,0)")
  ctx.fillStyle = sun
  ctx.fillRect(width * 0.5, 0, width * 0.4, height * 0.55)

  // 远山
  const mountainLayers = [
    { color: "#7e9a92", baseline: 0.62, amplitude: 70, step: 90, seed: 1 },
    { color: "#5d7d70", baseline: 0.65, amplitude: 110, step: 130, seed: 2 },
    { color: "#48685b", baseline: 0.69, amplitude: 80, step: 70, seed: 3 },
  ]
  mountainLayers.forEach((layer) => {
    ctx.beginPath()
    ctx.moveTo(0, height * layer.baseline)
    for (let x = 0; x <= width; x += layer.step) {
      const wave =
        Math.sin((x / width) * Math.PI * 2 * (3 + layer.seed)) * layer.amplitude * 0.5 +
        Math.sin((x / width) * Math.PI * 2 * (7 + layer.seed) + layer.seed) * layer.amplitude * 0.25
      ctx.lineTo(x, height * layer.baseline - Math.abs(wave))
    }
    ctx.lineTo(width, height)
    ctx.lineTo(0, height)
    ctx.closePath()
    ctx.fillStyle = layer.color
    ctx.fill()
  })

  // 地面与田块
  const ground = ctx.createLinearGradient(0, height * 0.66, 0, height)
  ground.addColorStop(0, "#7d9a5c")
  ground.addColorStop(1, "#4d6e42")
  ctx.fillStyle = ground
  ctx.fillRect(0, height * 0.66, width, height * 0.34)
  for (let index = 0; index < 20; index += 1) {
    const y = height * (0.69 + index * 0.015)
    ctx.strokeStyle = index % 2 === 0 ? "rgba(210,220,180,0.16)" : "rgba(40,64,36,0.18)"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y + 8)
    ctx.stroke()
  }

  // 方位刻度（0°=北，顺时针）
  const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  directions.forEach((label, index) => {
    const x = (((index / directions.length) + 0.5) % 1) * width
    ctx.strokeStyle = label.length === 1 ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.4)"
    ctx.lineWidth = label.length === 1 ? 4 : 2
    ctx.beginPath()
    ctx.moveTo(x, height * 0.44)
    ctx.lineTo(x, height * 0.58)
    ctx.stroke()
    ctx.fillStyle = "rgba(255,255,255,0.9)"
    ctx.font = `${label.length === 1 ? 46 : 30}px "Segoe UI", sans-serif`
    ctx.fillText(label, x, height * 0.4)
  })

  // 明确标注测试图
  ctx.fillStyle = "rgba(20,36,28,0.62)"
  ctx.fillRect(width * 0.24, height * 0.47, width * 0.52, height * 0.1)
  ctx.fillStyle = "#f5f1df"
  ctx.font = "600 40px 'Segoe UI', 'Microsoft YaHei', sans-serif"
  ctx.fillText("全景引擎自检 · 程序生成测试图", width / 2, height * 0.505)
  ctx.font = "26px 'Segoe UI', 'Microsoft YaHei', sans-serif"
  ctx.fillText("NOT A LUOTIAN PANORAMA · 仅用于验证 360° 播放引擎", width / 2, height * 0.545)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  return texture
}

function buildSphere(texture: THREE.Texture) {
  const geometry = new THREE.SphereGeometry(500, 64, 40)
  const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, toneMapped: false })
  const sphere = new THREE.Mesh(geometry, material)
  sphere.name = "panorama-sphere"
  // 对齐约定：等距柱状图水平中心对应 yaw=0（正北，-Z）。
  sphere.rotation.y = Math.PI / 2
  const root = new THREE.Group()
  root.add(sphere)
  return root
}

export interface PanoramaBuildOptions {
  onProgress?: (progress: number) => void
  onError?: (message: string) => void
}

/** 模式 B：真实 360° 全景播放器。没有 panorama_url 时使用自检图。 */
export function buildPanoramaScene(
  scene: VrScene,
  options: PanoramaBuildOptions = {},
): Promise<BuiltScene> {
  return new Promise((resolve) => {
    const finish = (texture: THREE.Texture) => {
      // 球体内侧观看时 UV 会水平镜像，翻转贴图保证招牌/文字方向正确。
      texture.wrapS = THREE.RepeatWrapping
      texture.wrapT = THREE.ClampToEdgeWrapping
      texture.repeat.x = -1
      texture.offset.x = 1
      texture.generateMipmaps = false
      texture.minFilter = THREE.LinearFilter
      const root = buildSphere(texture)
      resolve({
        root,
        markers: [],
        interactive: [],
        camera: {
          mode: "panorama",
          yaw: THREE.MathUtils.degToRad(scene.initial_yaw || 0),
          pitch: THREE.MathUtils.degToRad(scene.initial_pitch || 0),
        },
        dispose: () => {
          texture.dispose()
        },
      })
    }

    if (!scene.panorama_url) {
      options.onProgress?.(0.4)
      finish(createTestPanoramaTexture())
      options.onProgress?.(1)
      return
    }

    const loader = new THREE.TextureLoader()
    loader.load(
      scene.panorama_url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = 4
        options.onProgress?.(1)
        finish(texture)
      },
      (event) => {
        if (event.total > 0) options.onProgress?.(Math.min(0.95, event.loaded / event.total))
      },
      () => {
        options.onError?.("全景图加载失败，已切换为全景引擎自检图（非罗田实景）。")
        finish(createTestPanoramaTexture())
      },
    )
  })
}
