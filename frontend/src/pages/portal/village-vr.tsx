import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useParams, useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import {
  ArrowLeft,
  Compass,
  Info,
  Maximize2,
  Minimize2,
  Move3d,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react"
import { BrandLogo } from "@/components/brand/logo"
import { SceneInfoPanel } from "@/components/vr/SceneInfoPanel"
import { SceneNavigator } from "@/components/vr/SceneNavigator"
import { VRSceneLoader } from "@/components/vr/VRSceneLoader"
import { VRViewer } from "@/components/vr/VRViewer"
import type { VrHotspot, VrScene } from "@/lib/vr-api"
import { fetchVillageVr } from "@/lib/vr-api"
import { cn } from "@/lib/utils"

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas")
    const gl = (canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null
    if (!gl) return false
    gl.getExtension("WEBGL_lose_context")?.loseContext()
    return true
  } catch {
    return false
  }
}

function readErrorMessage(error: unknown): string {
  const detail = (error as { response?: { data?: { detail?: string } } })?.response?.data?.detail
  return detail || "无法读取该村落的 VR 配置，请稍后重试。"
}

function createPanoramaTestScene(villageId: number): VrScene {
  return {
    id: -1,
    village_id: villageId,
    scene_key: "engine-test-panorama",
    title: "全景引擎自检",
    scene_type: "ground",
    render_mode: "panorama_360",
    category: "environment",
    description:
      "该场景由程序生成等距柱状投影测试图，用于验证 360° 全景播放、拖动环视、FOV 缩放与热点投影链路。它不是罗田村实景，不得作为真实素材使用。",
    panorama_url: "",
    thumbnail_url: "",
    longitude: null,
    latitude: null,
    coordinate_system: "GCJ-02",
    initial_yaw: 0,
    initial_pitch: 0,
    sort_order: 99,
    is_demo: true,
    status: "active",
    hotspots: [
      {
        id: -101,
        scene_id: -1,
        hotspot_type: "spot_info",
        label: "测试热点 · 东",
        yaw: 18,
        pitch: 6,
        position_x: null,
        position_y: null,
        position_z: null,
        target_scene_id: null,
        scenic_spot_id: null,
        description: "全景球面热点投影自检（yaw=18°，pitch=6°）。",
        sort_order: 10,
      },
      {
        id: -102,
        scene_id: -1,
        hotspot_type: "spot_info",
        label: "测试热点 · 西",
        yaw: -22,
        pitch: -4,
        position_x: null,
        position_y: null,
        position_z: null,
        target_scene_id: null,
        scenic_spot_id: null,
        description: "全景球面热点投影自检（yaw=-22°，pitch=-4°）。",
        sort_order: 20,
      },
    ],
  }
}

/** 每个地面场景默认关联的景点资料，进入场景即可阅读真实文字介绍。 */
const SCENE_DEFAULT_SPOT: Record<string, string> = {
  "luotian-front-street": "罗田前街",
  "luotian-shi-dafu-di": "罗田世大夫第",
  "luotian-watchtower": "更楼",
}

function defaultSpotId(scene: VrScene | null, spots: { id: number; name: string }[]): number | null {
  if (!scene) return null
  const name = SCENE_DEFAULT_SPOT[scene.scene_key]
  if (!name) return null
  return spots.find((spot) => spot.name === name)?.id ?? null
}

