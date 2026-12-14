import * as THREE from "three"
import type { BuiltScene, EngineHotspot } from "./types"

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
  roughness = 0.72,
) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness }),
  )
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function buildForbiddenCity(parent: THREE.Group) {
  const g = new THREE.Group()
  g.position.set(0, 0, -6)

  // Imperial plaza & outer crimson walls
  addBox(g, 24, 0.25, 22, 0xd9cfb8, 0, 0.12, 0, 0.9)
  addBox(g, 24, 1.8, 0.6, 0x9b2226, 0, 0.9, -10.8)
  addBox(g, 24, 1.8, 0.6, 0x9b2226, 0, 0.9, 10.8)
  addBox(g, 0.6, 1.8, 22, 0x9b2226, -11.8, 0.9, 0)
  addBox(g, 0.6, 1.8, 22, 0x9b2226, 11.8, 0.9, 0)

  // Three-tier white marble terrace (须弥座)
  addBox(g, 13.5, 0.6, 9.5, 0xf1eee6, 0, 0.55, -2)
  addBox(g, 11.8, 0.6, 8.0, 0xf5f2eb, 0, 1.15, -2)
  addBox(g, 10.2, 0.55, 6.6, 0xfaf8f2, 0, 1.72, -2)

  // Hall of Supreme Harmony (太和殿) crimson hall
  addBox(g, 8.6, 2.5, 4.6, 0xa4161a, 0, 3.25, -2, 0.65)
  // Golden double-eave hip roof (鎏金重檐庑殿顶)
  const lowerRoof = new THREE.Mesh(
    new THREE.ConeGeometry(6.8, 1.5, 4),
    new THREE.MeshStandardMaterial({ color: 0xe6a817, roughness: 0.35, metalness: 0.25 }),
  )
  lowerRoof.rotation.y = Math.PI / 4
  lowerRoof.scale.set(1.15, 1, 0.72)
  lowerRoof.position.set(0, 5.1, -2)
  g.add(lowerRoof)

  const upperRoof = new THREE.Mesh(
    new THREE.ConeGeometry(4.8, 1.6, 4),
    new THREE.MeshStandardMaterial({ color: 0xf4b925, roughness: 0.3, metalness: 0.3 }),
  )
  upperRoof.rotation.y = Math.PI / 4
  upperRoof.scale.set(1.15, 1, 0.72)
  upperRoof.position.set(0, 6.25, -2)
  g.add(upperRoof)

  // Golden Water River & Marble Bridges (金水河与金水桥)
  addBox(g, 18, 0.16, 2.2, 0x4b9aa8, 0, 0.22, 6.2, 0.2)
  for (const bx of [-3.2, 0, 3.2]) {
    addBox(g, 1.1, 0.35, 2.6, 0xf3efe4, bx, 0.38, 6.2)
  }
  parent.add(g)
}

function buildTiananmenSquare(parent: THREE.Group) {
  const g = new THREE.Group()
  g.position.set(0, 0, 12)

  // Square pavement
  addBox(g, 16, 0.18, 12, 0xdcd7ca, 0, 0.09, 2, 0.92)
  // Tiananmen Rostrum (天安门城楼)
  addBox(g, 11.5, 2.2, 3.2, 0x9b2226, 0, 1.1, -3.5)
  // Five arched gate openings
  for (const gx of [-3.2, -1.6, 0, 1.6, 3.2]) {
    addBox(g, 0.85, 1.35, 3.3, 0x2b1d1d, gx, 0.7, -3.5)
  }
  addBox(g, 9.2, 1.6, 2.4, 0xb21e22, 0, 3.0, -3.5)
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(6.8, 1.7, 4),
    new THREE.MeshStandardMaterial({ color: 0xe6a817, roughness: 0.35, metalness: 0.25 }),
  )
  roof.rotation.y = Math.PI / 4
  roof.scale.set(1.25, 1, 0.5)
  roof.position.set(0, 4.5, -3.5)
  g.add(roof)

  // Monument to the People's Heroes (人民英雄纪念碑)
  addBox(g, 2.4, 0.4, 2.4, 0xedeae0, 0, 0.35, 3.8)
  addBox(g, 0.75, 4.2, 0.75, 0xf5f3ec, 0, 2.5, 3.8)
  parent.add(g)
}

