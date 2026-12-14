import { useCallback, useMemo, useRef, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ArrowUpRight, Compass, Map as MapIcon, LayoutGrid, Search, SlidersHorizontal } from "lucide-react"
import { SmartImage } from "@/components/portal/smart-image"
import { Reveal } from "@/components/portal/reveal"
import { AmapView, type AmapStop, type AmapViewHandle } from "@/components/user/amap-view"
import { searchVillages, type Village } from "@/lib/user-api"
import { cn } from "@/lib/utils"
import { RegionFilter, ALL_REGIONS, matchesRegion, type RegionSelection } from "@/components/common/region-filter"
import { ResourceProvinceMap } from "@/components/admin/resource-province-map"
import { MapZoomControls } from "@/components/common/map-zoom-controls"

const CATEGORIES = [
  { key: "all", label: "全部" },
  { key: "village", label: "村落" },
  { key: "scenic", label: "景区" },
]

import { useI18n } from "@/lib/i18n"

export default function PortalDiscover() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [keyword, setKeyword] = useState(params.get("q") || "")
  const [submitted, setSubmitted] = useState(params.get("q") || "")
  const [category, setCategory] = useState("all")
  const [view, setView] = useState<"grid" | "map" | "province">("grid")
  const [filterOpen, setFilterOpen] = useState(false)
  const [region, setRegion] = useState<RegionSelection>(ALL_REGIONS)
  const selectProvince = useCallback((province: string) => setRegion({ province, city: "", district: "" }), [])
  const amapRef = useRef<AmapViewHandle>(null)

  const { data: villages = [], isLoading } = useQuery({
    queryKey: ["portal", "discover", submitted],
    queryFn: () => searchVillages(submitted),
  })

  const filtered = useMemo(
    () => villages.filter((v) => matchesRegion(v, region) && (category === "all" || (v.village_type || "village") === category)),
    [villages, category, region],
  )

  // 有坐标的村落 → 地图点位
  const stops: (AmapStop & { village: Village })[] = useMemo(
    () =>
      filtered
        .filter((v) => Number((v as any).center_lng) && Number((v as any).center_lat))
        .map((v) => ({
          id: v.id,
          place_name: v.name,
          longitude: Number((v as any).center_lng),
          latitude: Number((v as any).center_lat),
          village: v,
        })),
    [filtered],
  )

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 md:px-8 md:py-14">
      <header className="max-w-2xl">
        {/*<p className="text-sm font-medium tracking-wide text-portal-forest">发现乡野</p>*/}
        <h1 className="mt-3 text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-[38px]">
          {t("discover.title")}
        </h1>
        <p className="mt-4 text-[16px] leading-8 text-portal-warmgray">
          {t("discover.desc")}
        </p>
      </header>

      {/* 搜索 + 分类 */}
      <div className="mt-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex w-full max-w-lg items-center gap-2">
        <div className="portal-ring flex min-w-0 flex-1 items-center gap-2 rounded-full border border-portal-line bg-white px-4 py-1">
          <Search className="size-4 shrink-0 text-portal-warmgray" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && setSubmitted(keyword)}
            placeholder="搜索村名、地区或文化标签"
            className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none placeholder:text-portal-warmgray/80"
          />
          {keyword && (
            <button type="button" onClick={() => { setSubmitted(keyword) }} className="shrink-0 rounded-full px-3 py-1 text-sm text-portal-forest">
              搜索
            </button>
          )}
        </div>
        <button type="button" aria-label="地区筛选" aria-expanded={filterOpen} aria-controls="discover-region-filter" onClick={() => setFilterOpen((v) => !v)} className={cn("portal-ring grid size-10 shrink-0 place-items-center rounded-full border", filterOpen || region.province ? "border-portal-forest bg-portal-forest text-white" : "border-portal-line bg-white text-portal-ink")}><SlidersHorizontal className="size-4" /></button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCategory(c.key)}
                className={cn(
                  "portal-ring rounded-full px-3.5 py-1.5 text-sm transition-colors",
                  category === c.key ? "bg-portal-forest text-white" : "bg-portal-forest/8 text-portal-ink/70 hover:bg-portal-forest/14",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={view === "grid" ? "地图视图" : "网格视图"}
            onClick={() => setView((v) => (v === "grid" ? "map" : "grid"))}
            className="portal-ring grid size-9 shrink-0 place-items-center rounded-full border border-portal-line text-portal-warmgray hover:text-portal-ink"
          >
            {view === "grid" ? <MapIcon className="size-4" /> : <LayoutGrid className="size-4" />}
          </button>
          <button type="button" aria-pressed={view === "province"} onClick={() => setView((v) => v === "province" ? "grid" : "province")} className="portal-ring rounded-full border border-portal-line px-3 py-1.5 text-sm">全国地图</button>
        </div>
      </div>

      {filterOpen && <div id="discover-region-filter" className="mt-6"><RegionFilter value={region} onChange={setRegion} rows={villages} /></div>}
      {view === "province" && <div className="mt-6"><ResourceProvinceMap villages={villages} province={region.province} onSelect={selectProvince} /></div>}
      {/* 内容 */}
      {view === "map" ? (
        stops.length === 0 ? (
          <div className="mt-10 grid min-h-[360px] place-items-center rounded-2xl border border-dashed border-portal-line bg-white/60 text-center">
            <div>
              <MapIcon className="mx-auto size-6 text-portal-sage" />
              <p className="mt-3 text-sm text-portal-warmgray">当前筛选下暂无可定位的目的地。</p>
            </div>
          </div>
        ) : (
          <div className="mt-10 overflow-hidden rounded-2xl border border-portal-line bg-white">
            <div className="relative h-[420px] md:h-[560px]">
              <AmapView ref={amapRef} stops={stops} showAuxiliary showLabels connectStops={false} onSelect={(id) => navigate(`/destinations/${id}`)} />
              <MapZoomControls onZoomIn={() => amapRef.current?.zoomIn()} onZoomOut={() => amapRef.current?.zoomOut()} />
            </div>
            <p className="text-portal-warmgray border-t border-portal-line px-4 py-2.5 text-xs">点击村落标记进入目的地详情；仅展示位置，不连接为旅行路线。</p>
          </div>
        )
      ) : isLoading ? (
        <div className="mt-12 grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i}>
              <div className="portal-terrain aspect-[4/3] w-full animate-pulse rounded-xl" />
              <div className="mt-3.5 h-4 w-1/2 animate-pulse rounded bg-portal-line" />
              <div className="mt-2 h-3 w-2/3 animate-pulse rounded bg-portal-line/70" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-portal-line bg-white/60 px-6 py-16 text-center">
          <p className="font-medium">没有找到与「{submitted || "当前分类"}」匹配的目的地</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-portal-warmgray">
            换个关键词，或让 <Link to="/app/ai" className="text-portal-forest hover:underline">AI 伴旅</Link> 帮你发现附近的目的地。
          </p>
        </div>
      ) : (
        <div className="mt-12 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((v, i) => (
            <Reveal key={v.id} delay={(i % 3) * 60}>
              <DiscoverCard village={v} />
            </Reveal>
          ))}
        </div>
      )}
    </div>
  )
}

