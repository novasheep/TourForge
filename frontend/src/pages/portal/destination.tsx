import { useEffect, useMemo, useState } from "react"
import { useParams, Link } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Compass, MessageCircleQuestion, RefreshCw, SlidersHorizontal, Sparkles } from "lucide-react"
import { FavoriteButton } from "@/components/portal/favorite-button"
import { Reveal } from "@/components/portal/reveal"
import { AmapView, type AmapStop } from "@/components/user/amap-view"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { fetchVillage, fetchVillageCultureDocuments, fetchVillageResources, type Resource, type VillageCultureDocument } from "@/lib/user-api"
import { useCachedRoute } from "@/lib/use-cached-route"
import { useAuth } from "@/lib/auth"
import { cn } from "@/lib/utils"

const TYPE_LABEL: Record<string, string> = {
  workshop: "手作体验", culture: "文化讲解", nature: "自然风光",
  cafe: "乡村消费", homestay: "住宿", food: "乡村美食",
}

type SortKey = "default" | "popularity" | "hub" | "nearest"

const SORT_OPTIONS: { key: SortKey; label: string; hint: string }[] = [
  { key: "default", label: "默认排序", hint: "按文化价值" },
  { key: "nearest", label: "距离排序", hint: "距我当前位置" },
  { key: "hub", label: "交通枢纽距离", hint: "距最近车站/地铁" },
  { key: "popularity", label: "热度排序", hint: "按高德评分" },
]

const VILLAGE_CULTURE_SECTIONS = ["村落介绍", "历史文化", "环境格局", "民俗文化", "美食物产", "旅游导览"]

function getDigitalMuseumPanoramaUrl(sourceUrl?: string) {
  if (!sourceUrl) return ""
  try {
    const url = new URL(sourceUrl)
    if (url.origin === "https://pano.gflpark.com" && url.pathname === "/pano/") return url.href
    const match = url.origin === "https://www.dmctv.cn"
      ? url.pathname.match(/^\/main\/villages\/(\d+)\/panorama\.html$/i)
      : null
    // The museum's panorama wrapper blocks third-party framing; embed its own 360 viewer instead.
    return match ? `https://www.dmctv.cn/media/360/${match[1]}/360VR/index.html` : ""
  } catch {
    return ""
  }
}

/** 浏览器定位（失败/拒绝返回 null）。 */
function getCurrentPosition(): Promise<{ longitude: number; latitude: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ longitude: pos.coords.longitude, latitude: pos.coords.latitude }),
      () => resolve(null),
      { timeout: 6000, maximumAge: 300000 },
    )
  })
}

function formatDistance(meters?: number): string {
  const m = Number(meters) || 0
  if (m <= 0) return ""
  return m < 1000 ? `${m} 米` : `${(m / 1000).toFixed(1)} 公里`
}

