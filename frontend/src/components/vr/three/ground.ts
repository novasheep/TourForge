import * as THREE from "three"
import type { BuiltScene, EngineHotspot } from "./types"
import {
  createAncientCamphor,
  createGableRoof,
  createHillRing,
  createHotspotMarker,
  createHouse,
  createLights,
  createPlaque,
  createSceneAssets,
  createSkyDome,
  createStoneLantern,
  createTree,
  createWatchtower,
  mulberry32,
  type SceneAssets,
} from "./helpers"

function createGroundBase(assets: SceneAssets, options: { street?: boolean } = {}) {
  const root = new THREE.Group()
  root.add(createSkyDome())
  root.add(createLights())
  root.add(createHillRing(assets, 86))

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), assets.grass)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  root.add(ground)

  if (options.street !== false) {
    const street = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.12, 70), assets.stone)
    street.position.set(0, 0.06, -10)
    street.receiveShadow = true
    root.add(street)
    for (const side of [-1, 1]) {
      const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 70), assets.stoneDark)
      gutter.position.set(side * 4.1, 0.08, -10)
      gutter.receiveShadow = true
      root.add(gutter)
    }
  }
  return { root, ground }
}

function addHouseRows(root: THREE.Group, assets: SceneAssets, options: { from?: number; to?: number } = {}) {
  const rng = mulberry32(313)
  const from = options.from ?? -34
  const to = options.to ?? 10
  for (let z = from; z <= to; z += 7) {
    for (const side of [-1, 1]) {
      const house = createHouse(assets, {
        width: 4.8 + rng() * 0.9,
        depth: 4.2 + rng() * 0.6,
        height: 3.4 + rng() * 0.9,
        lanterns: rng() > 0.35,
        shop: rng() > 0.45,
      })
      house.position.set(side * 6.9, 0, z + (rng() - 0.5) * 0.5)
      house.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2
      root.add(house)
    }
  }
}

function addMarkers(
  root: THREE.Group,
  assets: SceneAssets,
  hotspots: EngineHotspot[],
  scale = 1,
) {
  const markers: THREE.Object3D[] = []
  const interactive: THREE.Object3D[] = []
  hotspots.forEach((hotspot) => {
    const marker = createHotspotMarker(hotspot, assets, scale)
    if (!marker) return
    markers.push(marker)
    interactive.push(marker)
    root.add(marker)
  })
  return { markers, interactive }
}

function buildFrontStreet(hotspots: EngineHotspot[]): BuiltScene {
  const assets = createSceneAssets()
  const { root } = createGroundBase(assets)
  addHouseRows(root, assets)

  // 世大夫第门楼位于街道右侧
  const gate = new THREE.Group()
  gate.position.set(9.4, 0, -9)
  gate.rotation.y = -Math.PI / 2
  const gateHouse = createHouse(assets, {
    width: 10.5,
    depth: 5.6,
    height: 4.8,
    roofHeight: 2.4,
    horseHead: true,
    lanterns: true,
  })
  gate.add(gateHouse)
  const plaque = createPlaque("世大夫第", 4.2, 1.05)
  plaque.position.set(0, 5.0, 2.92)
  gate.add(plaque)
  root.add(gate)

  // 街道尽头的更楼
  const tower = createWatchtower(assets)
  tower.position.set(-8.5, 0, -28)
  tower.scale.setScalar(0.92)
  root.add(tower)
  const towerPlaque = createPlaque("更楼", 2.2, 0.7)
  towerPlaque.position.set(-8.5, 6.2, -24.9)
  root.add(towerPlaque)

  const camphor = createAncientCamphor(assets, 0.85)
  camphor.position.set(11.5, 0, 8)
  root.add(camphor)

  for (const [x, z] of [
    [-4.6, 4],
    [4.6, -2],
    [-4.6, -12],
    [4.6, -20],
  ]) {
    const lantern = createStoneLantern(assets)
    lantern.position.set(x, 0, z)
    root.add(lantern)
  }

  const { markers, interactive } = addMarkers(root, assets, hotspots, 1.05)
  return {
    root,
    markers,
    interactive,
    camera: { mode: "firstPerson", position: [0, 1.68, 17], yaw: 0, pitch: -0.02 },
    update: (elapsed) => {
      camphor.rotation.y = Math.sin(elapsed * 0.12) * 0.012
    },
  }
}

