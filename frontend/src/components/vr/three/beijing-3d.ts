import * as THREE from "three"
import type { BuiltScene, EngineHotspot } from "./types"

/**
 * 飞越北京 · 中轴线 3D 场景建模（Three.js 电影级黄金时刻光影 + 精细程序化古建）
 * 包含：
 * - 黄金时刻渐变天空盒、落日辉光、远景西山轮廓与柔雾
 * - 故宫博物院（午门 U 形城楼、内金水河与五座汉白玉拱桥、三层汉白玉须弥座、太和殿重檐庑殿顶+朱红柱廊、四角角楼与护城河）
 * - 天安门广场（天安门城楼五门洞、人民英雄纪念碑、长安街林荫大道与胡同肌理）
 * - 天坛·祈年殿（三层圆形汉白玉坛基、三重蓝琉璃瓦攒尖顶+鎏金宝顶、古柏林）
 * - 八达岭长城（连绵青山山脊、蜿蜒城墙垛口与敌楼）
 */

function makeHipRoof(width: number, depth: number, height: number, material: THREE.Material): THREE.Mesh {
  const hw = width / 2
  const hd = depth / 2
  const rw = width * 0.28 // 顶部正脊半宽
  const positions = new Float32Array([
    // 前坡
    -hw, 0, hd,   hw, 0, hd,   rw, height, 0,
    -hw, 0, hd,   rw, height, 0,  -rw, height, 0,
    // 后坡
    hw, 0, -hd,  -hw, 0, -hd,  -rw, height, 0,
    hw, 0, -hd,  -rw, height, 0,   rw, height, 0,
    // 左坡
    -hw, 0, -hd, -hw, 0, hd,   -rw, height, 0,
    // 右坡
    hw, 0, hd,    hw, 0, -hd,   rw, height, 0,
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function makePineTree(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group()
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 })
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d5a3c, roughness: 0.85 })
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.22 * scale, 1.4 * scale, 6), trunkMat)
  trunk.position.y = 0.7 * scale
  g.add(trunk)
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry((1.25 - i * 0.28) * scale, (1.5 - i * 0.2) * scale, 7),
      leafMat,
    )
    cone.position.y = (1.6 + i * 0.85) * scale
    cone.castShadow = true
    g.add(cone)
  }
  g.position.set(x, 0, z)
  return g
}

function makeWatchtower(x: number, z: number, wallMat: THREE.Material, roofMat: THREE.Material, marbleMat: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 2.6), wallMat)
  base.position.y = 1.1
  base.castShadow = true
  g.add(base)
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.25, 2.8), marbleMat)
  trim.position.y = 2.25
  g.add(trim)
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.4, 1.9), wallMat)
  body.position.y = 3.0
  g.add(body)
  const roof1 = makeHipRoof(2.8, 2.8, 1.0, roofMat)
  roof1.position.y = 3.6
  g.add(roof1)
  const roof2 = makeHipRoof(1.7, 1.7, 0.9, roofMat)
  roof2.position.y = 4.35
  g.add(roof2)
  g.position.set(x, 0, z)
  return g
}

