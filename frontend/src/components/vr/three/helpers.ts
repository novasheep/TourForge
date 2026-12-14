import * as THREE from "three"
import type { EngineHotspot } from "./types"

/** 确定性伪随机，保证每次进入场景的村落布局一致。 */
export function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function textureFromCanvas(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("无法创建纹理画布")
  draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function plasterTexture() {
  return textureFromCanvas(256, 256, (ctx) => {
    const rng = mulberry32(11)
    ctx.fillStyle = "#f1eee4"
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 420; i += 1) {
      const gray = 205 + Math.floor(rng() * 40)
      ctx.fillStyle = `rgba(${gray},${gray - 4},${gray - 14},${0.12 + rng() * 0.18})`
      ctx.fillRect(rng() * 256, rng() * 256, 1 + rng() * 4, 1 + rng() * 4)
    }
    for (let i = 0; i < 8; i += 1) {
      ctx.strokeStyle = `rgba(150,146,132,${0.06 + rng() * 0.08})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(rng() * 256, rng() * 256)
      ctx.lineTo(rng() * 256, rng() * 256)
      ctx.stroke()
    }
  })
}

function roofTileTexture() {
  return textureFromCanvas(256, 256, (ctx) => {
    ctx.fillStyle = "#565b57"
    ctx.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 18) {
      ctx.fillStyle = y % 36 === 0 ? "#3f4441" : "#616762"
      ctx.fillRect(0, y, 256, 8)
      ctx.fillStyle = "rgba(20,24,22,0.28)"
      ctx.fillRect(0, y + 8, 256, 2)
    }
    for (let x = 0; x < 256; x += 22) {
      ctx.fillStyle = "rgba(28,32,30,0.18)"
      ctx.fillRect(x, 0, 2, 256)
    }
  })
}

function stoneTexture() {
  return textureFromCanvas(256, 256, (ctx) => {
    const rng = mulberry32(23)
    ctx.fillStyle = "#a9a89d"
    ctx.fillRect(0, 0, 256, 256)
    ctx.strokeStyle = "rgba(72,76,70,0.45)"
    ctx.lineWidth = 2
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(256, y)
      ctx.stroke()
      const offset = (y / 32) % 2 === 0 ? 0 : 24
      for (let x = offset; x < 256; x += 48) {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x, y + 32)
        ctx.stroke()
      }
    }
    for (let i = 0; i < 160; i += 1) {
      const shade = 120 + Math.floor(rng() * 70)
      ctx.fillStyle = `rgba(${shade},${shade},${shade - 8},0.16)`
      ctx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 5, 2 + rng() * 3)
    }
  })
}

function fieldTexture() {
  return textureFromCanvas(256, 256, (ctx) => {
    ctx.fillStyle = "#7f9a5c"
    ctx.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 22) {
      ctx.fillStyle = y % 44 === 0 ? "#8fa968" : "#728c52"
      ctx.fillRect(0, y, 256, 12)
      ctx.fillStyle = "rgba(52,70,38,0.22)"
      ctx.fillRect(0, y + 12, 256, 2)
    }
  })
}

function woodTexture() {
  return textureFromCanvas(256, 256, (ctx) => {
    ctx.fillStyle = "#7a5638"
    ctx.fillRect(0, 0, 256, 256)
    for (let x = 0; x < 256; x += 12) {
      ctx.fillStyle = x % 24 === 0 ? "rgba(52,32,18,0.22)" : "rgba(116,82,52,0.3)"
      ctx.fillRect(x, 0, 3, 256)
    }
  })
}

function waterTexture() {
  return textureFromCanvas(256, 256, (ctx) => {
    const gradient = ctx.createRadialGradient(128, 128, 10, 128, 128, 170)
    gradient.addColorStop(0, "#8fbab0")
    gradient.addColorStop(0.65, "#5f9188")
    gradient.addColorStop(1, "#47756e")
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 256, 256)
  })
}

export interface SceneAssets {
  wall: THREE.MeshStandardMaterial
  wallShade: THREE.MeshStandardMaterial
  roof: THREE.MeshStandardMaterial
  roofDark: THREE.MeshStandardMaterial
  stone: THREE.MeshStandardMaterial
  stoneDark: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  woodDark: THREE.MeshStandardMaterial
  field: THREE.MeshStandardMaterial
  grass: THREE.MeshStandardMaterial
  water: THREE.MeshStandardMaterial
  foliage: THREE.MeshStandardMaterial[]
  trunk: THREE.MeshStandardMaterial
  lantern: THREE.MeshStandardMaterial
  bronze: THREE.MeshStandardMaterial
  markerNav: THREE.MeshStandardMaterial
  markerInfo: THREE.MeshStandardMaterial
  markerBeam: THREE.MeshBasicMaterial
  white: THREE.MeshStandardMaterial
  darkOpening: THREE.MeshBasicMaterial
}

/** 每个场景独立创建材质，便于整树 dispose。 */
export function createSceneAssets(): SceneAssets {
  const plaster = plasterTexture()
  const roofTiles = roofTileTexture()
  const stone = stoneTexture()
  const field = fieldTexture()
  const wood = woodTexture()
  const water = waterTexture()

  const wall = new THREE.MeshStandardMaterial({ map: plaster, color: 0xffffff, roughness: 0.96 })
  const wallShade = new THREE.MeshStandardMaterial({ map: plaster, color: 0xdcd9ce, roughness: 0.98 })
  const roof = new THREE.MeshStandardMaterial({ map: roofTiles, color: 0xffffff, roughness: 0.9 })
  const roofDark = new THREE.MeshStandardMaterial({ color: 0x333936, roughness: 0.92 })
  const stoneMat = new THREE.MeshStandardMaterial({ map: stone, color: 0xffffff, roughness: 0.95 })
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x74786f, roughness: 0.95 })

  return {
    wall,
    wallShade,
    roof,
    roofDark,
    stone: stoneMat,
    stoneDark,
    wood: new THREE.MeshStandardMaterial({ map: wood, color: 0xffffff, roughness: 0.88 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.9 }),
    field: new THREE.MeshStandardMaterial({ map: field, color: 0xffffff, roughness: 1 }),
    grass: new THREE.MeshStandardMaterial({ color: 0x7e9a62, roughness: 1 }),
    water: new THREE.MeshStandardMaterial({
      map: water,
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.08,
      transparent: true,
      opacity: 0.92,
    }),
    foliage: [
      new THREE.MeshStandardMaterial({ color: 0x4e7a45, roughness: 0.95 }),
      new THREE.MeshStandardMaterial({ color: 0x628f50, roughness: 0.95 }),
      new THREE.MeshStandardMaterial({ color: 0x3d6439, roughness: 0.95 }),
    ],
    trunk: new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 1 }),
    lantern: new THREE.MeshStandardMaterial({
      color: 0xb73a2e,
      emissive: 0x8a1d15,
      emissiveIntensity: 0.55,
      roughness: 0.7,
    }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x8b7a4a, metalness: 0.55, roughness: 0.45 }),
    markerNav: new THREE.MeshStandardMaterial({
      color: 0xb9efd2,
      emissive: 0x2e6b52,
      emissiveIntensity: 1.3,
      transparent: true,
      opacity: 0.95,
    }),
    markerInfo: new THREE.MeshStandardMaterial({
      color: 0xf3dfae,
      emissive: 0xa8792b,
      emissiveIntensity: 0.8,
      transparent: true,
      opacity: 0.95,
    }),
    markerBeam: new THREE.MeshBasicMaterial({
      color: 0x8fd0ad,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
    white: new THREE.MeshStandardMaterial({ color: 0xf7f5ed, roughness: 0.95 }),
    darkOpening: new THREE.MeshBasicMaterial({ color: 0x241f1a }),
  }
}

export function createSkyDome(radius = 460) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color("#8db6c6") },
      bottomColor: { value: new THREE.Color("#eef1e4") },
      offset: { value: 20 },
      exponent: { value: 0.9 },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform float offset;
      uniform float exponent;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
        float t = pow(max(h, 0.0), exponent);
        gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
      }
    `,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 18), material)
  sky.name = "sky"
  return sky
}

/** 双坡屋顶：屋脊沿 X 轴，前后两坡下降。 */
export function createGableRoof(width: number, depth: number, roofHeight: number, material: THREE.Material) {
  const group = new THREE.Group()
  const slope = Math.sqrt((depth / 2) ** 2 + roofHeight ** 2)
  const angle = Math.atan2(roofHeight, depth / 2)
  for (const direction of [1, -1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(width + 0.7, 0.14, slope), material)
    slab.position.set(0, roofHeight / 2, (direction * depth) / 4)
    slab.rotation.x = direction * angle
    slab.castShadow = true
    slab.receiveShadow = true
    group.add(slab)
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.85, 0.16, 0.18), material)
  ridge.position.y = roofHeight
  ridge.castShadow = true
  group.add(ridge)
  return group
}

