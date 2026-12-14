import { useEffect, useRef, useState } from "react"
import type { VrHotspot, VrScene } from "@/lib/vr-api"
import { VrEngine } from "./three/engine"
import { HotspotLayer, type HotspotLayerHandle } from "./HotspotLayer"

interface VRViewerProps {
  scene: VrScene
  hotspots: VrHotspot[]
  onHotspotClick: (hotspot: VrHotspot) => void
  onReady: () => void
  onError: (message: string) => void
  onProgress?: (value: number) => void
}

/**
 * Three.js 渲染容器。React 只负责挂载/卸载、DOM 热点与场景切换，
 * 渲染循环、相机、输入与资源释放都封装在 VrEngine 中。
 */
export function VRViewer({ scene, hotspots, onHotspotClick, onReady, onError, onProgress }: VRViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<VrEngine | null>(null)
  const hotspotLayerRef = useRef<HotspotLayerHandle | null>(null)
  const [initError, setInitError] = useState<string | null>(null)

  const hotpotClickRef = useRef(onHotspotClick)
  const readyRef = useRef(onReady)
  const errorRef = useRef(onError)
  const progressRef = useRef(onProgress)
  hotpotClickRef.current = onHotspotClick
  readyRef.current = onReady
  errorRef.current = onError
  progressRef.current = onProgress

  const hotspotsRef = useRef(hotspots)
  hotspotsRef.current = hotspots

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let engine: VrEngine
    try {
      engine = new VrEngine(container, {
        onProject: (items) => hotspotLayerRef.current?.update(items),
        onHotspotClick: (id) => {
          const hotspot = hotspotsRef.current.find((item) => item.id === id)
          if (hotspot) hotpotClickRef.current(hotspot)
        },
        onReady: () => readyRef.current(),
        onError: (message) => errorRef.current(message),
        onProgress: (value) => progressRef.current?.(value),
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : "WebGL 初始化失败"
      setInitError(message)
      errorRef.current(`三维渲染初始化失败：${message}`)
      return
    }
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
    }
    // Engine 只创建一次；场景切换通过下方 effect 调用 loadScene。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    void engine.loadScene(scene, hotspots)
    // hotspots 的引用随数据/场景切换变化，必须重新加载场景标记。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene.id, scene, hotspots])

  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="absolute inset-0" />
      <HotspotLayer ref={hotspotLayerRef} hotspots={hotspots} onHotspotClick={onHotspotClick} />
      {initError && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-[#07110d]/92 p-6 text-center">
          <div className="max-w-sm">
            <p className="text-[15px] font-medium text-[#f1dfb0]">三维渲染初始化失败</p>
            <p className="mt-2 text-[12px] leading-6 text-white/55">
              当前浏览器或显卡未能创建 WebGL 上下文。请开启硬件加速后刷新，或返回村庄详情继续浏览图文资料。
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-full bg-[#b9efd2] px-4 py-2 text-[12px] font-semibold text-[#10251b]"
            >
              重新加载
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
