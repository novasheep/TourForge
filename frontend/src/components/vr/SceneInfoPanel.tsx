import { ArrowRight, ExternalLink, Info, MapPin, ShieldCheck, X } from "lucide-react"
import type { VrConfig, VrScene, VrSpot } from "@/lib/vr-api"
import { cn } from "@/lib/utils"

const CATEGORY_LABEL: Record<string, string> = {
  aerial: "空中全景",
  architecture: "传统建筑",
  environment: "历史环境要素",
  street: "古街巷",
  village: "村落",
}

const VERIFICATION_LABEL: Record<string, string> = {
  verified: "坐标已核验",
  source_confirmed: "资料来源已确认",
  pending: "坐标待核实",
}

interface SceneInfoPanelProps {
  scene: VrScene
  spot: VrSpot | null
  config: VrConfig
  targetScene: VrScene | null
  onClose: () => void
  onGoScene: (sceneKey: string) => void
}

export function SceneInfoPanel({ scene, spot, config, targetScene, onClose, onGoScene }: SceneInfoPanelProps) {
  const verified = !!spot && spot.longitude !== null && spot.latitude !== null
  const status = spot?.verification_status || "pending"
  const title = spot?.name || scene.title
  const description = spot?.description || scene.description
  const category = spot?.category || scene.category
  const isEngineTest = scene.scene_key === "engine-test-panorama"

  return (
    <aside
      className="pointer-events-auto absolute inset-x-3 bottom-[244px] z-30 max-h-[34vh] overflow-y-auto rounded-2xl border border-white/12 bg-[#0b1712]/90 p-4 text-white shadow-[0_18px_50px_rgba(0,0,0,0.38)] backdrop-blur-xl md:inset-x-auto md:top-24 md:right-6 md:bottom-auto md:max-h-[calc(100dvh-24rem)] md:w-[380px] md:p-5"
      aria-label="景点信息"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#8fd0ad]/30 bg-[#2e6b52]/25 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-[#bfe8d2]">
              {CATEGORY_LABEL[category] || "在地景点"}
            </span>
            {spot?.heritage_level && (
              <span className="rounded-full border border-[#e6c98a]/30 bg-[#a8792b]/20 px-2.5 py-0.5 text-[11px] text-[#f1dfb0]">
                {spot.heritage_level}
              </span>
            )}
          </div>
          <h2 className="mt-2.5 text-xl leading-snug font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 text-[11px] text-white/50">所属场景：{scene.title}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭信息卡片"
          className="grid size-8 shrink-0 place-items-center rounded-full border border-white/12 text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8fd0ad]/60"
        >
          <X className="size-4" />
        </button>
      </div>

      <p className="mt-3.5 text-[13.5px] leading-7 text-white/78">{description}</p>

      {spot && (
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.045] p-3.5">
          <div className="flex items-center gap-2 text-[12px] font-medium">
            <span
              className={cn(
                "inline-flex size-1.5 rounded-full",
                verified ? "bg-[#8fd0ad]" : "bg-[#e6c98a]",
              )}
            />
            <span className={verified ? "text-[#bfe8d2]" : "text-[#f1dfb0]"}>
              {VERIFICATION_LABEL[status] || status}
            </span>
          </div>
          {verified ? (
            <>
              <p className="mt-2 font-mono text-[13px] tracking-tight text-white/85">
                {spot.longitude?.toFixed(6)}, {spot.latitude?.toFixed(6)}
              </p>
              <p className="mt-1 text-[11px] text-white/50">
                {spot.coordinate_system} · {spot.accuracy_level === "amap_poi" ? "高德地图 POI" : spot.accuracy_level}
                {spot.amap_poi_id ? ` · ${spot.amap_poi_id}` : ""}
              </p>
            </>
          ) : (
            <p className="mt-2 text-[11.5px] leading-5 text-white/55">
              该点位暂未找到可靠的公开经纬度，数据库保持 NULL；未使用景区中心点或其他建筑坐标代替。
            </p>
          )}
          {spot.source_url && (
            <a
              href={spot.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 inline-flex items-center gap-1.5 text-[11.5px] text-[#9fe0bb] underline underline-offset-4 hover:text-[#c9f3dd]"
            >
              查看资料来源 <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      )}

      {!spot && (
        <div className="mt-4 space-y-2.5 rounded-xl border border-white/10 bg-white/[0.045] p-3.5 text-[11.5px] leading-5 text-white/60">
          {isEngineTest ? (
            <>
              <p className="flex items-start gap-2 text-[#f1dfb0]">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                该全景图由 Canvas 程序生成，仅用于验证 360° 播放、拖动、FOV 缩放与热点投影链路。
              </p>
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[#8fd0ad]" />
                支持实时拖拽环视、缩放与热点漫游；后续导入实拍 360° 全景图后，将数据库 render_mode 切换为 panorama_360 即可无缝升级。
              </p>
            </>
          ) : (
            <>
              <p className="flex items-start gap-2">
                <Info className="mt-0.5 size-3.5 shrink-0 text-[#8fd0ad]" />
                本场景为程序化三维概念演示，建筑体量、街巷比例与地形均为示意，不是实景航拍或测绘成果。
              </p>
              {config.longitude !== null && config.latitude !== null && (
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#8fd0ad]" />
                  村落参考点 {config.longitude.toFixed(6)}, {config.latitude.toFixed(6)}（{config.coordinate_system}）
                </p>
              )}
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[#8fd0ad]" />
                坐标与史实资料均标注来源；未核实字段保持待核实状态。
              </p>
            </>
          )}
        </div>
      )}

      {targetScene && (
        <button
          type="button"
          onClick={() => onGoScene(targetScene.scene_key)}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#8fd0ad] px-4 py-2.5 text-[13px] font-semibold text-[#10251b] transition-colors hover:bg-[#b9efd2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          进入 {targetScene.title} <ArrowRight className="size-4" />
        </button>
      )}

      <p className="mt-3 text-center text-[10px] tracking-wide text-white/30">
        文字依据公开资料 · 三维场景为概念演示
      </p>
    </aside>
  )
}