function buildTempleOfHeaven(parent: THREE.Group) {
  const g = new THREE.Group()
  g.position.set(14, 0, 20)

  // Three-tier circular marble altar (三层汉白玉祈谷坛)
  const marble = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.65 })
  for (const [r, y] of [
    [6.2, 0.35],
    [5.1, 0.95],
    [4.1, 1.55],
  ] as [number, number][]) {
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.2, 0.55, 36), marble)
    tier.position.y = y
    tier.castShadow = true
    tier.receiveShadow = true
    g.add(tier)
  }
  // Crimson hall cylinder
  const hall = new THREE.Mesh(
    new THREE.CylinderGeometry(2.7, 2.8, 2.2, 32),
    new THREE.MeshStandardMaterial({ color: 0x9b2226, roughness: 0.6 }),
  )
  hall.position.y = 2.9
  g.add(hall)

  // Iconic triple-eave deep blue glazed tile roof (蓝色琉璃三重檐攒尖顶)
  const blueGlaze = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.25, metalness: 0.35 })
  for (const [r, h, y] of [
    [3.8, 1.15, 4.35],
    [2.9, 1.15, 5.45],
    [2.0, 1.45, 6.6],
  ] as [number, number, number][]) {
    const eave = new THREE.Mesh(new THREE.ConeGeometry(r, h, 32), blueGlaze)
    eave.position.y = y
    eave.castShadow = true
    g.add(eave)
  }
  // Golden spire (鎏金宝顶)
  const spire = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.2, metalness: 0.7 }),
  )
  spire.position.y = 7.45
  g.add(spire)
  parent.add(g)
}

function buildGreatWall(parent: THREE.Group) {
  const g = new THREE.Group()
  g.position.set(-20, 0, -22)

  // Mountain ridge
  const mMat = new THREE.MeshStandardMaterial({ color: 0x5c7c54, roughness: 0.92 })
  for (const [r, h, x, z] of [
    [11, 7, -4, -3],
    [9, 6, 4, 2],
    [8, 5, -10, 4],
    [10, 6.5, 9, -5],
  ] as [number, number, number, number][]) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mMat)
    hill.position.set(x, h / 2 - 0.5, z)
    g.add(hill)
  }

  // Winding stone wall segments & watchtowers (长城城墙与敌楼)
  const pts: [number, number, number][] = [
    [-9, 3.2, 4],
    [-4, 4.8, -1],
    [2, 4.2, 1],
    [8, 5.0, -4],
  ]
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i]
    // Watchtower (敌楼)
    addBox(g, 2.2, 2.4, 2.2, 0x8d8f8c, x, y + 1.0, z, 0.85)
    addBox(g, 2.45, 0.35, 2.45, 0x6f7370, x, y + 2.3, z, 0.85)
    if (i < pts.length - 1) {
      const [nx, ny, nz] = pts[i + 1]
      const dx = nx - x
      const dy = ny - y
      const dz = nz - z
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 1.35, len),
        new THREE.MeshStandardMaterial({ color: 0x9a9c98, roughness: 0.88 }),
      )
      wall.position.set((x + nx) / 2, (y + ny) / 2 + 0.5, (z + nz) / 2)
      wall.lookAt(nx, ny + 0.5, nz)
      g.add(wall)
    }
  }
  parent.add(g)
}

export function buildBeijingScene(sceneKey: string, hotspots: EngineHotspot[]): BuiltScene {
  const root = new THREE.Group()

  // Warm northern imperial sunlight
  const hemi = new THREE.HemisphereLight(0xfff8eb, 0x7c8b6e, 1.15)
  root.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.35)
  sun.position.set(35, 48, 28)
  sun.castShadow = true
  root.add(sun)

  // Ground plane
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(95, 64),
    new THREE.MeshStandardMaterial({ color: 0xb9c4a6, roughness: 0.95 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  root.add(ground)

  // Central Axis Avenue (北京中轴大道)
  addBox(root, 4.2, 0.08, 62, 0xc9c2b2, 0, 0.04, 8, 0.95)

  buildForbiddenCity(root)
  buildTiananmenSquare(root)
  buildTempleOfHeaven(root)
  buildGreatWall(root)

  // Interactive 3D glowing pillars for hotspots
  const markers: THREE.Object3D[] = []
  const interactive: THREE.Object3D[] = []
  for (const h of hotspots) {
    if (h.anchor.kind !== "world") continue
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 16, 16),
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x059669,
        emissiveIntensity: 0.65,
      }),
    )
    orb.position.set(h.anchor.x, h.anchor.y, h.anchor.z)
    orb.userData = { hotspotId: h.id }
    root.add(orb)
    markers.push(orb)
    interactive.push(orb)
  }

  let camera: BuiltScene["camera"] = {
    mode: "orbit",
    target: [0, 2, 4],
    distance: 46,
    azimuth: 0.45,
    polar: 1.05,
  }
  if (sceneKey === "beijing-forbidden-city") {
    camera = { mode: "orbit", target: [0, 3, -8], distance: 20, azimuth: 0.25, polar: 1.18 }
  } else if (sceneKey === "beijing-temple-of-heaven") {
    camera = { mode: "orbit", target: [14, 3.5, 20], distance: 16, azimuth: -0.4, polar: 1.15 }
  } else if (sceneKey === "beijing-great-wall") {
    camera = { mode: "orbit", target: [-20, 4.5, -22], distance: 22, azimuth: 0.7, polar: 1.12 }
  }

  return {
    root,
    markers,
    interactive,
    camera,
    update: (elapsed) => {
      markers.forEach((m, idx) => {
        m.position.y += Math.sin(elapsed * 2.4 + idx) * 0.004
      })
    },
  }
}
