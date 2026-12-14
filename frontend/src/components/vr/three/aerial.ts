import * as THREE from "three"
import type { EngineHotspot } from "./types"
import type { BuiltScene } from "./types"
import {
  createAncientCamphor,
  createCloud,
  createGableRoof,
  createHillRing,
  createHotspotMarker,
  createHouse,
  createLights,
  createPlaque,
  createSceneAssets,
  createSkyDome,
  createTree,
  createWatchtower,
  mulberry32,
} from "./helpers"

/** 罗田村空中总览：程序化概念村落，不是测绘或实景航拍。 */
export function buildAerialScene(hotspots: EngineHotspot[]): BuiltScene {
  const root = new THREE.Group()
  const assets = createSceneAssets()
  const rng = mulberry32(20261020)

  root.add(createSkyDome())
  root.add(createLights({ aerial: true }))
  root.add(createHillRing(assets, 128))

  // 起伏地形，村落中心保持平整
  const groundGeometry = new THREE.PlaneGeometry(270, 270, 80, 80)
  groundGeometry.rotateX(-Math.PI / 2)
  const position = groundGeometry.attributes.position as THREE.BufferAttribute
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index)
    const z = position.getZ(index)
    const distance = Math.sqrt(x * x + z * z)
    const flatten = THREE.MathUtils.smoothstep(distance, 34, 92)
    const height =
      (Math.sin(x * 0.07) * Math.cos(z * 0.06) * 1.8 +
        Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.024) * 3.4) *
      flatten
    position.setY(index, height)
  }
  groundGeometry.computeVertexNormals()
  const ground = new THREE.Mesh(groundGeometry, assets.grass)
  ground.receiveShadow = true
  root.add(ground)

  // 田园
  const fieldGeometry = new THREE.PlaneGeometry(30, 17)
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2 + 0.2
    const distance = 62 + rng() * 36
    const field = new THREE.Mesh(fieldGeometry, assets.field)
    field.rotation.x = -Math.PI / 2
    field.rotation.z = angle + (rng() - 0.5) * 0.4
    field.position.set(Math.cos(angle) * distance, 0.35, Math.sin(angle) * distance)
    field.receiveShadow = true
    root.add(field)
  }

  // 水塘
  const pondGeometry = new THREE.CircleGeometry(7.2, 40)
  const pond = new THREE.Mesh(pondGeometry, assets.water)
  pond.rotation.x = -Math.PI / 2
  pond.position.set(-13, 0.12, 28)
  root.add(pond)
  const pondBank = new THREE.Mesh(new THREE.TorusGeometry(7.4, 0.6, 6, 40), assets.stoneDark)
  pondBank.rotation.x = Math.PI / 2
  pondBank.position.set(-13, 0.18, 28)
  root.add(pondBank)

  // 三条古街：前街、后街（东西向）与横街（南北向），构成“匚”字形
  const roadMaterial = assets.stone
  const roadPieces: [number, number, number, number, number][] = [
    [0, 0.08, 18, 68, 5.6],
    [0, 0.08, -18, 68, 5.6],
    [-31, 0.08, 0, 5.2, 42],
  ]
  roadPieces.forEach(([x, y, z, width, depth]) => {
    const road = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, depth), roadMaterial)
    road.position.set(x, y, z)
    road.receiveShadow = true
    root.add(road)
  })
  // 巷道
  for (const [x, z, width, depth] of [
    [-12, 4, 2.2, 24],
    [6, -8, 2.2, 18],
    [22, 4, 2.2, 26],
    [-22, -7, 2.2, 20],
  ]) {
    const lane = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, depth), roadMaterial)
    lane.position.set(x, 0.06, z)
    lane.receiveShadow = true
    root.add(lane)
  }

  const houses: THREE.Group[] = []
  const addHouseRow = (z: number, facing: number) => {
    for (let x = -28; x <= 28; x += 6.4) {
      if (z === 23 && ((x > -21 && x < -5) || (x > 20 && x < 33))) continue
      if (z === 13 && x > 1 && x < 15) continue
      const group = createHouse(assets, {
        width: 4.6 + rng() * 1.2,
        depth: 3.8 + rng() * 0.8,
        height: 3.1 + rng() * 1.2,
        lanterns: rng() > 0.45,
        shop: rng() > 0.6,
      })
      group.position.set(x + (rng() - 0.5) * 0.6, 0, z + (rng() - 0.5) * 0.5)
      group.rotation.y = facing === 1 ? 0 : Math.PI
      houses.push(group)
      root.add(group)
    }
  }
  addHouseRow(12.1, 1)
  addHouseRow(23.6, -1)
  addHouseRow(-12.1, -1)
  addHouseRow(-23.6, 1)

  for (let z = -14; z <= 12; z += 6.4) {
    for (const x of [-35.2, -24.8]) {
      if (z > 8) continue
      const group = createHouse(assets, {
        width: 4.4 + rng(),
        depth: 3.8,
        height: 3.0 + rng() * 1.1,
        lanterns: rng() > 0.6,
      })
      group.position.set(x + (rng() - 0.5) * 0.4, 0, z + (rng() - 0.5) * 0.5)
      group.rotation.y = x < -30 ? Math.PI / 2 : -Math.PI / 2
      houses.push(group)
      root.add(group)
    }
  }

  // 世大夫第：三进院落与门楼
  const shidafudi = new THREE.Group()
  shidafudi.position.set(8, 0, -2)
  for (let index = 0; index < 3; index += 1) {
    const hall = createHouse(assets, {
      width: 13,
      depth: 5.2,
      height: 4.3,
      roofHeight: 2.5,
      horseHead: index === 1,
      wallMaterial: assets.wall,
    })
    hall.position.set(0, 0, -7 + index * 6.4)
    hall.rotation.y = Math.PI
    shidafudi.add(hall)
  }
  for (const [x, z, width, depth] of [
    [-8.2, 2, 0.5, 20],
    [8.2, 2, 0.5, 20],
    [0, -8.2, 17, 0.5],
  ]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(width, 3.4, depth), assets.wall)
    wall.position.set(x, 1.7, z)
    wall.castShadow = true
    shidafudi.add(wall)
  }
  for (const x of [-5.4, 5.4]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(6.3, 3.4, 0.5), assets.wall)
    wall.position.set(x, 1.7, 11)
    wall.castShadow = true
    shidafudi.add(wall)
  }
  const gateRoof = createGableRoof(9.4, 3.2, 1.8, assets.roof)
  gateRoof.position.set(0, 3.4, 11)
  shidafudi.add(gateRoof)
  const plaque = createPlaque("世大夫第", 4.6, 1.15)
  plaque.position.set(0, 4.0, 11.32)
  shidafudi.add(plaque)
  const courtyard = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.1, 15), assets.stone)
  courtyard.position.set(0, 0.05, 2.4)
  shidafudi.add(courtyard)
  root.add(shidafudi)

  // 更楼：前街与横街交会处
  const tower = createWatchtower(assets)
  tower.position.set(-31, 0, 18)
  root.add(tower)
  const towerPlaque = createPlaque("更楼", 2.4, 0.75)
  towerPlaque.position.set(-31, 6.6, 21.35)
  root.add(towerPlaque)

  // 千年古樟
  const camphor = createAncientCamphor(assets, 1.15)
  camphor.position.set(26, 0, 24)
  root.add(camphor)

  // 黄氏宗祠（概念体量，非独立景点）
  const hall = createHouse(assets, {
    width: 12,
    depth: 7,
    height: 4.5,
    roofHeight: 2.8,
    horseHead: true,
  })
  hall.position.set(-5, 0, -8)
  root.add(hall)
  const hallPlaque = createPlaque("黄氏宗祠", 3.4, 0.9)
  hallPlaque.position.set(-5, 5.1, -4.35)
  root.add(hallPlaque)

  // 散落树木
  const treeSpots: [number, number, number][] = [
    [-18, 14, 0.9],
    [16, 15, 0.8],
    [-23, -6, 1.0],
    [20, -10, 0.9],
    [-8, 28, 0.7],
    [2, 29, 0.8],
    [32, 8, 1.0],
    [-40, 2, 0.9],
  ]
  treeSpots.forEach(([x, z, scale]) => {
    const tree = createTree(assets, scale)
    tree.position.set(x, 0, z)
    root.add(tree)
  })

  const clouds: THREE.Group[] = []
  for (let index = 0; index < 5; index += 1) {
    const cloud = createCloud(assets, -80 + index * 38, 38 + (index % 3) * 7, -90 + (index % 2) * 150, 1.1)
    clouds.push(cloud)
    root.add(cloud)
  }

  const markers: THREE.Object3D[] = []
  const interactive: THREE.Object3D[] = []
  hotspots.forEach((hotspot) => {
    const marker = createHotspotMarker(hotspot, assets, 2.1)
    if (!marker) return
    markers.push(marker)
    interactive.push(marker)
    root.add(marker)
  })

  return {
    root,
    markers,
    interactive,
    camera: {
      mode: "orbit",
      target: [0, 1.5, 0],
      distance: 96,
      azimuth: THREE.MathUtils.degToRad(32),
      polar: THREE.MathUtils.degToRad(90 - 34),
    },
    update: (elapsed) => {
      clouds.forEach((cloud, index) => {
        cloud.position.x += Math.sin(elapsed * 0.05 + index) * 0.002
      })
    },
  }
}
