import * as THREE from "three"
import type { BuiltScene, EngineHotspot } from "./types"

function buildHuiHouse(parent: THREE.Object3D, x: number, z: number, w = 4.2, d = 3.2, h = 2.6, rotY = 0) {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotY

  const whiteWall = new THREE.MeshStandardMaterial({ color: 0xf7f6f2, roughness: 0.85 })
  const darkTile = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7 })

  // Main white Hui-style body
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), whiteWall)
  body.position.y = h / 2
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  // Pitched dark-tile roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, 1.15, 4), darkTile)
  roof.rotation.y = Math.PI / 4
  roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d))
  roof.position.y = h + 0.55
  g.add(roof)

  // Stepped Horse-Head Gable Walls (徽派马头墙) on left & right sides
  for (const sx of [-w / 2 - 0.1, w / 2 + 0.1]) {
    const gable1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, h + 0.7, d + 0.2), whiteWall)
    gable1.position.set(sx, (h + 0.7) / 2, 0)
    g.add(gable1)
    const cap1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, d + 0.35), darkTile)
    cap1.position.set(sx, h + 0.76, 0)
    g.add(cap1)

    const gable2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, d * 0.55), whiteWall)
    gable2.position.set(sx, h + 1.0, 0)
    g.add(gable2)
    const cap2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, d * 0.62), darkTile)
    cap2.position.set(sx, h + 1.32, 0)
    g.add(cap2)
  }

  parent.add(g)
}

export function buildHongcunScene(sceneKey: string, hotspots: EngineHotspot[]): BuiltScene {
  const root = new THREE.Group()

  // Soft ink-wash Huizhou morning lighting
  root.add(new THREE.HemisphereLight(0xf0f7f4, 0x6b8e78, 1.2))
  const sun = new THREE.DirectionalLight(0xfff6e5, 1.25)
  sun.position.set(28, 40, 24)
  sun.castShadow = true
  root.add(sun)

  // Lush valley ground
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(90, 64),
    new THREE.MeshStandardMaterial({ color: 0x89a87e, roughness: 0.94 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  root.add(ground)

  // Distant ink-wash Huangshan peaks (青黛远山)
  const peakMat = new THREE.MeshStandardMaterial({ color: 0x5c7a72, roughness: 0.96 })
  for (const [r, h, x, z] of [
    [22, 18, -32, -46],
    [26, 23, 0, -54],
    [20, 16, 34, -44],
    [18, 14, -44, -22],
  ] as [number, number, number, number][]) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), peakMat)
    peak.position.set(x, h / 2 - 1, z)
    root.add(peak)
  }

  // 1. South Lake & Iconic Painted Bridge (南湖与画桥)
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x3d8b8c,
    roughness: 0.14,
    metalness: 0.25,
  })
  const nanhu = new THREE.Mesh(new THREE.CircleGeometry(14, 48), waterMat)
  nanhu.rotation.x = -Math.PI / 2
  nanhu.scale.set(1.55, 0.78, 1)
  nanhu.position.set(-10, 0.08, 16)
  root.add(nanhu)

  // Causeway & Arched Stone Bridge (南湖画桥)
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6d3cb, roughness: 0.85 })
  const dike = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 19), stoneMat)
  dike.position.set(-14, 0.2, 16)
  root.add(dike)
  const arch = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.35, 10, 24, Math.PI), stoneMat)
  arch.rotation.y = Math.PI / 2
  arch.position.set(-14, 0.35, 16)
  root.add(arch)

  // 2. Moon Pond (月沼 — Half-Moon Sacred Pond)
  const moonPond = new THREE.Mesh(new THREE.CircleGeometry(6.5, 36, 0, Math.PI), waterMat)
  moonPond.rotation.x = -Math.PI / 2
  moonPond.position.set(6, 0.09, -4)
  root.add(moonPond)
  const pondRim = new THREE.Mesh(new THREE.RingGeometry(6.4, 7.1, 36, 1, 0, Math.PI), stoneMat)
  pondRim.rotation.x = -Math.PI / 2
  pondRim.position.set(6, 0.12, -4)
  root.add(pondRim)

  // Hui-style white-wall houses surrounding Moon Pond & South Lake
  buildHuiHouse(root, -4, -12, 4.6, 3.4, 2.7, 0.1)
  buildHuiHouse(root, 2, -13, 5.0, 3.6, 2.9, 0)
  buildHuiHouse(root, 9, -13, 4.8, 3.4, 2.8, -0.05)
  buildHuiHouse(root, 15, -10, 4.4, 3.2, 2.6, -0.35)
  buildHuiHouse(root, -9, -5, 4.5, 3.2, 2.5, 0.3)
  buildHuiHouse(root, -18, 2, 5.2, 3.4, 2.8, 0.1)
  buildHuiHouse(root, -10, 3, 4.6, 3.2, 2.6, 0)
  buildHuiHouse(root, -2, 3, 4.8, 3.2, 2.7, 0)

  // 3. Chengzhi Hall (承志堂 — Grand Huizhou Mansion)
  buildHuiHouse(root, 18, -14, 6.8, 5.0, 3.6, -0.15)

  // Willow trees along South Lake
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.9 })
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4d8b55, roughness: 0.85 })
  for (const [tx, tz] of [
    [-16, 10],
    [-12, 22],
    [-4, 10],
    [13, -3],
  ] as [number, number][]) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.8, 8), trunkMat)
    trunk.position.set(tx, 0.9, tz)
    root.add(trunk)
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 12), leafMat)
    crown.position.set(tx, 2.3, tz)
    root.add(crown)
  }

  // Interactive 3D hotspot orbs
  const markers: THREE.Object3D[] = []
  const interactive: THREE.Object3D[] = []
  for (const h of hotspots) {
    if (h.anchor.kind !== "world") continue
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.6, 16, 16),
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
    target: [0, 2, 2],
    distance: 40,
    azimuth: 0.52,
    polar: 1.05,
  }
  if (sceneKey === "hongcun-nanhu") {
    camera = { mode: "orbit", target: [-14, 1.5, 16], distance: 16, azimuth: 0.65, polar: 1.18 }
  } else if (sceneKey === "hongcun-yuezhao") {
    camera = { mode: "orbit", target: [6, 2, -5], distance: 15, azimuth: 0.2, polar: 1.15 }
  }

  return {
    root,
    markers,
    interactive,
    camera,
    update: (elapsed) => {
      nanhu.position.y = 0.08 + Math.sin(elapsed * 1.4) * 0.015
      markers.forEach((m, idx) => {
        m.position.y += Math.sin(elapsed * 2.4 + idx) * 0.004
      })
    },
  }
}