function addGableEnds(
  group: THREE.Group,
  width: number,
  depth: number,
  roofHeight: number,
  material: THREE.Material,
  baseY = 0,
) {
  const shape = new THREE.Shape()
  shape.moveTo(-depth / 2, 0)
  shape.lineTo(depth / 2, 0)
  shape.lineTo(0, roofHeight)
  shape.closePath()
  const geometry = new THREE.ShapeGeometry(shape)
  for (const direction of [1, -1]) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.rotation.y = direction * (Math.PI / 2)
    mesh.position.x = (direction * width) / 2
    mesh.position.y = baseY
    group.add(mesh)
  }
}

export interface HouseOptions {
  width: number
  depth: number
  height: number
  roofHeight?: number
  doorSide?: "front" | "back"
  horseHead?: boolean
  lanterns?: boolean
  shop?: boolean
  wallMaterial?: THREE.Material
}

export function createHouse(assets: SceneAssets, options: HouseOptions) {
  const {
    width,
    depth,
    height,
    roofHeight = Math.min(2.6, Math.max(1.4, depth * 0.42)),
    doorSide = "front",
    horseHead = true,
    lanterns = false,
    shop = false,
    wallMaterial = assets.wall,
  } = options
  const group = new THREE.Group()

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMaterial)
  body.position.y = height / 2
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.35, depth + 0.3), assets.stoneDark)
  plinth.position.y = 0.18
  plinth.receiveShadow = true
  group.add(plinth)

  const eaves = new THREE.Mesh(new THREE.BoxGeometry(width + 1.1, 0.12, depth + 1.1), assets.roofDark)
  eaves.position.y = height + 0.02
  eaves.castShadow = true
  group.add(eaves)

  const roof = createGableRoof(width, depth, roofHeight, assets.roof)
  roof.position.y = height + 0.06
  group.add(roof)
  addGableEnds(group, width, depth, roofHeight, wallMaterial, height + 0.06)

  if (horseHead) {
    for (const direction of [1, -1]) {
      for (let step = 0; step < 3; step += 1) {
        const stepDepth = depth * (1 - step * 0.2)
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.24, roofHeight * 0.42, stepDepth), assets.wall)
        wall.position.set(
          direction * (width / 2 + 0.12),
          height + roofHeight * (0.18 + step * 0.23),
          0,
        )
        wall.castShadow = true
        group.add(wall)
      }
    }
  }

  const face = doorSide === "front" ? 1 : -1
  const faceZ = (face * depth) / 2
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.35, 0.16), assets.stoneDark)
  doorFrame.position.set(0, 1.18, faceZ + face * 0.05)
  group.add(doorFrame)
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.05, 0.12), assets.woodDark)
  door.position.set(0, 1.05, faceZ + face * 0.13)
  group.add(door)

  for (const side of [-1, 1]) {
    const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.78, 0.08), assets.darkOpening)
    windowMesh.position.set(side * width * 0.28, height * 0.62, faceZ + face * 0.06)
    group.add(windowMesh)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.94, 0.06), assets.woodDark)
    frame.position.set(side * width * 0.28, height * 0.62, faceZ + face * 0.04)
    group.add(frame)
  }

  if (shop) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(width * 0.62, 0.56, 0.12), assets.woodDark)
    board.position.set(0, height * 0.82, faceZ + face * 0.1)
    group.add(board)
  }

  if (lanterns) {
    for (const side of [-1, 1]) {
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.38, 8), assets.lantern)
      lantern.position.set(side * width * 0.36, height * 0.78, faceZ + face * 0.28)
      group.add(lantern)
    }
  }

  return group
}