function DiscoverCard({ village }: { village: Village }) {
  const region = village.region_display || [village.province, village.city, village.district].filter(Boolean).join(" ")
  return (
    <div className="group relative">
      <Link to={`/destinations/${village.id}`} className="portal-ring block">
        <SmartImage
          src={village.cover_image_url}
          alt={village.name}
          className="aspect-[4/3] w-full rounded-xl"
          imgClassName="transition-transform duration-500 group-hover:scale-[1.04]"
        />
        <div className="mt-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-medium">{village.name}</h3>
            <p className="mt-1 truncate text-sm text-portal-warmgray">{region || "乡村目的地"}</p>
            {village.description && <p className="mt-2 line-clamp-2 text-sm leading-6 text-portal-warmgray/90">{village.description}</p>}
          </div>
          <ArrowUpRight className="mt-1 size-4 shrink-0 text-portal-sage transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-portal-forest" />
        </div>
      </Link>
      {/*{village.vr_enabled && (
        <Link
          to={`/villages/${village.id}/vr?from=${encodeURIComponent(`/destinations/${village.id}`)}`}
          onClick={(event) => event.stopPropagation()}
          className="portal-ring absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-white/25 bg-[#10251b]/82 px-2.5 py-1 text-[11px] font-medium text-[#d9f7e7] shadow-lg backdrop-blur transition-colors hover:bg-[#1d5a41]"
          aria-label={`进入${village.name} VR 云游`}
        >
          <Compass className="size-3" />
          VR 云游
        </Link>
      )}*/}
    </div>
  )
}