/** 门户目的地详情：公开可看，以目的地为入口浏览其文旅资源。 */
export default function PortalDestination() {
  const { id } = useParams()
  const villageId = Number(id)
  const { auth } = useAuth()
  const [sort, setSort] = useState<SortKey>("default")
  const [activeCultureSection, setActiveCultureSection] = useState("村落介绍")
  const [origin, setOrigin] = useState<{ longitude: number; latitude: number } | null>(null)
  const [locating, setLocating] = useState(false)

  const { data: village } = useQuery({ queryKey: ["portal", "village", villageId], queryFn: () => fetchVillage(villageId), enabled: !!villageId })
  const { data: cultureDocuments = [], isLoading: cultureLoading, isError: cultureError } = useQuery({
    queryKey: ["portal", "village-culture", villageId],
    queryFn: () => fetchVillageCultureDocuments(villageId),
    enabled: !!villageId,
  })
  const { data: resources = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["portal", "village-resources", villageId, sort, origin?.longitude, origin?.latitude],
    queryFn: () => fetchVillageResources(villageId, { sort, origin }),
    enabled: !!villageId,
  })

  const region = village ? [village.province, village.city, village.district].filter(Boolean).join(" · ") : ""
  const panoramaUrl = getDigitalMuseumPanoramaUrl(cultureDocuments.find((document) => document.title === "360°云游")?.source_url)
    || getDigitalMuseumPanoramaUrl(village?.source_url)
  const conceptCover = !!village?.cover_image_url?.includes("concept")
  const activeCultureDocument = cultureDocuments.find((document) => document.title === activeCultureSection)

  // 地图点位：村落中心 + 已定位资源（按当前排序展示，与列表一致）
  const stops: (AmapStop & { isVillage?: boolean })[] = useMemo(() => {
    const list: (AmapStop & { isVillage?: boolean })[] = []
    if (village?.center_lng && village?.center_lat) {
      list.push({ id: -1, place_name: village.name, longitude: village.center_lng, latitude: village.center_lat, isVillage: true })
    }
    resources.forEach((r) => {
      if (Number(r.longitude) && Number(r.latitude)) {
        list.push({ id: r.id, place_name: r.name, longitude: Number(r.longitude), latitude: Number(r.latitude) })
      }
    })
    return list
  }, [village, resources])

  // 真实道路路线：走数据库缓存；已登录可请求/刷新（scope=村落），未登录只读缓存
  const route = useCachedRoute({
    points: stops.map((s) => ({ name: s.place_name, longitude: Number(s.longitude), latitude: Number(s.latitude) })),
    mode: "driving",
    city: village?.city || "",
    scopeType: "village",
    scopeId: villageId,
    day: 0,
    enabled: !!auth?.token,
    readOnly: !auth?.token,
  })

  async function changeSort(next: SortKey) {
    if (next === "nearest") {
      setLocating(true)
      const pos = origin ?? (await getCurrentPosition())
      setLocating(false)
      if (!pos) {
        // 定位不可用则退回按枢纽距离排序
        setSort("hub")
        return
      }
      setOrigin(pos)
    }
    setSort(next)
  }

  if (!village) {
    return (
      <div className="mx-auto flex min-h-[50vh] w-full max-w-6xl flex-col items-center justify-center px-5 text-center">
        <p className="text-portal-warmgray">{isLoading ? "正在读取目的地…" : "未找到该目的地。"}</p>
        <Link to="/discover" className="portal-ring mt-4 inline-flex items-center gap-1.5 text-portal-forest">
          <ArrowLeft className="size-4" /> 返回发现乡野
        </Link>
      </div>
    )
  }

  return (
    <div className="w-full pb-8 md:pb-12">
      {/* Hero：详情页使用静态封面，资料轮播只放在“村落介绍”栏目内 */}
      <div className="relative -mt-16 w-full overflow-hidden">
        <img src={village.cover_image_url || village.images?.[0]} alt={village.name} className="h-[340px] w-full object-cover md:h-[400px]" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/40 to-transparent" />
        {conceptCover && (
          <span className="pointer-events-none absolute right-5 bottom-5 z-10 rounded-full border border-white/25 bg-black/35 px-3 py-1 text-[10px] tracking-wide text-white/80 backdrop-blur">
            封面为概念示意插画 · 非实景照片
          </span>
        )}
        <div className="pointer-events-none absolute inset-0">
          <div className="pointer-events-none mx-auto flex h-full w-full max-w-6xl flex-col justify-end px-5 pt-24 pb-8 md:px-8 md:pb-12">
            <h1 className="pointer-events-auto w-fit text-[34px] leading-tight font-semibold tracking-tight text-white drop-shadow-sm sm:text-[46px]">
              {village.name}
            </h1>
            {region && <p className="pointer-events-auto w-fit mt-2 text-[15px] text-white/85">{region}</p>}
            <p className="pointer-events-auto line-clamp-2 max-w-2xl mt-3 text-[15px] leading-7 text-white/85">
              {village.description || "该目的地正在补充介绍与资源。"}
            </p>
            <div className="pointer-events-auto mt-5 flex flex-wrap gap-3">
              <Link
                to={`/app/ai?new=1&q=${encodeURIComponent(`帮我规划${village.name}一日游`)}`}
                className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#245741]"
              >
                <Sparkles className="size-4" />
                用 AI 规划此地行程
                <ArrowRight className="size-4" />
              </Link>
              {village.vr_enabled ? (
                <Link
                  to={`/villages/${village.id}/vr?from=${encodeURIComponent(`/destinations/${village.id}`)}`}
                  className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-[#2e6b52] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#245741]"
                >
                  <Compass className="size-4" />
                  进入 VR 云游
                  {/*<span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] tracking-wide">概念演示</span>*/}
                </Link>
              ) : panoramaUrl ? (
                <a
                  href={panoramaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-[#2e6b52] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#245741]"
                >
                  <ArrowUpRight className="size-4" />
                  打开 360°全景
                </a>
              ) : (
                <Link to="/app/ai" className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-white/90 px-5 py-2.5 text-sm font-medium text-portal-ink transition-colors hover:bg-white">
                  <MessageCircleQuestion className="size-4 text-portal-forest" />问 AI 导游
                </Link>
              )}
              <FavoriteButton targetType="village" targetId={village.id} note={village.name} tone="light" withLabel />
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-5 md:px-8">
        {cultureDocuments.length > 0 && (
          <section aria-label="村落文化资料" className="mt-12">
            <div role="tablist" aria-label="村落资料栏目" className="flex gap-4 overflow-x-auto border-b border-portal-line md:gap-7">
              {VILLAGE_CULTURE_SECTIONS.map((section) => (
                <button
                  key={section}
                  type="button"
                  role="tab"
                  aria-selected={activeCultureSection === section}
                  onClick={() => setActiveCultureSection(section)}
                  className={cn(
                    "portal-ring shrink-0 border-b-[3px] px-1 py-3.5 text-lg font-semibold tracking-tight transition-colors sm:text-xl",
                    activeCultureSection === section
                      ? "border-portal-forest text-portal-forest"
                      : "border-transparent text-portal-warmgray hover:text-portal-ink",
                  )}
                >
                  {section}
                </button>
              ))}
            </div>
            <div role="tabpanel" aria-label={activeCultureSection} className="min-h-36 py-7 md:py-10">
              {cultureLoading ? (
                <p className="text-sm text-portal-warmgray">正在读取村落资料…</p>
              ) : cultureError ? (
                <p className="text-sm text-portal-warmgray">村落资料暂时无法加载，请稍后重试。</p>
              ) : activeCultureDocument ? (
                <CultureEditorial document={activeCultureDocument} />
              ) : (
                <p className="text-sm text-portal-warmgray">该栏目暂无已核验资料。</p>
              )}
              {activeCultureSection === "村落介绍" && <>
                <VillageMapPanel stops={stops} route={route} canRefresh={!!auth?.token} />
                <VillageSpotRecommendations
                  resources={resources}
                  isLoading={isLoading}
                  isError={isError}
                  refetch={refetch}
                  locating={locating}
                  sort={sort}
                  villageId={villageId}
                  onSort={changeSort}
                />
              </>}
            </div>
          </section>
        )}

        {!cultureLoading && cultureDocuments.length === 0 && <>
          <VillageMapPanel stops={stops} route={route} canRefresh={!!auth?.token} />
          <VillageSpotRecommendations
            resources={resources}
            isLoading={isLoading}
            isError={isError}
            refetch={refetch}
            locating={locating}
            sort={sort}
            villageId={villageId}
            onSort={changeSort}
          />
        </>}
      </div>
    </div>
  )
}

function VillageSpotRecommendations({ resources, isLoading, isError, refetch, locating, sort, villageId, onSort }: {
  resources: Resource[]
  isLoading: boolean
  isError: boolean
  refetch: () => unknown
  locating: boolean
  sort: SortKey
  villageId: number
  onSort: (next: SortKey) => void
}) {
  return (
    <section className="mt-14">
          <div className="mb-8 flex items-end justify-between gap-4">
            <h2 className="text-[22px] font-semibold tracking-tight sm:text-[26px]">景点推荐</h2>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="排序方式"
                  className="portal-ring text-portal-warmgray hover:text-portal-ink grid size-9 shrink-0 place-items-center rounded-full border border-portal-line bg-white/70 transition-colors"
                >
                  <SlidersHorizontal className={cn("size-4", locating && "animate-pulse")} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {SORT_OPTIONS.map((opt) => (
                  <DropdownMenuItem key={opt.key} onClick={() => onSort(opt.key)} className="flex items-center justify-between gap-3">
                    <span className="flex flex-col">
                      <span className="text-sm">{opt.label}</span>
                      <span className="text-portal-warmgray text-xs">{opt.hint}</span>
                    </span>
                    {sort === opt.key && <Check className="text-portal-forest size-4 shrink-0" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {isLoading ? (
            <p className="text-sm text-portal-warmgray">正在加载…</p>
          ) : isError ? (
            <div className="rounded-xl border border-dashed border-portal-line bg-white/60 px-5 py-8 text-center text-sm text-portal-warmgray">
              景点暂时加载失败，请稍后重试。
              <button type="button" onClick={() => refetch()} className="portal-ring mt-3 inline-flex items-center gap-1.5 text-portal-forest underline underline-offset-4">
                <RefreshCw className="size-3.5" />重新加载
              </button>
            </div>
          ) : resources.length === 0 ? (
            <p className="rounded-xl border border-dashed border-portal-line bg-white/60 px-5 py-8 text-center text-sm text-portal-warmgray">
              该目的地暂未录入景点，欢迎让 AI 伴旅先行了解。
            </p>
          ) : (
            <div className="grid gap-10">
              {resources.map((r, i) => (
                <Reveal key={r.id}>
                  <SpotCard resource={r} villageId={villageId} reverse={i % 2 === 1} sort={sort} />
                </Reveal>
              ))}
            </div>
          )}
    </section>
  )
}

/** 原文按自然段完整呈现；介绍栏目使用独立轮播，其余栏目将原始图片穿插在正文中。 */
function CultureEditorial({ document }: { document: VillageCultureDocument }) {
  const paragraphs = document.content.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
  const images = document.images || []

  if (document.title === "村落介绍") {
    const lead = document.content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 3)
    const bodyStart = lead[2] ? document.content.indexOf(lead[2]) + lead[2].length : 0
    const body = document.content.slice(bodyStart).trim().split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
    const propertyBlock = body.find((part) => part.startsWith("村落属性：")) || ""
    const properties = propertyBlock.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
      const separator = line.indexOf("：")
      return separator < 0 ? null : { label: line.slice(0, separator), value: line.slice(separator + 1) }
    }).filter((item): item is { label: string; value: string } => !!item)
    const featuredLabels = ["户籍人口", "常住人口", "村庄占地面积", "村集体年收入", "村民人均年收入"]
    const featuredProperties = featuredLabels.map((label) => properties.find((item) => item.label === label)).filter((item): item is { label: string; value: string } => !!item)
    const secondaryProperties = properties.filter((item) => !featuredLabels.includes(item.label))
    const prose = body.filter((part) => part !== propertyBlock)
    return (
      <article>
        <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
          <div className="min-w-0">
            {lead[0] && <p className="mb-3 text-base font-medium tracking-[0.12em] text-portal-clay">{lead[0]}</p>}
            {lead[1] && <h2 className="mb-4 text-3xl font-semibold tracking-wide text-portal-ink md:text-4xl">{lead[1]}</h2>}
            {lead[2] && <p className="mb-5 text-xl font-medium leading-9 text-portal-forest md:text-2xl">{lead[2]}</p>}
            {prose.slice(0, 2).map((paragraph, index) => <CultureParagraph key={index} text={paragraph} />)}
          </div>
          {!!images.length && (
            <CultureIntroCarousel images={images} />
          )}
        </div>
        <div className="mt-8 grid gap-x-12 gap-y-1 lg:grid-cols-2">
          {prose.slice(2).map((paragraph, index) => <CultureParagraph key={index + 2} text={paragraph} />)}
        </div>
        {featuredProperties.length > 0 && <dl className="mt-8 grid grid-cols-2 gap-x-5 gap-y-5 border-y border-portal-line py-6 sm:grid-cols-3 lg:grid-cols-5">
          {featuredProperties.map((item) => <div key={item.label} className="min-w-0">
            <dt className="text-sm text-portal-warmgray">{item.label}</dt>
            <dd className="mt-1.5 text-lg font-semibold tracking-tight text-portal-ink md:text-xl">{item.value}</dd>
          </div>)}
        </dl>}
        {secondaryProperties.length > 0 && <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm leading-6 text-portal-warmgray">
          {secondaryProperties.map((item) => <li key={item.label}><span className="text-portal-ink/75">{item.label}：</span>{item.value}</li>)}
        </ul>}
      </article>
    )
  }

  const imageStep = Math.max(1, Math.floor(paragraphs.length / Math.max(1, images.length)))
  let imageIndex = 0
  const content = paragraphs.map((paragraph, index) => {
    const isHeading = paragraph.length <= 18 && !/[。！？；]/.test(paragraph)
    const image = !isHeading && (index + 1) % imageStep === 0 ? images[imageIndex++] : undefined
    if (image) {
      return <CultureStoryRow key={`story-${index}`} text={paragraph} image={image} reverse={imageIndex % 2 === 0} />
    }
    return (
      <div key={`paragraph-${index}`} className={isHeading ? "pt-5 first:pt-0" : ""}>
        {isHeading ? (
          <h3 className="mb-2 text-xl font-semibold tracking-wide text-portal-forest md:text-2xl">{paragraph}</h3>
        ) : <CultureParagraph text={paragraph} />}
      </div>
    )
  })
  return (
    <article className="mx-auto max-w-5xl">
      {content}
      {images.slice(imageIndex).length > 0 && (
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {images.slice(imageIndex).map((image) => <CultureFigure key={image.url} image={image} />)}
        </div>
      )}
    </article>
  )
}

function VillageMapPanel({ stops, route, canRefresh }: { stops: (AmapStop & { isVillage?: boolean })[]; route: ReturnType<typeof useCachedRoute>; canRefresh: boolean }) {
  return (
    <div className="mb-10 overflow-hidden rounded-2xl border border-portal-line bg-white/60">
      {stops.length > 0 ? (
        <div className="relative h-[320px] w-full md:h-[460px]">
          <AmapView stops={stops} showLabels showAuxiliary routePolylines={route.polylines} />
          {canRefresh && stops.length >= 2 && (
            <button type="button" onClick={route.refresh} disabled={route.refreshing} aria-label="刷新路线" title={route.refreshing ? "正在重新规划…" : route.cached ? "已用缓存 · 点击刷新" : "刷新路线"} className="map-ctrl absolute top-2 right-2 z-10 grid size-9 place-items-center">
              <RefreshCw className={cn("size-4", route.refreshing && "animate-spin")} />
            </button>
          )}
        </div>
      ) : (
        <div className="portal-terrain grid h-[320px] place-items-center text-sm text-portal-warmgray md:h-[460px]">位置信息待补全</div>
      )}
    </div>
  )
}

function CultureStoryRow({ text, image, reverse }: { text: string; image: VillageCultureDocument["images"][number]; reverse: boolean }) {
  return (
    <div className={cn("my-7 grid items-center gap-5 rounded-2xl bg-[#f0f2ed] p-3 md:my-9 md:gap-8 md:p-5 lg:grid-cols-2", reverse && "lg:[&>figure]:order-2")}>
      <div className="px-2 py-2 md:px-4"><CultureParagraph text={text} /></div>
      <figure className="relative overflow-hidden rounded-xl">
        <img src={image.url} alt={image.caption} loading="lazy" className="aspect-[16/10] w-full object-cover" />
        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pb-3 pt-9 text-sm text-white">{image.caption}</figcaption>
      </figure>
    </div>
  )
}

function CultureIntroCarousel({ images }: { images: VillageCultureDocument["images"] }) {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (images.length < 2) return
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % images.length), 5000)
    return () => window.clearInterval(timer)
  }, [images.length])
  if (!images.length) return null
  const current = images[index]
  const shift = (delta: number) => setIndex((currentIndex) => (currentIndex + delta + images.length) % images.length)
  return (
    <div className="overflow-hidden rounded-2xl bg-[#e9eee8] shadow-sm">
      <div className="group relative h-[280px] md:h-[370px]">
        <img src={current.url} alt={current.caption || "村落影像"} className="h-full w-full object-cover" />
        {images.length > 1 && <>
          <button type="button" aria-label="上一张村落介绍图片" onClick={() => shift(-1)} className="portal-ring absolute left-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"><ChevronLeft className="size-6" /></button>
          <button type="button" aria-label="下一张村落介绍图片" onClick={() => shift(1)} className="portal-ring absolute right-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"><ChevronRight className="size-6" /></button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-full bg-black/30 px-2.5 py-1.5">
            {images.map((image, dot) => <button key={image.url} type="button" aria-label={`查看第 ${dot + 1} 张图片`} aria-current={dot === index} onClick={() => setIndex(dot)} className={cn("size-2 rounded-full transition-colors", dot === index ? "bg-white" : "bg-white/50")} />)}
          </div>
        </>}
      </div>
      <p className="px-4 py-3 text-sm text-portal-warmgray">{current.caption || "村落影像"}</p>
    </div>
  )
}