export function createTree(assets: SceneAssets, scale = 1) {
  const group = new THREE.Group()
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22 * scale, 0.34 * scale, 2.4 * scale, 7),
    assets.trunk,
  )
  trunk.position.y = 1.2 * scale
  trunk.castShadow = true
  group.add(trunk)
  const offsets: [number, number, number, number][] = [
    [0, 3.1, 0, 1.55],
    [0.9, 2.7, 0.3, 1.1],
    [-0.8, 2.8, -0.4, 1.2],
    [0.2, 3.8, -0.6, 1.0],
  ]
  offsets.forEach(([x, y, z, radius], index) => {
    const canopy = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius * scale, 1),
      assets.foliage[index % assets.foliage.length],
    )
    canopy.position.set(x * scale, y * scale, z * scale)
    canopy.castShadow = true
    group.add(canopy)
  })
  return group
}

export function createAncientCamphor(assets: SceneAssets, scale = 1) {
  const group = new THREE.Group()
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7 * scale, 1.15 * scale, 6 * scale, 9),
    assets.trunk,
  )
  trunk.position.y = 3 * scale
  trunk.castShadow = true
  group.add(trunk)
  const canopyPositions: [number, number, number, number][] = [
    [0, 8.4, 0, 4.6],
    [3.4, 7.2, 1.2, 3.4],
    [-3.2, 7.4, -1.0, 3.6],
    [1.4, 6.4, -3.0, 3.0],
    [-1.6, 9.6, 1.8, 2.8],
    [3.0, 9.2, -2.0, 2.6],
  ]
  canopyPositions.forEach(([x, y, z, radius], index) => {
    const canopy = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius * scale, 1),
      assets.foliage[index % assets.foliage.length],
    )
    canopy.position.set(x * scale, y * scale, z * scale)
    canopy.castShadow = true
    group.add(canopy)
  })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4 * scale, 0.14 * scale, 8, 28), assets.stoneDark)
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.1
  group.add(ring)
  return group
}

