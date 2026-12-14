import { forwardRef, useImperativeHandle, useRef } from "react"
import { ArrowUpRight, Info, MoveUpRight } from "lucide-react"
import type { VrHotspot } from "@/lib/vr-api"
import type { ProjectedHotspot } from "./three/types"
import { cn } from "@/lib/utils"

export interface HotspotLayerHandle {
  update: (items: ProjectedHotspot[]) => void
}

interface HotspotLayerProps {
  hotspots: VrHotspot[]
  onHotspotClick: (hotspot: VrHotspot) => void
}

/**
 * 3D 热点的 DOM 叠加层。位置由 Three.js 引擎逐帧投影后通过 ref 直接写入 style，
 * 避免 60fps setState 导致 React 整页重渲染。
 */
export const HotspotLayer = forwardRef<HotspotLayerHandle, HotspotLayerProps>(
  function HotspotLayer({ hotspots, onHotspotClick }, ref) {
    const elements = useRef(new Map<number, HTMLButtonElement>())

    useImperativeHandle(ref, () => ({
      update(items) {
        for (const item of items) {
          const element = elements.current.get(item.id)
          if (!element) continue
          element.style.transform = `translate3d(${item.x}px, ${item.y}px, 0) translate(-50%, -50%)`
          element.style.opacity = item.visible ? "1" : "0"
          element.style.pointerEvents = item.visible ? "auto" : "none"
          element.style.zIndex = String(Math.max(1, Math.round(1200 - item.depth * 4)))
        }
      },
    }))

    return (
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-live="polite">
        {hotspots.map((hotspot) => {
          const isNav = hotspot.hotspot_type === "scene_nav"
          return (
            <button
              key={hotspot.id}
              ref={(element) => {
                if (element) elements.current.set(hotspot.id, element)
                else elements.current.delete(hotspot.id)
              }}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onHotspotClick(hotspot)
              }}
              className="group absolute top-0 left-0 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 opacity-0 transition-opacity duration-200 focus-visible:outline-none"
              style={{ transform: "translate3d(-200px, -200px, 0) translate(-50%, -50%)" }}
              aria-label={`${hotspot.label}${isNav ? "，进入该场景" : "，查看介绍"}`}
            >
              <span
                className={cn(
                  "relative grid size-9 place-items-center rounded-full border shadow-[0_6px_24px_rgba(0,0,0,0.35)] backdrop-blur-sm transition-transform duration-200 group-hover:scale-110 group-focus-visible:scale-110",
                  isNav
                    ? "border-[#c9f3dd]/80 bg-[#1d5a41]/90 text-[#eafff4]"
                    : "border-[#f3dfae]/80 bg-[#5b4720]/90 text-[#fff3d1]",
                )}
              >
                {isNav ? <MoveUpRight className="size-4.5" /> : <Info className="size-4.5" />}
                {isNav && (
                  <span className="absolute inset-0 -z-10 animate-ping rounded-full border border-[#8fd0ad]/40" />
                )}
                {isNav && (
                  <ArrowUpRight className="absolute -right-1 -bottom-1 size-3 rounded-full bg-[#0d1a15] p-0.5 text-[#9fe0bb]" />
                )}
              </span>
              <span className="max-w-44 truncate rounded-full border border-white/15 bg-[#0b1712]/85 px-2.5 py-1 text-[11px] font-medium tracking-wide text-white shadow-lg backdrop-blur">
                {hotspot.label}
              </span>
            </button>
          )
        })}
      </div>
    )
  },
)