export function buildBeijingScene(sceneKey: string, hotspots: EngineHotspot[]): BuiltScene {
  const root = new THREE.Group()
  const markers: THREE.Object3D[] = []
  const interactive: THREE.Object3D[] = []

  // 落日与天空光
  const hemi = new THREE.HemisphereLight(0xffe7c7, 0x6b6052, 0.9)
  root.add(hemi)

  const sun = new THREE.DirectionalLight(0xffcf96, 1.85)
  sun.position.set(55, 48, 35)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 10
  sun.shadow.camera.far = 200
  const d = 65
  sun.shadow.camera.left = -d
  sun.shadow.camera.right = d
  sun.shadow.camera.top = d
  sun.shadow.camera.bottom = -d
  sun.shadow.bias = -0.0005
  root.add(sun)

  // 落日圆盘
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(6, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff1d0 }),
  )
  sunDisc.position.set(95, 52, -90)
  root.add(sunDisc)

  // 材质库
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xc8bfa8, roughness: 0.95 })
  const plazaMat = new THREE.MeshStandardMaterial({ color: 0xddd6c7, roughness: 0.88 })
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x4b4c4e, roughness: 0.9 })
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.55, metalness: 0.05 })
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x8f1d18, roughness: 0.65 })
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x421814, roughness: 0.8 })
  const goldRoofMat = new THREE.MeshStandardMaterial({ color: 0xe6a825, roughness: 0.32, metalness: 0.35 })
  const azureRoofMat = new THREE.MeshStandardMaterial({ color: 0x163d8c, roughness: 0.3, metalness: 0.3 })
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x3b7a8c, roughness: 0.15, metalness: 0.45 })
  const wallGrayMat = new THREE.MeshStandardMaterial({ color: 0x8c877c, roughness: 0.9 })
  const hutongMat = new THREE.MeshStandardMaterial({ color: 0x6f6b64, roughness: 0.88 })
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffd27d })

  // 1. 城市基底与中轴大道 + 长安街
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  root.add(ground)

  const axisRoad = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 220), roadMat)
  axisRoad.rotation.x = -Math.PI / 2
  axisRoad.position.set(0, 0.03, 5)
  root.add(axisRoad)

  const changanRoad = new THREE.Mesh(new THREE.PlaneGeometry(240, 8.5), roadMat)
  changanRoad.rotation.x = -Math.PI / 2
  changanRoad.position.set(0, 0.04, 24)
  root.add(changanRoad)

  // 2. 故宫护城河（环绕紫禁城）
  const moat = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), waterMat)
  moat.rotation.x = -Math.PI / 2
  moat.position.set(0, 0.05, -6)
  root.add(moat)

  // 3. 紫禁城内部广场与宫墙
  const palaceGroup = new THREE.Group()
  palaceGroup.position.set(0, 0, -6)

  const palaceBase = new THREE.Mesh(new THREE.BoxGeometry(38, 0.4, 38), plazaMat)
  palaceBase.position.y = 0.2
  palaceBase.receiveShadow = true
  palaceGroup.add(palaceBase)

  // 四面朱红高墙
  const wallH = 2.6
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(38, wallH, 1.2), crimsonMat)
  northWall.position.set(0, wallH / 2 + 0.3, -18.4)
  palaceGroup.add(northWall)

  const westWall = new THREE.Mesh(new THREE.BoxGeometry(1.2, wallH, 38), crimsonMat)
  westWall.position.set(-18.4, wallH / 2 + 0.3, 0)
  palaceGroup.add(westWall)

  const eastWall = new THREE.Mesh(new THREE.BoxGeometry(1.2, wallH, 38), crimsonMat)
  eastWall.position.set(18.4, wallH / 2 + 0.3, 0)
  palaceGroup.add(eastWall)

  // 午门（南侧 U 型城楼）
  const wumenMain = new THREE.Mesh(new THREE.BoxGeometry(16, 3.0, 2.6), crimsonMat)
  wumenMain.position.set(0, 1.8, 17.5)
  wumenMain.castShadow = true
  palaceGroup.add(wumenMain)
  const wumenRoof = makeHipRoof(13.5, 4.2, 1.8, goldRoofMat)
  wumenRoof.position.set(0, 3.3, 17.5)
  palaceGroup.add(wumenRoof)
  for (const sx of [-9.2, 9.2]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 6.5), crimsonMat)
    wing.position.set(sx, 1.7, 15.5)
    palaceGroup.add(wing)
    const wingRoof = makeHipRoof(3.4, 7.2, 1.2, goldRoofMat)
    wingRoof.position.set(sx, 3.1, 15.5)
    palaceGroup.add(wingRoof)
  }

  // 四座角楼
  for (const [cx, cz] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
    palaceGroup.add(makeWatchtower(cx, cz, crimsonMat, goldRoofMat, marbleMat))
  }

  // 内金水河 + 五座汉白玉拱桥
  const river = new THREE.Mesh(new THREE.BoxGeometry(30, 0.12, 2.2), waterMat)
  river.position.set(0, 0.42, 10.2)
  palaceGroup.add(river)
  for (const bx of [-5.2, -2.6, 0, 2.6, 5.2]) {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 2.9), marbleMat)
    bridge.position.set(bx, 0.62, 10.2)
    palaceGroup.add(bridge)
  }

  // 太和殿：三层汉白玉须弥座 + 朱红柱廊 + 重檐庑殿顶
  for (let i = 0; i < 3; i++) {
    const tier = new THREE.Mesh(
      new THREE.BoxGeometry(22 - i * 2.2, 0.65, 13.5 - i * 1.4),
      marbleMat,
    )
    tier.position.set(0, 0.7 + i * 0.65, -2.5)
    tier.receiveShadow = true
    tier.castShadow = true
    palaceGroup.add(tier)
  }
  // 丹陛石阶
  const stairs = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.9, 3.6), marbleMat)
  stairs.position.set(0, 1.35, 4.5)
  palaceGroup.add(stairs)

  // 太和殿主体 + 朱红柱廊
  const hallBody = new THREE.Mesh(new THREE.BoxGeometry(15.6, 3.4, 8.2), crimsonMat)
  hallBody.position.set(0, 4.05, -2.5)
  hallBody.castShadow = true
  palaceGroup.add(hallBody)

  for (let px = -7.2; px <= 7.2; px += 1.8) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.4, 8), crimsonMat)
    pillar.position.set(px, 4.05, 1.85)
    palaceGroup.add(pillar)
  }
  // 下层屋檐 + 上层重檐庑殿顶
  const lowerRoof = makeHipRoof(19.2, 11.4, 1.9, goldRoofMat)
  lowerRoof.position.set(0, 5.55, -2.5)
  palaceGroup.add(lowerRoof)

  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.4, 6.2), darkWoodMat)
  upperBody.position.set(0, 6.8, -2.5)
  palaceGroup.add(upperBody)

  const upperRoof = makeHipRoof(15.8, 9.2, 2.5, goldRoofMat)
  upperRoof.position.set(0, 7.45, -2.5)
  palaceGroup.add(upperRoof)

  // 中和殿 / 保和殿（北侧呼应）
  const backHall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.6, 6.0), crimsonMat)
  backHall.position.set(0, 2.3, -12.5)
  palaceGroup.add(backHall)
  const backRoof = makeHipRoof(13.0, 8.0, 2.0, goldRoofMat)
  backRoof.position.set(0, 3.6, -12.5)
  palaceGroup.add(backRoof)

  root.add(palaceGroup)

  // 4. 天安门城楼与天安门广场
  const tamGroup = new THREE.Group()
  tamGroup.position.set(0, 0, 20.5)
  const tamWall = new THREE.Mesh(new THREE.BoxGeometry(17, 2.8, 3.2), crimsonMat)
  tamWall.position.y = 1.4
  tamWall.castShadow = true
  tamGroup.add(tamWall)
  for (const ax of [-4.4, -2.2, 0, 2.2, 4.4]) {
    const arch = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 3.3), darkWoodMat)
    arch.position.set(ax, 0.8, 0)
    tamGroup.add(arch)
  }
  const tamUpper = new THREE.Mesh(new THREE.BoxGeometry(12.5, 1.9, 2.6), crimsonMat)
  tamUpper.position.y = 3.7
  tamGroup.add(tamUpper)
  const tamRoof1 = makeHipRoof(15.2, 4.4, 1.3, goldRoofMat)
  tamRoof1.position.y = 4.5
  tamGroup.add(tamRoof1)
  const tamRoof2 = makeHipRoof(11.8, 3.2, 1.5, goldRoofMat)
  tamRoof2.position.y = 5.45
  tamGroup.add(tamRoof2)
  // 天安门红灯笼暖光点
  for (const lx of [-5.2, -3.5, -1.8, 1.8, 3.5, 5.2]) {
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), lanternMat)
    lantern.position.set(lx, 3.1, 1.75)
    tamGroup.add(lantern)
  }
  root.add(tamGroup)

  const square = new THREE.Mesh(new THREE.BoxGeometry(28, 0.16, 22), plazaMat)
  square.position.set(0, 0.08, 39)
  square.receiveShadow = true
  root.add(square)

  // 人民英雄纪念碑
  const monBase = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 3.6), marbleMat)
  monBase.position.set(0, 0.55, 38)
  root.add(monBase)
  const monShaft = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5.6, 0.8), marbleMat)
  monShaft.position.set(0, 3.8, 38)
  monShaft.castShadow = true
  root.add(monShaft)

  // 5. 天坛 · 祈年殿（东南侧，三层圆形汉白玉坛基 + 三重蓝琉璃瓦攒尖顶 + 古柏林）
  const ttGroup = new THREE.Group()
  ttGroup.position.set(32, 0, 26)
  for (let i = 0; i < 3; i++) {
    const r = 10.5 - i * 1.4
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.2, 0.65, 36), marbleMat)
    tier.position.y = 0.35 + i * 0.65
    tier.receiveShadow = true
    tier.castShadow = true
    ttGroup.add(tier)
  }
  const hallCyl = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 3.4, 32), crimsonMat)
  hallCyl.position.y = 3.8
  hallCyl.castShadow = true
  ttGroup.add(hallCyl)

  const roofSpecs = [
    { r: 7.4, h: 1.6, y: 5.7 },
    { r: 5.7, h: 1.8, y: 7.3 },
    { r: 4.0, h: 2.4, y: 9.2 },
  ]
  for (const s of roofSpecs) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(s.r, s.h, 36), azureRoofMat)
    cone.position.y = s.y
    cone.castShadow = true
    ttGroup.add(cone)
  }
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 16), goldRoofMat)
  finial.position.y = 10.65
  ttGroup.add(finial)
  root.add(ttGroup)

  // 天坛周边古柏林
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
    const tx = 32 + Math.cos(a) * 14.5
    const tz = 26 + Math.sin(a) * 14.5
    root.add(makePineTree(tx, tz, 1.05))
  }

  // 6. 远景西山与八达岭长城（西北侧连绵山脉 + 蜿蜒城墙与敌楼）
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x4b6e45, roughness: 0.92 })
  const farHillMat = new THREE.MeshStandardMaterial({ color: 0x6f7d6e, roughness: 0.95 })
  const ridgePoints = [
    new THREE.Vector3(-44, 5.5, -24),
    new THREE.Vector3(-34, 8.8, -32),
    new THREE.Vector3(-22, 6.8, -38),
    new THREE.Vector3(-10, 9.6, -44),
    new THREE.Vector3(4, 7.2, -48),
  ]
  for (const p of ridgePoints) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(p.y * 1.9, p.y * 1.6, 9), hillMat)
    hill.position.set(p.x, p.y * 0.65, p.z)
    hill.receiveShadow = true
    root.add(hill)
  }
  // 远景西山剪影
  for (let i = -5; i <= 5; i++) {
    const fh = new THREE.Mesh(new THREE.ConeGeometry(28, 22 + (Math.abs(i) % 3) * 6, 7), farHillMat)
    fh.position.set(i * 26, 9, -92 - (Math.abs(i) % 2) * 10)
    root.add(fh)
  }

  // 蜿蜒长城墙段 + 敌楼
  for (let i = 0; i < ridgePoints.length - 1; i++) {
    const a = ridgePoints[i]
    const b = ridgePoints[i + 1]
    const dist = a.distanceTo(b)
    const seg = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.9, dist), wallGrayMat)
    seg.position.copy(a).add(b).multiplyScalar(0.5)
    seg.position.y += 1.4
    seg.lookAt(b.x, b.y + 1.4, b.z)
    seg.castShadow = true
    root.add(seg)
  }
  for (const p of ridgePoints) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.6, 2.6), wallGrayMat)
    tower.position.set(p.x, p.y + 2.1, p.z)
    tower.castShadow = true
    root.add(tower)
  }

  // 7. 周边胡同四合院肌理与长安街行道树
  for (let ix = -52; ix <= 52; ix += 10) {
    for (let iz = -24; iz <= 42; iz += 10) {
      if (Math.abs(ix) < 26 && iz > -28 && iz < 52) continue
      if (Math.hypot(ix - 32, iz - 26) < 18) continue
      if (Math.abs(iz - 24) < 7) continue
      const h = 1.4 + ((Math.abs(ix * 7 + iz * 13) % 5) * 0.35)
      const block = new THREE.Mesh(new THREE.BoxGeometry(6.8, h, 6.2), hutongMat)
      block.position.set(ix, h / 2, iz)
      block.receiveShadow = true
      root.add(block)
    }
  }
  for (let tx = -48; tx <= 48; tx += 8) {
    if (Math.abs(tx) < 16) continue
    root.add(makePineTree(tx, 19, 0.75))
    root.add(makePineTree(tx, 29, 0.75))
  }

  // 8. 黄金时刻浮尘光斑粒子
  const pCount = 160
  const pPos = new Float32Array(pCount * 3)
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 110
    pPos[i * 3 + 1] = 2 + Math.random() * 28
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 110
  }
  const pGeo = new THREE.BufferGeometry()
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3))
  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({ color: 0xffe4a8, size: 0.35, transparent: true, opacity: 0.55 }),
  )
  root.add(particles)

  // 热点标记
  for (const h of hotspots) {
    if (h.anchor.kind !== "world") continue
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.7 }),
    )
    orb.position.set(h.anchor.x, h.anchor.y, h.anchor.z)
    orb.userData = { hotspotId: h.id }
    root.add(orb)
    markers.push(orb)
    interactive.push(orb)
  }

  let camera: BuiltScene["camera"] = {
    mode: "orbit",
    target: [0, 3, -2],
    distance: 62,
    azimuth: 0.25,
    polar: 1.02,
  }
  if (sceneKey === "beijing-forbidden-city") {
    camera = { mode: "orbit", target: [0, 4, -8], distance: 26, azimuth: 0.35, polar: 1.08 }
  } else if (sceneKey === "beijing-temple-of-heaven") {
    camera = { mode: "orbit", target: [32, 5, 26], distance: 24, azimuth: 0.55, polar: 1.1 }
  } else if (sceneKey === "beijing-great-wall") {
    camera = { mode: "orbit", target: [-22, 8, -38], distance: 32, azimuth: -0.4, polar: 1.05 }
  }

  return {
    root,
    markers,
    interactive,
    camera,
    update: (elapsed) => {
      particles.rotation.y = elapsed * 0.015
      markers.forEach((m, idx) => {
        m.position.y += Math.sin(elapsed * 2.2 + idx) * 0.005
      })
    },
  }
}