export function createWatchtower(assets: SceneAssets) {
  const group = new THREE.Group()

  const base = new THREE.Mesh(new THREE.BoxGeometry(6.4, 5.2, 6.4), assets.stone)
  base.position.y = 2.6
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  const opening = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.1, 0.12), assets.darkOpening)
  opening.position.set(0, 1.55, 3.23)
  group.add(opening)
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 0.5), assets.stoneDark)
  lintel.position.set(0, 3.35, 3.2)
  group.add(lintel)

  const balcony = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 6.2), assets.woodDark)
  balcony.position.y = 5.35
  balcony.castShadow = true
  group.add(balcony)

  const upper = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.6, 4.8), assets.wood)
  upper.position.y = 7.3
  upper.castShadow = true
  group.add(upper)

  for (const side of [-1, 1]) {
    for (let index = 0; index < 4; index += 1) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.14), assets.woodDark)
      post.position.set(side * 3.35, 5.95, -2.4 + index * 1.6)
      group.add(post)
    }
  }

  const roof = createGableRoof(6.8, 5.8, 2.4, assets.roof)
  roof.position.y = 9.1
  group.add(roof)
  addGableEnds(group, 6.8, 5.8, 2.4, assets.wall, 9.1)

  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 0.9, 12), assets.bronze)
  bell.position.set(0, 8.1, 2.2)
  group.add(bell)

  return group
}

export function createPlaqueTexture(text: string, width = 512, height = 160) {
  return textureFromCanvas(width, height, (ctx) => {
    ctx.fillStyle = "#2e2a22"
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = "#c4a45e"
    ctx.lineWidth = 8
    ctx.strokeRect(10, 10, width - 20, height - 20)
    ctx.strokeStyle = "rgba(196,164,94,0.45)"
    ctx.lineWidth = 2
    ctx.strokeRect(22, 22, width - 44, height - 44)
    ctx.fillStyle = "#f0dfae"
    ctx.font = `600 ${Math.floor(height * 0.48)}px "Songti SC", "SimSun", serif`
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(text, width / 2, height / 2 + 2)
  })
}

export function createPlaque(text: string, width: number, height: number) {
  const texture = createPlaqueTexture(text)
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide })
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
}

