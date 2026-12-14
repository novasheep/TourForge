import { useMemo, useState } from "react"
import { Landmark, LayoutGrid, Mountain, Play, Sprout, Trees } from "lucide-react"
import type { VrScene } from "@/lib/vr-api"
import { cn } from "@/lib/utils"

const CATEGORY_META: Record<string, { label: string; icon: typeof Mountain; gradient: string }> = {
  aerial: { label: "空中全景", icon: Mountain, gradient: "from-[#173b2d] via-[#2d5b45] to-[#749b77]" },
  architecture: { label: "传统建筑", icon: Landmark, gradient: "from-[#3a2d20] via-[#6b5638] to-[#b39a6f]" },
  environment: { label: "历史环境要素", icon: Trees, gradient: "from-[#203e33] via-[#3f6a55] to-[#8fb79a]" },
}

const TAB_ORDER = ["all", "aerial", "architecture", "environment"]

interface SceneNavigatorProps {
  scenes: VrScene[]
  activeScene: VrScene
  onSelect: (sceneKey: string) => void
}

function SceneThumb({ scene, active, onClick }: { scene: VrScene; active: boolean; onClick: () => void }) {
  const meta = CATEGORY_META[scene.category] || CATEGORY_META.environment
  const Icon = meta.icon
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "group relative w-[128px] shrink-0 overflow-hidden rounded-xl border text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b9efd2]/70 sm:w-[152px]",
        active
          ? "border-[#b9efd2]/70 ring-1 ring-[#b9efd2]/50"
          : "border-white/12 hover:border-white/30",
      )}
    >
      <div className={cn("relative h-[72px] w-full bg-gradient-to-br sm:h-[82px]", meta.gradient)}>
        {scene.thumbnail_url ? (
          <img src={scene.thumbnail_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <>
            <div className="absolute inset-0 opacity-30 [background-image:linear-gradient(115deg,transparent_0_18px,rgba(255,255,255,0.18)_18px_19px,transparent_19px_38px)]" />
            <Icon className="absolute right-2.5 bottom-2 size-7 text-white/45" strokeWidth={1.2} />
            <span className="absolute top-2 left-2.5 rounded bg-black/25 px-1.5 py-0.5 text-[9px] tracking-widest text-white/70">
              {scene.is_demo ? "概念演示" : "实景场景"}
            </span>
          </>
        )}
        {active && (
          <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-[#b9efd2] text-[#10251b]">
            <Play className="size-2.5 fill-current" />
          </span>
        )}
      </div>
      <div className="bg-[#0b1712]/92 px-2.5 py-2">
        <p className={cn("truncate text-[12px] font-medium", active ? "text-[#d9f7e7]" : "text-white/80")}>
          {scene.title}
        </p>
        <p className="mt-0.5 truncate text-[10px] text-white/40">
          {meta.label} · {scene.scene_type === "aerial" ? "俯瞰" : "地面视角"}
        </p>
      </div>
    </button>
  )
}

export function SceneNavigator({ scenes, activeScene, onSelect }: SceneNavigatorProps) {
  const [tab, setTab] = useState<string>("all")
  const filtered = useMemo(() => {
    const sorted = [...scenes].sort((a, b) => a.sort_order - b.sort_order)
    return tab === "all" ? sorted : sorted.filter((scene) => scene.category === tab)
  }, [scenes, tab])

  return (
    <section className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#07110d] via-[#07110d]/88 to-transparent px-3 pt-8 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-5">
      <div className="mx-auto w-full max-w-6xl">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] text-white/45">
            <Sprout className="size-3.5 text-[#8fd0ad]" />
            <span className="text-white/75">当前节点</span>
            <span className="text-white/35">/</span>
            <span className="text-[#c9f3dd]">{activeScene.title}</span>
            <span className="hidden max-w-md truncate text-white/30 md:inline">— {activeScene.description}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="场景分类">
            {TAB_ORDER.map((key) => {
              const meta = key === "all" ? null : CATEGORY_META[key]
              const Icon = meta?.icon || LayoutGrid
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b9efd2]/60",
                    tab === key
                      ? "border-[#b9efd2]/50 bg-[#b9efd2]/15 text-[#d9f7e7]"
                      : "border-white/10 text-white/50 hover:border-white/25 hover:text-white/80",
                  )}
                >
                  <Icon className="size-3" />
                  {meta?.label || "全部"}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
          {filtered.map((scene) => (
            <SceneThumb
              key={scene.id}
              scene={scene}
              active={scene.id === activeScene.id}
              onClick={() => onSelect(scene.scene_key)}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