function buildShiDaFuDi(hotspots: EngineHotspot[]): BuiltScene {
  const assets = createSceneAssets()
  const { root } = createGroundBase(assets, { street: false })

  const courtyard = new THREE.Mesh(new THREE.BoxGeometry(42, 0.12, 42), assets.stone)
  courtyard.position.set(0, 0.05, 2)
  courtyard.receiveShadow = true
  root.add(courtyard)

  // 正立面
  const facade = new THREE.Mesh(new THREE.BoxGeometry(25, 6.2, 0.9), assets.wall)
  facade.position.set(0, 3.1, -6)
  facade.castShadow = true
  facade.receiveShadow = true
  root.add(facade)

  const base = new THREE.Mesh(new THREE.BoxGeometry(25.6, 0.7, 1.4), assets.stoneDark)
  base.position.set(0, 0.35, -6)
  root.add(base)

  const opening = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 0.12), assets.darkOpening)
  opening.position.set(0, 1.8, -5.53)
  root.add(opening)
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.3, 0.1), assets.woodDark)
  door.position.set(0, 1.65, -5.45)
  root.add(door)

  for (const side of [-1, 1]) {
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.2, 0.5), assets.stone)
    doorFrame.position.set(side * 1.85, 2.1, -5.4)
    root.add(doorFrame)
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.4, 0.6), assets.stone)
  lintel.position.set(0, 4.05, -5.4)
  root.add(lintel)

  const plaque = createPlaque("世大夫第", 4.8, 1.2)
  plaque.position.set(0, 5.1, -5.48)
  root.add(plaque)

  const roof = createGableRoof(26.4, 4.6, 2.4, assets.roof)
  roof.position.set(0, 6.2, -6)
  root.add(roof)

  // 马头墙
  for (const side of [-1, 1]) {
    for (let step = 0; step < 3; step += 1) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5 + step * 0.7, 4.2 - step * 0.9), assets.wall)
      wall.position.set(side * 12.7, 6.6 + step * 0.55, -6)
      wall.castShadow = true
      root.add(wall)
    }
  }

  // 后进院落屋脊
  for (let index = 0; index < 3; index += 1) {
    const hallRoof = createGableRoof(19 - index * 1.5, 7, 2.6, assets.roof)
    hallRoof.position.set(0, 6.8 + index * 0.15, -12 - index * 6)
    root.add(hallRoof)
    const hallWall = new THREE.Mesh(new THREE.BoxGeometry(17 - index * 1.5, 5.6, 0.6), assets.wallShade)
    hallWall.position.set(0, 2.8, -12 - index * 6 - 3)
    root.add(hallWall)
  }

  // 两侧院墙
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.8, 30), assets.wall)
    wall.position.set(side * 13.4, 1.9, 2)
    wall.castShadow = true
    root.add(wall)
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 30), assets.roofDark)
    cap.position.set(side * 13.4, 3.9, 2)
    root.add(cap)
  }

  // 石狮与灯笼
  for (const side of [-1, 1]) {
    const lionBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 1.2), assets.stoneDark)
    lionBase.position.set(side * 3.2, 0.4, -4.6)
    root.add(lionBase)
    const lion = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), assets.stone)
    lion.position.set(side * 3.2, 1.15, -4.6)
    lion.castShadow = true
    root.add(lion)
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.55, 10), assets.lantern)
    lantern.position.set(side * 2.2, 4.0, -5.2)
    root.add(lantern)
  }

  for (const [x, z] of [
    [-9, 8],
    [9, 8],
    [-10, -1],
    [10, -1],
  ]) {
    const tree = createTree(assets, 0.9)
    tree.position.set(x, 0, z)
    root.add(tree)
  }

  const { markers, interactive } = addMarkers(root, assets, hotspots, 1.1)
  return {
    root,
    markers,
    interactive,
    camera: { mode: "firstPerson", position: [0, 1.72, 16], yaw: 0, pitch: 0.02 },
  }
}

function buildWatchtower(hotspots: EngineHotspot[]): BuiltScene {
  const assets = createSceneAssets()
  const { root } = createGroundBase(assets)

  // 前街与横街交会
  const crossStreet = new THREE.Mesh(new THREE.BoxGeometry(44, 0.12, 7.2), assets.stone)
  crossStreet.position.set(-2, 0.06, -7)
  crossStreet.receiveShadow = true
  root.add(crossStreet)

  const tower = createWatchtower(assets)
  tower.position.set(0, 0, -12)
  root.add(tower)
  const plaque = createPlaque("更楼", 2.6, 0.82)
  plaque.position.set(0, 6.55, -8.72)
  root.add(plaque)

  // 更楼两侧民居
  for (const [x, z, rotation] of [
    [-9.5, -7, -Math.PI / 2],
    [9.5, -7, Math.PI / 2],
    [-10, 2, -Math.PI / 2],
    [10, 2, Math.PI / 2],
  ]) {
    const house = createHouse(assets, {
      width: 6.2,
      depth: 4.6,
      height: 3.8,
      lanterns: true,
      shop: true,
    })
    house.position.set(x, 0, z)
    house.rotation.y = rotation
    root.add(house)
  }

  const camphor = createAncientCamphor(assets, 0.9)
  camphor.position.set(13, 0, 9)
  root.add(camphor)

  for (const [x, z] of [
    [-4.4, 4],
    [4.4, 4],
    [-4.4, -2],
    [4.4, -2],
  ]) {
    const lantern = createStoneLantern(assets)
    lantern.position.set(x, 0, z)
    root.add(lantern)
  }

  const { markers, interactive } = addMarkers(root, assets, hotspots, 1.1)
  return {
    root,
    markers,
    interactive,
    camera: { mode: "firstPerson", position: [0, 1.7, 8], yaw: 0, pitch: 0.04 },
  }
}

function buildGenericGround(hotspots: EngineHotspot[]): BuiltScene {
  const assets = createSceneAssets()
  const { root } = createGroundBase(assets)
  addHouseRows(root, assets)
  const tree = createTree(assets, 1.1)
  tree.position.set(-9, 0, 4)
  root.add(tree)
  const { markers, interactive } = addMarkers(root, assets, hotspots, 1.05)
  return {
    root,
    markers,
    interactive,
    camera: { mode: "firstPerson", position: [0, 1.68, 14], yaw: 0, pitch: 0 },
  }
}

export function buildGroundScene(sceneKey: string, hotspots: EngineHotspot[]): BuiltScene {
  if (sceneKey === "luotian-front-street") return buildFrontStreet(hotspots)
  if (sceneKey === "luotian-shi-dafu-di") return buildShiDaFuDi(hotspots)
  if (sceneKey === "luotian-watchtower") return buildWatchtower(hotspots)
  return buildGenericGround(hotspots)
}