export function createHotspotMarker(hotspot: EngineHotspot, assets: SceneAssets, scale = 1) {
  if (hotspot.anchor.kind !== "world") return null
  const { x, y, z } = hotspot.anchor
  const isNav = hotspot.type === "scene_nav"
  const marker = new THREE.Group()
  marker.position.set(x, 0, z)
  marker.userData.hotspotId = hotspot.id

  const groundRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.85 * scale, 0.06 * scale, 8, 32),
    isNav ? assets.markerNav : assets.markerInfo,
  )
  groundRing.rotation.x = Math.PI / 2
  groundRing.position.y = 0.12
  marker.add(groundRing)

  const beamHeight = Math.max(0.8, y - 0.5)
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035 * scale, 0.035 * scale, beamHeight, 6),
    assets.markerBeam,
  )
  beam.position.y = beamHeight / 2 + 0.2
  marker.add(beam)

  const bob = new THREE.Group()
  bob.position.y = y
  const diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.48 * scale, 0),
    isNav ? assets.markerNav : assets.markerInfo,
  )
  diamond.castShadow = false
  bob.add(diamond)
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.7 * scale, 0.035 * scale, 6, 28),
    isNav ? assets.markerNav : assets.markerInfo,
  )
  halo.rotation.x = Math.PI / 2
  bob.add(halo)
  bob.userData.baseY = y
  bob.userData.phase = (hotspot.id % 7) * 0.9
  marker.add(bob)
  marker.userData.bob = bob

  return marker
}

export function createCloud(assets: SceneAssets, x: number, y: number, z: number, scale = 1) {
  const group = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    roughness: 1,
  })
  const positions: [number, number, number, number][] = [
    [0, 0, 0, 3.4],
    [3.2, 0.3, 0.6, 2.6],
    [-3.0, 0.1, -0.4, 2.4],
  ]
  positions.forEach(([px, py, pz, radius]) => {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * scale, 1), material)
    puff.position.set(px * scale, py * scale, pz * scale)
    group.add(puff)
  })
  group.position.set(x, y, z)
  return group
}

export function createLights(options: { aerial?: boolean } = {}) {
  const group = new THREE.Group()
  const hemi = new THREE.HemisphereLight(0xe8f3ff, 0x4e6442, options.aerial ? 1.15 : 0.95)
  group.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff1d6, options.aerial ? 2.1 : 1.9)
  sun.position.set(58, 92, 46)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 260
  const extent = options.aerial ? 95 : 48
  sun.shadow.camera.left = -extent
  sun.shadow.camera.right = extent
  sun.shadow.camera.top = extent
  sun.shadow.camera.bottom = -extent
  sun.shadow.bias = -0.0005
  group.add(sun)
  const fill = new THREE.DirectionalLight(0xbfd8e8, 0.45)
  fill.position.set(-40, 30, -30)
  group.add(fill)
  return group
}

export function createHillRing(assets: SceneAssets, radius = 120) {
  const group = new THREE.Group()
  const rng = mulberry32(7)
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * Math.PI * 2
    const distance = radius + rng() * 30
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(1, 14, 10),
      assets.foliage[index % assets.foliage.length],
    )
    hill.scale.set(26 + rng() * 26, 9 + rng() * 8, 22 + rng() * 18)
    hill.position.set(Math.cos(angle) * distance, -1.5, Math.sin(angle) * distance)
    group.add(hill)
  }
  return group
}

export function createStoneLantern(assets: SceneAssets) {
  const group = new THREE.Group()
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.35, 6), assets.stone)
  base.position.y = 0.18
  group.add(base)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.3, 6), assets.stone)
  pole.position.y = 0.95
  group.add(pole)
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.4, 6), assets.stoneDark)
  cap.position.y = 1.8
  group.add(cap)
  return group
}

export function disposeObject3D(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const material = (mesh as THREE.Mesh).material
    if (!material) return
    const materials = Array.isArray(material) ? material : [material]
    materials.forEach((item) => {
      Object.values(item).forEach((value) => {
        if (value && typeof value === "object" && (value as THREE.Texture).isTexture) {
          ;(value as THREE.Texture).dispose()
        }
      })
      item.dispose()
    })
  })
}