function CultureParagraph({ text }: { text: string }) {
  return <p className="mb-5 whitespace-pre-line text-[17px] leading-[2.05] text-[#4c5750] md:text-[18px]">{text}</p>
}

function CultureFigure({ image, reverse = false }: { image: { url: string; caption: string }; reverse?: boolean }) {
  return (
    <figure className={cn("relative my-5 overflow-hidden rounded-2xl", reverse && "sm:col-start-2")}>
      <img src={image.url} alt={image.caption} loading="lazy" className="aspect-[16/9] w-full rounded-2xl object-cover" />
      <figcaption className="px-2 pt-2 text-sm text-portal-warmgray">{image.caption}</figcaption>
    </figure>
  )
}

/** 错落图文景点卡片：左右交替（图左文右 / 图右文左），点击进入详情页。 */
function SpotCard({ resource, villageId, reverse, sort }: { resource: Resource; villageId: number; reverse: boolean; sort: SortKey }) {
  const colors = ["from-[#2f6b4f] to-[#7ba98c]", "from-[#3d6b7a] to-[#8fb7c2]", "from-[#7a5c3d] to-[#c2ac8f]", "from-[#5c4a7a] to-[#a89fc2]"]
  const grad = colors[resource.id % colors.length]
  const hot = Number(resource.popularity_score) || 0
  const hubDist = formatDistance(resource.hub_distance_meters)
  const myDist = formatDistance(resource.distance_meters)
  const showMyDist = sort === "nearest" && !!myDist
  const showHubDist = !showMyDist && !!hubDist
  return (
    <Link
      to={`/destinations/${villageId}/spots/${resource.id}`}
      className={cn(
        "portal-ring group grid items-center gap-6 md:grid-cols-2 md:gap-10",
        reverse && "md:[&>*:first-child]:order-2",
      )}
    >
      {resource.cover_image_url ? (
        <img
          src={resource.cover_image_url}
          alt={resource.name}
          loading="lazy"
          className="aspect-[4/3] w-full rounded-2xl object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div className={`flex aspect-[4/3] w-full items-end rounded-2xl bg-gradient-to-br ${grad} p-5 transition-transform duration-500 group-hover:scale-[1.03]`}>
          <span className="text-lg font-semibold text-white/90">{resource.name}</span>
        </div>
      )}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-portal-clay text-xs font-medium tracking-wide">
            {TYPE_LABEL[resource.resource_type] || "在地景点"}
          </span>
          {hot > 0 && (
            <span className="inline-flex items-center rounded-full bg-[#f59e0b]/12 px-2 py-0.5 text-xs font-medium text-[#b45309]">
              ★ {hot.toFixed(1)}
            </span>
          )}
          {showMyDist && (
            <span className="text-portal-warmgray bg-portal-forest/8 rounded-full px-2 py-0.5 text-xs">距我 {myDist}</span>
          )}
          {showHubDist && (
            <span className="text-portal-warmgray bg-portal-forest/8 rounded-full px-2 py-0.5 text-xs">
              距{resource.hub_type || "车站"} {hubDist}
            </span>
          )}
        </div>
        <h3 className="mt-2 text-[22px] font-semibold leading-snug">{resource.name}</h3>
        <p className="mt-3 line-clamp-3 text-[15px] leading-7 text-portal-warmgray">{resource.description}</p>
        {resource.address && <p className="mt-3 text-xs text-portal-warmgray/90">{resource.address}</p>}
        <span className="text-portal-forest mt-4 inline-flex items-center gap-1 text-sm font-medium">
          查看详情 <ArrowUpRight className="size-4" />
        </span>
      </div>
    </Link>
  )
}