/** 罗田村 VR 云游页面：空中总览 + 三个地面场景 + 全景引擎预留。 */
export default function VillageVrPage() {
  const { villageId: villageIdParam } = useParams()
  const villageId = Number(villageIdParam)
  const [searchParams, setSearchParams] = useSearchParams()
  const pageRef = useRef<HTMLDivElement | null>(null)

  const [webglSupported] = useState(detectWebGL)
  const [selectedSpotId, setSelectedSpotId] = useState<number | null>(null)
  const [selectedHotspotId, setSelectedHotspotId] = useState<number | null>(null)
  const [panelOpen, setPanelOpen] = useState(() => {
    if (typeof window === "undefined") return true
    return window.matchMedia("(min-width: 768px)").matches
  })
  const [isSceneLoading, setIsSceneLoading] = useState(true)
  const [progress, setProgress] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [disclaimerOpen, setDisclaimerOpen] = useState(() => {
    try {
      return sessionStorage.getItem("luotian-vr-disclaimer") !== "1"
    } catch {
      return true
    }
  })
  const pendingSpotRef = useRef<number | null>(null)
  const readySceneRef = useRef<number | null>(null)

  const panoramaTestMode = searchParams.get("panorama") === "1"
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["vr", "village", villageId],
    queryFn: () => fetchVillageVr(villageId),
    enabled: Number.isFinite(villageId) && villageId > 0,
    retry: 1,
  })

  const scenes = useMemo(() => {
    if (!data) return []
    const list = [...data.scenes].sort((a, b) => a.sort_order - b.sort_order)
    return panoramaTestMode ? [...list, createPanoramaTestScene(villageId)] : list
  }, [data, panoramaTestMode, villageId])

  const defaultScene = useMemo(() => {
    if (!data) return null
    return scenes.find((scene) => scene.id === data.config.default_scene_id) || scenes[0] || null
  }, [data, scenes])

  const requestedSceneKey = searchParams.get("scene") || (panoramaTestMode ? "engine-test-panorama" : null)
  const activeScene = useMemo(() => {
    if (!defaultScene) return null
    return scenes.find((scene) => scene.scene_key === requestedSceneKey) || defaultScene
  }, [defaultScene, scenes, requestedSceneKey])

  const spots = useMemo(() => data?.spots ?? [], [data?.spots])
  const selectedSpot = useMemo(
    () => spots.find((spot) => spot.id === selectedSpotId) || null,
    [spots, selectedSpotId],
  )
  const selectedHotspot = useMemo(
    () => activeScene?.hotspots.find((hotspot) => hotspot.id === selectedHotspotId) || null,
    [activeScene, selectedHotspotId],
  )
  const targetScene = useMemo(() => {
    if (!selectedHotspot?.target_scene_id) return null
    return scenes.find((scene) => scene.id === selectedHotspot.target_scene_id) || null
  }, [selectedHotspot, scenes])

  const fromParam = searchParams.get("from")
  const backTo = fromParam && fromParam.startsWith("/") && !fromParam.startsWith("//")
    ? fromParam
    : `/destinations/${villageId}`

  const aerialScene = useMemo(() => scenes.find((scene) => scene.scene_type === "aerial") || null, [scenes])

  const goToScene = useCallback(
    (sceneKey: string, spotId: number | null = null) => {
      const target = scenes.find((scene) => scene.scene_key === sceneKey)
      if (!target) return
      const resolvedSpotId = spotId ?? defaultSpotId(target, spots)
      if (target.id === activeScene?.id) {
        if (resolvedSpotId !== null) {
          setSelectedSpotId(resolvedSpotId)
          setSelectedHotspotId(null)
        }
        return
      }
      pendingSpotRef.current = resolvedSpotId
      setSelectedSpotId(null)
      setSelectedHotspotId(null)
      setIsSceneLoading(true)
      setProgress(0)
      const next = new URLSearchParams(searchParams)
      next.set("scene", sceneKey)
      setSearchParams(next, { replace: true })
    },
    [activeScene, scenes, searchParams, setSearchParams, spots],
  )

  const handleHotspotClick = useCallback(
    (hotspot: VrHotspot) => {
      if (hotspot.hotspot_type === "scene_nav" && hotspot.target_scene_id) {
        const target = scenes.find((scene) => scene.id === hotspot.target_scene_id)
        if (target) {
          setPanelOpen(true)
          goToScene(target.scene_key, hotspot.scenic_spot_id)
          return
        }
      }
      setSelectedSpotId(hotspot.scenic_spot_id)
      setSelectedHotspotId(hotspot.id)
      setPanelOpen(true)
    },
    [goToScene, scenes],
  )

  const handleReady = useCallback(() => {
    readySceneRef.current = activeScene?.id ?? null
    setIsSceneLoading(false)
    setProgress(1)
    if (pendingSpotRef.current !== null) {
      setSelectedSpotId(pendingSpotRef.current)
      setSelectedHotspotId(null)
      pendingSpotRef.current = null
    }
  }, [activeScene?.id])

  // 场景切换时进入加载态，等待 Three.js 构建完成；子组件的 onReady 可能先于本 effect 执行。
  useEffect(() => {
    if (readySceneRef.current === (activeScene?.id ?? null)) return
    setIsSceneLoading(true)
    setProgress(0)
  }, [activeScene?.id])

  // 首次进入或浏览器前进/后退时，为地面场景补上默认景点介绍。
  useEffect(() => {
    if (!activeScene || activeScene.id === -1 || pendingSpotRef.current !== null) return
    const id = defaultSpotId(activeScene, spots)
    if (id !== null) {
      setSelectedSpotId(id)
      setSelectedHotspotId(null)
    }
    // 只在场景或景点数据变化时触发；用户主动关闭面板时不重开。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScene?.id, spots])

  // 页面级滚动锁定、标题与全屏监听。
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    const previousTitle = document.title
    document.body.style.overflow = "hidden"
    document.title = data ? `${data.village.name} VR 云游 · 乡见共生` : "VR 云游 · 乡见共生"
    const onFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", onFullscreenChange)
    return () => {
      document.body.style.overflow = previousOverflow
      document.title = previousTitle
      document.removeEventListener("fullscreenchange", onFullscreenChange)
    }
  }, [data])

  // Esc 关闭信息卡（全屏由浏览器自行退出）。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) {
        setSelectedSpotId(null)
        setSelectedHotspotId(null)
        setPanelOpen(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  // 提示自动消失。
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 7000)
    return () => window.clearTimeout(timer)
  }, [notice])

  // 全景贴图预加载：只预取真实 panorama_url，测试图不占网络。
  useEffect(() => {
    if (!data) return
    data.scenes
      .filter((scene) => scene.render_mode === "panorama_360" && scene.panorama_url)
      .forEach((scene) => {
        const image = new Image()
        image.src = scene.panorama_url
      })
  }, [data])

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await pageRef.current?.requestFullscreen?.()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      setNotice("当前浏览器不允许进入全屏，可继续使用普通窗口模式。")
    }
  }

  function dismissDisclaimer() {
    setDisclaimerOpen(false)
    try {
      sessionStorage.setItem("luotian-vr-disclaimer", "1")
    } catch {
      /* 忽略隐私模式存储异常 */
    }
  }

  if (!Number.isFinite(villageId) || villageId <= 0) {
    return <VRSceneLoader state="error" villageName="罗田村" backTo="/discover" message="村庄 ID 无效。" />
  }

  if (!webglSupported) {
    return <VRSceneLoader state="unsupported" villageName="罗田村" backTo={backTo} />
  }

  if (isLoading) {
    return <VRSceneLoader state="loading" villageName="罗田村" backTo={backTo} progress={0.35} />
  }

  if (isError || !data || !activeScene) {
    return (
      <VRSceneLoader
        state="error"
        villageName="罗田村"
        backTo={backTo}
        message={isError ? readErrorMessage(error) : "该村落尚未配置可用的 VR 场景。"}
        onRetry={() => void refetch()}
      />
    )
  }

  const categoryLabel =
    activeScene.category === "aerial"
      ? "空中全景"
      : activeScene.category === "architecture"
        ? "传统建筑"
        : "历史环境要素"

  return (
    <div
      ref={pageRef}
      className="relative h-svh min-h-[560px] w-full overflow-hidden bg-[#07110d] text-white"
    >
      <VRViewer
        scene={activeScene}
        hotspots={activeScene.hotspots}
        onHotspotClick={handleHotspotClick}
        onReady={handleReady}
        onError={(message) => setNotice(message)}
        onProgress={(value) => setProgress(value)}
      />

      {/* 顶部栏 */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-40 bg-gradient-to-b from-[#07110d]/92 via-[#07110d]/55 to-transparent px-3 pt-[max(12px,env(safe-area-inset-top))] pb-6 sm:px-5">
        <div className="pointer-events-auto mx-auto flex w-full max-w-[1680px] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to={backTo}
              className="grid size-9 shrink-0 place-items-center rounded-full border border-white/14 bg-white/[0.06] text-white/80 backdrop-blur transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8fd0ad]/60"
              aria-label="返回村庄详情"
            >
              <ArrowLeft className="size-4.5" />
            </Link>
            <div className="hidden items-center gap-2.5 sm:flex">
              <BrandLogo size={28} className="text-[#b9efd2]" />
              <span className="text-[15px] font-semibold tracking-tight text-white/92">乡见共生</span>
              <span className="h-4 w-px bg-white/18" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-[15px] font-semibold tracking-tight sm:text-[17px]">
                  {data.village.name}
                </h1>
                <span className="rounded-full border border-[#e6c98a]/30 bg-[#a8792b]/18 px-2 py-0.5 text-[10px] font-medium tracking-wide text-[#f1dfb0]">
                  {panoramaTestMode || activeScene.id === -1 ? "全景引擎测试" : "三维概念演示"}
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/48">
                <Compass className="size-3" />
                <span className="truncate">
                  {categoryLabel} · {activeScene.title}
                </span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {aerialScene && activeScene.scene_type !== "aerial" && (
              <button
                type="button"
                onClick={() => goToScene(aerialScene.scene_key)}
                className="hidden items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.06] px-3 py-2 text-[12px] text-white/78 backdrop-blur transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8fd0ad]/60 sm:inline-flex"
              >
                <RotateCcw className="size-3.5" /> 空中总览
              </button>
            )}
            <button
              type="button"
              onClick={() => setPanelOpen((open) => !open)}
              aria-label="场景信息"
              title="场景信息"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-[12px] backdrop-blur transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8fd0ad]/60",
                panelOpen
                  ? "border-[#8fd0ad]/45 bg-[#2e6b52]/30 text-[#d9f7e7]"
                  : "border-white/14 bg-white/[0.06] text-white/78 hover:bg-white/12",
              )}
              aria-pressed={panelOpen}
            >
              <Info className="size-3.5" /> <span className="hidden sm:inline">场景信息</span>
            </button>
            <Link
              to={backTo}
              className="hidden items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.06] px-3 py-2 text-[12px] text-white/78 backdrop-blur transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8fd0ad]/60 md:inline-flex"
            >
              <ArrowLeft className="size-3.5" /> 返回详情
            </Link>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="grid size-9 place-items-center rounded-full border border-white/14 bg-white/[0.06] text-white/80 backdrop-blur transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8fd0ad]/60"
              aria-label={isFullscreen ? "退出全屏" : "全屏"}
              title={isFullscreen ? "退出全屏" : "全屏"}
            >
              {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* 首次进入的概念演示说明 */}
      {disclaimerOpen && (
        <div className="pointer-events-auto absolute top-[92px] left-3 z-30 hidden w-auto max-w-[calc(100%-24px)] rounded-2xl border border-[#e6c98a]/25 bg-[#10251b]/92 p-4 text-[12px] leading-6 text-white/72 shadow-[0_18px_50px_rgba(0,0,0,0.4)] backdrop-blur-xl sm:block md:left-5 md:max-w-md">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[#a8792b]/20 text-[#f1dfb0]">
              <Sparkles className="size-3.5" />
            </span>
            <div className="min-w-0">
              <p className="font-medium text-[#f5ead0]">
                {activeScene.id === -1 ? "全景引擎自检：程序生成的测试全景" : "这是罗田村三维概念演示，不是实景航拍"}
              </p>
              <p className="mt-1">
                {activeScene.id === -1
                  ? "画面由程序生成，仅用于验证等距柱状投影、拖动环视、FOV 缩放与热点投影；它不是罗田村实景，不能作为真实素材使用。"
                  : "场景中的建筑体量、街巷比例与地形均为示意；世大夫第、古街、更楼等文字依据安义县人民政府、方志江西等公开资料。拖动环视，滚轮或双指缩放，点击发光热点进入地面节点。"}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={dismissDisclaimer}
                  className="rounded-full bg-[#b9efd2] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#10251b] transition-colors hover:bg-[#d9f7e7]"
                >
                  知道了
                </button>
                {data.config.data_source_url && (
                  <a
                    href={data.config.data_source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[#9fe0bb] underline underline-offset-4"
                  >
                    查看主要资料来源
                  </a>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={dismissDisclaimer}
              aria-label="关闭说明"
              className="grid size-7 shrink-0 place-items-center rounded-full text-white/45 hover:bg-white/10 hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 全景自检/加载失败等提示 */}
      {notice && (
        <div className="pointer-events-auto absolute top-[92px] right-3 z-40 flex max-w-sm items-start gap-2.5 rounded-xl border border-[#e6c98a]/30 bg-[#2a2114]/95 p-3 text-[11.5px] leading-5 text-[#f1dfb0] shadow-xl backdrop-blur sm:right-5">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <p className="flex-1">{notice}</p>
          <button type="button" onClick={() => setNotice(null)} aria-label="关闭提示" className="text-white/45 hover:text-white">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* 场景切换过渡：加载时轻微压暗，构建完成后淡出 */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 z-20 bg-[#07110d] transition-opacity duration-500",
          isSceneLoading ? "opacity-55" : "opacity-0",
        )}
        aria-hidden
      />

      {/* 场景切换加载指示（不阻断交互） */}
      {isSceneLoading && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#07110d]/72 px-6 py-5 backdrop-blur">
          <span className="size-6 animate-spin rounded-full border-2 border-[#8fd0ad]/30 border-t-[#b9efd2]" />
          <span className="text-[11px] tracking-wide text-white/60">
            {progress > 0 && progress < 1 ? `全景贴图加载 ${Math.round(progress * 100)}%` : "正在切换场景…"}
          </span>
        </div>
      )}

      {panelOpen && (
        <SceneInfoPanel
          scene={activeScene}
          spot={selectedSpot}
          config={data.config}
          targetScene={targetScene}
          onClose={() => {
            setPanelOpen(false)
            setSelectedSpotId(null)
            setSelectedHotspotId(null)
          }}
          onGoScene={(sceneKey) => goToScene(sceneKey, selectedSpot?.id ?? null)}
        />
      )}

      {/* 操作提示 */}
      <div className="pointer-events-none absolute top-1/2 left-3 z-10 hidden -translate-y-1/2 flex-col gap-2 text-[10.5px] text-white/35 lg:flex">
        <span className="inline-flex items-center gap-1.5">
          <Move3d className="size-3.5" /> 拖动环视
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Maximize2 className="size-3.5" /> 滚轮 / 双指缩放
        </span>
      </div>

      <SceneNavigator scenes={scenes} activeScene={activeScene} onSelect={(sceneKey) => goToScene(sceneKey)} />

      {activeScene.id === -1 && (
        <div className="pointer-events-none absolute top-[52%] left-1/2 z-10 -translate-x-1/2 rounded-full border border-[#e6c98a]/40 bg-[#2a2114]/85 px-4 py-1.5 text-[11px] tracking-wide text-[#f1dfb0] backdrop-blur">
          程序生成测试全景 · 非罗田实景
        </div>
      )}
    </div>
  )
}
