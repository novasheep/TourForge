import { useEffect, useMemo, useRef, useState } from "react"
import { useParams, Link, useSearchParams } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, CloudSun, Copy, Eye, GripVertical, List, Loader2, Map as MapIcon, MapPin, MapPinned, Maximize2, MessageSquare, MoreVertical, Navigation, Pencil, Plus, RefreshCw, RotateCcw, Search, Share2, Sparkles, Star, Trash2, Wallet, X } from "lucide-react"
import { api } from "@/lib/api"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { MarkdownMessage } from "@/components/user/markdown"
import { confirmDialog } from "@/components/common/confirm-dialog"
import { ShareToCommunityModal } from "@/components/user/share-to-community-modal"
import { useAuth } from "@/lib/auth"
import { useSiteConfig } from "@/lib/site-config"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AmapView, type AmapViewHandle, type AmapStop } from "@/components/user/amap-view"
import { TransitLine } from "@/components/user/route-leg-transit"

/** 出行天气建议：展示逐日天气与提示（仅用户指明日期时才有数据）。 */
function WeatherAdvice({ weather }: { weather: Record<string, any> }) {
  const casts: any[] = weather?.forecast?.casts || []
  if (!casts.length) return null
  const tips: string[] = []
  const rainy = casts.some((c) => /[雨雪雷]/.test(`${c.day_weather}${c.night_weather}`))
  const hot = casts.some((c) => Number(c.day_temp) >= 30)
  const cold = casts.some((c) => Number(c.night_temp) <= 5)
  if (rainy) tips.push("有降雨/降雪，请携带雨具，山区注意路面湿滑")
  if (hot) tips.push("白天较热，注意防晒补水、避开正午长时间户外")
  if (cold) tips.push("早晚偏凉，建议携带外套")
  return (
    <div className="rounded-xl border border-portal-line bg-white/60 p-3.5">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <CloudSun className="space-text size-4" /> 出行天气建议
      </p>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {casts.map((c, i) => (
          <div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--space-accent-soft)]/50 px-3 py-1.5 text-sm">
            <span className="text-muted-foreground">{c.date}</span>
            <span>{c.day_weather} / {c.night_weather}</span>
            <span className="tabular-nums">{c.day_temp}℃ / {c.night_temp}℃</span>
          </div>
        ))}
      </div>
      {tips.length > 0 && <p className="text-muted-foreground mt-2 text-xs">提示：{tips.join("；")}。</p>}
    </div>
  )
}
import { createAmapMap, fetchItinerary, generateDescriptions, pinItinerary, resolveItineraryItem, searchPlaces, updateItinerary, uploadImage, type ItineraryItem, type ItineraryItemInput, type PlaceCandidate } from "@/lib/user-api"
import { useCachedRoute } from "@/lib/use-cached-route"
import { cn } from "@/lib/utils"

const FILTER_OPTIONS = [
  { key: "route", label: "主路线" },
  { key: "lodging", label: "住宿" },
  { key: "food", label: "餐厅" },
  { key: "parking", label: "停车" },
  { key: "transit", label: "车站" },
  { key: "supply", label: "补给" },
  { key: "aux", label: "辅助点" },
] as const

type GroupKey = (typeof FILTER_OPTIONS)[number]["key"]

const POINT_TYPES = ["景点", "体验", "村落", "公园", "展馆", "古镇", "文化点", "住宿", "车站", "餐厅", "停车点", "服务区", "补给"]
const AUX_TYPES = new Set(["车站", "餐厅", "停车点", "服务区", "补给"])

function pointType(item: ItineraryItem | ItineraryItemInput) {
  return String((item as any).point_type ?? (item as any).meta_json?.point_type ?? "景点")
}

function itemGroup(item: ItineraryItem | ItineraryItemInput): GroupKey {
  const type = pointType(item)
  if (type === "住宿") return "lodging"
  if (type === "餐厅") return "food"
  if (type === "停车点" || type === "停车场") return "parking"
  if (type === "车站" || type === "交通") return "transit"
  if (type === "服务区" || type === "补给") return "supply"
  return includeInRoute(item) ? "route" : "aux"
}

function includeInRoute(item: ItineraryItem | ItineraryItemInput) {
  const v = (item as any).include_in_route ?? (item as any).meta_json?.include_in_route
  return v !== false
}

function canMap(item: ItineraryItem) {
  return (
    item.verification_status !== "failed" &&
    !(item.meta_json as any)?.needs_user_confirmation &&
    !!Number(item.longitude) &&
    !!Number(item.latitude)
  )
}

function needsCorrection(item: ItineraryItem) {
  return (
    item.verification_status === "failed" ||
    !!(item.meta_json as any)?.needs_user_confirmation ||
    !Number(item.longitude) ||
    !Number(item.latitude)
  )
}

function regionText(item: ItineraryItem) {
  const m = (item.meta_json as any) || {}
  return [m.province, m.city, m.district, m.town].filter(Boolean).join("")
}

export default function ItineraryDetailPage() {
  const { id } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const itineraryId = Number(id)
  const qc = useQueryClient()
  const { data: panoramaLinks = [] } = useQuery({ queryKey: ["user", "itinerary-panoramas", itineraryId], enabled: !!itineraryId, queryFn: async () => (await api.get<{ title: string; url: string }[]>(`/itineraries/${itineraryId}/panoramas`)).data })
  const mapRef = useRef<AmapViewHandle>(null)
  const { auth } = useAuth()
  const [shareOpen, setShareOpen] = useState(false)

  const [activeDay, setActiveDay] = useState(1)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [mobileView, setMobileView] = useState<"plan" | "map">("plan")
  const [mapExpanded, setMapExpanded] = useState(false)
  const [showMapLabels, setShowMapLabels] = useState(true)
  const [guideOpen, setGuideOpen] = useState(false)

  const [introBusy, setIntroBusy] = useState(false)
  const [infoStop, setInfoStop] = useState<ItineraryItem | null>(null)
  const [visibleGroups, setVisibleGroups] = useState<Record<string, boolean>>({
    route: true, lodging: true, food: false, parking: false, transit: false, supply: false, aux: false,
  })
  const [correctionOpen, setCorrectionOpen] = useState(false)
  const [correctionStop, setCorrectionStop] = useState<ItineraryItem | null>(null)
  const [correctionAddress, setCorrectionAddress] = useState("")
  const [correctionError, setCorrectionError] = useState("")

  // 编辑模式
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ItineraryItemInput[]>([])
  const [cover, setCover] = useState("")

  const { data: itinerary, isLoading } = useQuery({
    queryKey: ["user", "itinerary", itineraryId],
    queryFn: () => fetchItinerary(itineraryId),
    enabled: !!itineraryId,
    retry: false,
  })

  const dayCount = useMemo(
    () => (itinerary?.items?.length ? Math.max(...itinerary.items.map((i) => i.day || 1)) : 1),
    [itinerary],
  )
  const days = useMemo(() => {
    const map = new Map<number, ItineraryItem[]>()
    for (const item of itinerary?.items || []) {
      const d = item.day || 1
      if (!map.has(d)) map.set(d, [])
      map.get(d)!.push(item)
    }
    return Array.from(map.entries())
      .map(([day, items]) => ({ day, items: items.slice().sort((a, b) => a.order_no - b.order_no) }))
      .sort((a, b) => a.day - b.day)
  }, [itinerary])

  const firstDay = days[0]?.day ?? 1
  useEffect(() => {
    if (days.length > 0 && !days.some((d) => d.day === activeDay)) setActiveDay(firstDay)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, firstDay, activeDay])

  const currentStops = days.find((d) => d.day === activeDay)?.items || []
  const visibleDayStops = currentStops.filter((item) => visibleGroups[itemGroup(item)])
  const mapStops: AmapStop[] = useMemo(
    () => visibleDayStops.filter(canMap),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleDayStops],
  )
  const routePoints = useMemo(
    () => mapStops.map((item) => ({ name: item.place_name, longitude: Number(item.longitude), latitude: Number(item.latitude) })),
    [mapStops],
  )
  const markerIndexById = useMemo(() => {
    const map: Record<number, number> = {}
    // 按列表（可见点位）顺序编号，保证与相邻两站的「交通」连接一一对应
    visibleDayStops.forEach((item, index) => {
      map[item.id] = index + 1
    })
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleDayStops])

  const mapUrl = itinerary?.map_url || ""
  const guideLong = (itinerary?.guide_text || "").length > 160

  const budget = Math.round(Number((itinerary?.request_json as any)?.budget || 0))
  const destination = String((itinerary?.request_json as any)?.destination || "")
  const routeMode = String((itinerary?.request_json as any)?.transport || "driving")

  // 用当天主路线点位拼一个高德唤端/网页链接（from→via→to 顺序导航）。
  const dayAmapUrl = useMemo(() => {
    const pts = mapStops
      .filter((it) => it.meta_json?.include_in_route !== false && Number(it.longitude) && Number(it.latitude))
      .sort((a, b) => (a.order_no || 0) - (b.order_no || 0))
    if (pts.length === 0) return ""
    const coords = pts.map((p) => `${Number(p.longitude).toFixed(6)},${Number(p.latitude).toFixed(6)}`)
    const names = pts.map((p) => p.place_name).join(" → ")
    const mode = routeMode === "walking" ? "walk" : routeMode === "transit" ? "bus" : "car"
    if (coords.length === 1) {
      return `https://uri.amap.com/marker?position=${coords[0]}&name=${encodeURIComponent(pts[0].place_name)}&coordinate=gaode&callnative=0`
    }
    const from = coords[0]
    const to = coords[coords.length - 1]
    const via = coords.slice(1, -1).join(";")
    return `https://uri.amap.com/navigation?from=${from},起点,${encodeURIComponent(pts[0].place_name)}&to=${to},终点,${encodeURIComponent(pts[pts.length - 1].place_name)}${via ? `&via=${via}` : ""}&mode=${mode}&policy=1&coordinate=gaode&callnative=0&namenav=${encodeURIComponent(names)}`
  }, [mapStops, routeMode])
  const routeCity = /[\u4e00-\u9fa5]{2,12}(?:市|自治州|地区)/.exec(destination)?.[0] || ""

  // 路线规划：走数据库缓存（scope=行程+天），避免重复调用高德；用户可主动刷新
  const route = useCachedRoute({
    points: routePoints,
    mode: routeMode,
    city: routeCity,
    scopeType: "itinerary",
    scopeId: itineraryId,
    day: activeDay,
    enabled: !!auth?.token,
  })
  const routePolylines = route.polylines
  const routeLegs = route.legs
  const routeStatus = route.status
  // 本攻略的地区前缀（去点村级后缀），如「安徽省黄山市」——新增点位默认带出
  const regionPrefix = (() => {
    const m = destination.match(/^(.+?[市州盟])/)
    return m ? m[1] : ""
  })()
  // 地图栏：编辑中隐藏；已生成地图才显示；地图未生成但有可定位点位时也显示（便于预览）
  const showMap = !editing && (!!mapUrl || mapStops.length > 0)

  const makeMap = useMutation({
    mutationFn: () => createAmapMap(itineraryId),
    onSuccess: () => {
      toast.success("专属地图已生成")
      qc.invalidateQueries({ queryKey: ["user", "itinerary", itineraryId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "专属地图生成失败，请稍后重试。"),
  })

  const pinM = useMutation({
    mutationFn: (pinned: boolean) => pinItinerary(itineraryId, pinned),
    onSuccess: (_d, pinned) => {
      toast.success(pinned ? "已置顶到个人中心" : "已取消置顶")
      qc.invalidateQueries({ queryKey: ["user", "itinerary", itineraryId] })
      qc.invalidateQueries({ queryKey: ["user", "pinned"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "操作失败"),
  })
  const togglePin = () => pinM.mutate(!itinerary?.pinned)
  const pinPending = pinM.isPending

  // 标题就地编辑：点击标题即可修改并保存
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState("")
  const saveTitle = useMutation({
    mutationFn: (title: string) => updateItinerary(itineraryId, { title }),
    onSuccess: () => {
      toast.success("标题已更新")
      setEditingTitle(false)
      qc.invalidateQueries({ queryKey: ["user", "itinerary", itineraryId] })
      qc.invalidateQueries({ queryKey: ["user", "my-trips"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })
  function startTitleEdit() {
    setTitleDraft(itinerary?.title || "")
    setEditingTitle(true)
  }
  function commitTitle() {
    const t = titleDraft.trim()
    if (!t || t === itinerary?.title) {
      setEditingTitle(false)
      return
    }
    saveTitle.mutate(t)
  }

  const saveEdit = useMutation({
    mutationFn: () => updateItinerary(itineraryId, { items: draft.filter((d) => d.place_name.trim()), cover_image_url: cover }),
    onSuccess: () => {
      toast.success("已保存修改，请重新生成专属地图")
      setEditing(false)
      qc.invalidateQueries({ queryKey: ["user", "itinerary", itineraryId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败，请稍后重试。"),
  })

  /** 让大模型为「未填写介绍」的点位补全景点介绍（已有的跳过，不覆盖）。 */
  const genDesc = useMutation({
    mutationFn: async () => {
      const targets = draft.map((d) => ({
        place_name: d.place_name,
        region: d.region || regionPrefix,
        address: [d.province, d.city, d.district].filter(Boolean).join(""),
      }))
      const dest = String((itinerary?.request_json as any)?.destination || itinerary?.title || "")
      return generateDescriptions(dest, targets)
    },
    onSuccess: (descriptions) => {
      setDraft((prev) => prev.map((d, i) => (descriptions[i]?.trim() ? { ...d, reason: descriptions[i] } : d)))
      toast.success("已生成景点介绍")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "生成失败，请稍后重试"),
  })

  const submitCorrection = useMutation({
    mutationFn: () => {
      const m = (correctionStop?.meta_json as any) || {}
      return resolveItineraryItem(itineraryId, correctionStop!.id, {
        address: correctionAddress.trim(),
        province: m.province,
        city: m.city,
        district: m.district,
        town: m.town,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["user", "itinerary", itineraryId] })
      closeCorrection()
      toast.success("点位已修正")
    },
    onError: (e: any) => setCorrectionError(e?.response?.data?.detail || "点位修正失败，请补充更精确的地址。"),
  })

  /** 点击点位（非眼睛图标）：仅高亮并在地图上定位，不弹详情。 */
  function focusOnMap(item: ItineraryItem) {
    setActiveId(item.id)
    if (canMap(item)) mapRef.current?.focus(item.id)
  }

  function onMapSelect(stopId: number) {
    setActiveId(stopId)
    setInfoStop(visibleDayStops.find((i) => i.id === stopId) || null)
  }

  function openCorrection(item: ItineraryItem) {
    setCorrectionStop(item)
    setCorrectionAddress((item.meta_json as any)?.address_query || regionText(item) || item.place_name)
    setCorrectionError("")
    setInfoStop(null)
    setCorrectionOpen(true)
  }

  function closeCorrection() {
    setCorrectionOpen(false)
    setCorrectionStop(null)
    setCorrectionAddress("")
    setCorrectionError("")
  }

  function startEdit() {
    setCover(String((itinerary?.request_json as any)?.cover_image_url || ""))
    setDraft(
      (itinerary?.items || [])
        .slice()
        .sort((a, b) => a.day - b.day || a.order_no - b.order_no)
        .map((it) => ({
          id: it.id,
          day: it.day,
          order_no: it.order_no,
          place_name: it.place_name,
          arrival_time: it.arrival_time || "",
          duration_minutes: it.duration_minutes || 45,
          estimated_cost: it.estimated_cost || 0,
          reason: it.reason || "",
          reservation_status: it.reservation_status || "not_required",
          point_type: pointType(it),
          include_in_route: includeInRoute(it),
          longitude: it.longitude || 0,
          latitude: it.latitude || 0,
          region: (it.meta_json as any)?.region || `${(it.meta_json as any)?.province || ""}${(it.meta_json as any)?.city || ""}` || regionPrefix,
          province: (it.meta_json as any)?.province || "",
          city: (it.meta_json as any)?.city || "",
          district: (it.meta_json as any)?.district || "",
          town: (it.meta_json as any)?.town || "",
          address_query: (it.meta_json as any)?.address_query || "",
          images: Array.isArray((it.meta_json as any)?.images) ? (it.meta_json as any).images : [],
          show_in_community: (it.meta_json as any)?.show_in_community !== false,
        })),
    )
    setEditing(true)
  }

  // 从攻略卡片「前往编辑」(?edit=1) 进入时自动开编辑模式
  const autoEditRef = useRef(false)
  useEffect(() => {
    if (autoEditRef.current || !itinerary) return
    if (searchParams.get("edit") === "1") {
      autoEditRef.current = true
      setSearchParams({}, { replace: true })
      startEdit()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itinerary, searchParams])

  function addStop(day?: number) {
    const targetDay = day ?? activeDay
    setDraft((prev) => [
      ...prev,
      {
        day: targetDay,
        order_no: (prev.filter((d) => d.day === targetDay).length || 0) + 1,
        place_name: "",
        region: regionPrefix,
        arrival_time: "",
        duration_minutes: 45,
        estimated_cost: 0,
        reason: "",
        reservation_status: "not_required",
        point_type: "景点",
        include_in_route: true,
        longitude: 0,
        latitude: 0,
        images: [],
        show_in_community: true,
      },
    ])
  }

  function updateDraft(index: number, patch: Partial<ItineraryItemInput>) {
    setDraft((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)))
  }

  /** 拖拽排序：把 from 位置的草稿移动到 to 位置（同日有效），并重排该天的 order_no。 */
  function moveDraft(from: number, to: number) {
    setDraft((prev) => {
      if (from === to || from < 0 || to < 0) return prev
      if (prev[from]?.day !== prev[to]?.day) return prev // 只允许同一天内排序
      const next = prev.slice()
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      // 重排 order_no（按天分组）
      const counters: Record<number, number> = {}
      return next.map((d) => {
        counters[d.day] = (counters[d.day] || 0) + 1
        return { ...d, order_no: counters[d.day] }
      })
    })
  }

  if (isLoading) {
    return (
      <>
        <UserHeader title="行程详情" />
        <div className="text-muted-foreground p-10 text-center text-sm">正在加载行程…</div>
      </>
    )
  }
  if (!itinerary) {
    return (
      <>
        <UserHeader title="行程详情" />
        <div className="text-muted-foreground p-10 text-center text-sm">行程不存在、已被删除或你没有访问权限。请从公开攻略页面查看他人发布的行程。</div>
      </>
    )
  }

  const mapPanel = (
    <div className="relative h-full">
      {routeStatus === "loading" && (
        <div className="map-ctrl absolute bottom-2 left-2 z-10 px-2.5 py-1.5 text-xs">
          正在查询高德真实路线…
        </div>
      )}
      <button
        type="button"
        className="map-ctrl absolute top-2 right-2 z-10 grid size-9 place-items-center"
        aria-label="放大地图"
        onClick={() => setMapExpanded(true)}
      >
        <Maximize2 className="size-4" />
      </button>
      {/* 左上角：刷新路线（忽略缓存重算） */}
      {mapStops.length >= 2 && (
        <div className="group/refresh absolute top-2 left-2 z-10">
          <button
            type="button"
            onClick={route.refresh}
            disabled={route.refreshing}
            aria-label="刷新路线"
            className="map-ctrl grid size-9 place-items-center"
          >
            <RefreshCw className={cn("size-4", route.refreshing && "animate-spin")} />
          </button>
          <span className="pointer-events-none absolute left-0 top-full mt-1.5 rounded-md bg-[#1f2320] px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover/refresh:opacity-100">
            {route.refreshing ? "正在重新规划…" : route.cached ? "已用缓存 · 点击刷新" : "刷新路线"}
          </span>
        </div>
      )}
      {/* 右下角：在高德中打开当天路线 */}
      {dayAmapUrl && (
        <div className="group/amap absolute right-2 bottom-2 z-10">
          <a
            href={dayAmapUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="在高德中打开当天路线"
            className="map-ctrl grid size-9 place-items-center"
          >
            <Navigation className="size-4" />
          </a>
          <span className="pointer-events-none absolute right-0 bottom-full mb-1.5 rounded-md bg-[#1f2320] px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover/amap:opacity-100">
            在高德中打开当天路线
          </span>
        </div>
      )}
      {/* 右侧中部：左右滑动按钮控制点位标题显隐 */}
      <div className="absolute top-1/2 right-2 z-10 flex -translate-y-1/2 flex-col gap-1.5">
        <button
          type="button"
          aria-label="显示点位标题"
          title="显示点位标题"
          onClick={() => setShowMapLabels(true)}
          className={cn("map-ctrl grid size-8 place-items-center", showMapLabels && "text-foreground")}
        >
          <ChevronRight className="size-4" />
        </button>
        <button
          type="button"
          aria-label="隐藏点位标题"
          title="隐藏点位标题"
          onClick={() => setShowMapLabels(false)}
          className={cn("map-ctrl grid size-8 place-items-center", !showMapLabels && "text-foreground")}
        >
          <ChevronLeft className="size-4" />
        </button>
      </div>
      <AmapView ref={mapRef} stops={mapStops} activeId={activeId} showAuxiliary showLabels={showMapLabels} routePolylines={routePolylines} onSelect={onMapSelect} />
    </div>
  )

  const draftDays = Array.from(new Set(draft.map((d) => d.day))).sort((a, b) => a - b)

  return (
    <>
      <UserHeader title={itinerary.title} />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6">
        <div>
          <Link to="/app/trips" className="space-text hover:bg-[var(--space-accent-soft)] inline-flex items-center gap-1.5 rounded-full border border-[var(--space-accent)]/30 px-3.5 py-1.5 text-sm font-medium transition-colors">
            <ArrowLeft className="size-4" /> 返回我的行程
          </Link>
        </div>

        {/* 头部 */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
          <div className="min-w-0 flex-1">
            {editingTitle ? (
              <input
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitTitle()
                  if (e.key === "Escape") setEditingTitle(false)
                }}
                disabled={saveTitle.isPending}
                maxLength={80}
                className="w-full max-w-2xl border-b-2 border-[var(--space-accent)] bg-transparent text-2xl font-semibold outline-none"
              />
            ) : (
              <h1
                className="group/title inline-flex max-w-full items-center gap-2 text-2xl font-semibold"
                title="点击修改标题"
              >
                <button type="button" onClick={startTitleEdit} className="min-w-0 truncate text-left">
                  {itinerary.title}
                </button>
                <Pencil className="text-muted-foreground group-hover/title:text-foreground size-4 shrink-0 opacity-0 transition-opacity group-hover/title:opacity-100" />
              </h1>
            )}
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <Chip>{dayCount} 天</Chip>
              <Chip>{budget ? `预算 ${budget} 元` : `预计 ${Math.round(itinerary.total_cost)} 元`}</Chip>
              <Chip>{itinerary.total_minutes} 分钟</Chip>
              {mapUrl && <Chip highlight>已生成专属地图</Chip>}
            </div>
          </div>
          {/* 主操作：编辑行程；其余收进「更多」菜单，避免按钮堆叠 */}
          {!editing && (
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="outline" size="sm" onClick={startEdit}>
                <Pencil className="size-4" /> 编辑行程
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="size-9" aria-label="更多操作">
                    <MoreVertical className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem disabled={pinPending} onClick={togglePin}>
                    <Star className={cn("size-4", itinerary.pinned && "fill-current text-[var(--space-accent)]")} />
                    {itinerary.pinned ? "取消置顶" : "置顶到个人中心"}
                  </DropdownMenuItem>
                  {itinerary.session_id ? (
                    <DropdownMenuItem asChild>
                      <Link to={`/app/ai?session=${itinerary.session_id}`}>
                        <MessageSquare className="size-4" /> 查看对话记录
                      </Link>
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem onClick={() => toast.info("该行程没有关联的对话记录（可能由攻略导入生成）")}>
                      <MessageSquare className="size-4" /> 查看对话记录
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    disabled={makeMap.isPending}
                    onClick={async () => {
                      if (!(await confirmDialog({ title: mapUrl ? "重新生成地图" : "确认行程并生成地图", description: mapUrl ? "重新生成会替换该行程现有的专属地图链接，确认继续？" : "请确认行程点位及顺序，确认后将生成正式专属地图。" }))) return
                      makeMap.mutate()
                    }}
                  >
                    <MapPinned className="size-4" /> {makeMap.isPending ? "生成中…" : mapUrl ? "重新生成地图" : "生成专属地图"}
                  </DropdownMenuItem>
                  {mapUrl && (
                    <DropdownMenuItem asChild>
                      <a href={mapUrl} target="_blank" rel="noopener noreferrer"><Navigation className="size-4" /> 在高德中打开</a>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => (auth?.token ? setShareOpen(true) : (location.href = `/login?redirect=${encodeURIComponent(`/app/itineraries/${itineraryId}`)}`))}
                  >
                    <Share2 className="size-4" /> 分享到社区
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>

        {editing && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--space-accent)]/40 bg-[var(--space-accent-soft)] px-3 py-2 text-sm">
            <CoverUploader value={cover} onChange={setCover} />
            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={genDesc.isPending}
                title="为所有点位生成/补全介绍"
                onClick={() => genDesc.mutate()}
              >
                {genDesc.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                {genDesc.isPending ? "生成中…" : "让 AI 生成介绍"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setEditing(false)}>取消</Button>
              <Button size="sm" className="space-btn" disabled={saveEdit.isPending} onClick={() => saveEdit.mutate()}>
                {saveEdit.isPending ? "保存中…" : "保存修改"}
              </Button>
            </div>
          </div>
        )}

        {/* 出行建议 + 文字攻略（默认仅显示几行，可展开） */}
        {!editing && (itinerary?.guide_text || itinerary?.weather_json?.forecast) && (
          <Card className="rounded-2xl">
            <CardContent className="grid gap-4 pt-4">
              {itinerary?.weather_json?.forecast && <WeatherAdvice weather={itinerary.weather_json} />}
              {itinerary?.guide_text && (
                <div>
                  <div className={cn("relative overflow-hidden", !guideOpen && "max-h-28")}>
                    <MarkdownMessage
                      content={itinerary.guide_text}
                      className="text-[16px] leading-[1.8] [&>*:first-child]:mt-0 [&_p]:my-2.5 [&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base"
                    />
                    {!guideOpen && guideLong && (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-card to-transparent" />
                    )}
                  </div>
                  {guideLong && (
                    <button
                      type="button"
                      onClick={() => setGuideOpen((v) => !v)}
                      className="text-portal-forest mt-1 inline-flex items-center gap-1 text-sm font-medium"
                    >
                      {guideOpen ? "收起" : "展开全文"}
                      <ChevronDown className={cn("size-4 transition-transform", guideOpen && "rotate-180")} />
                    </button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* 手机端 攻略/地图 切换 */}
        <div className="flex gap-2 lg:hidden">
          <Button variant={mobileView === "plan" ? "default" : "outline"} size="sm" className="flex-1" onClick={() => setMobileView("plan")}>
            <List className="size-4" /> 行程攻略
          </Button>
          <Button variant={mobileView === "map" ? "default" : "outline"} size="sm" className="flex-1" onClick={() => setMobileView("map")}>
            <MapIcon className="size-4" /> 旅行地图
          </Button>
        </div>

        {/* 主体：左时间轴 + 右地图（地图未生成或编辑中时隐藏右栏） */}
        <div className={cn("grid gap-5 lg:items-start", showMap && "lg:grid-cols-[minmax(340px,0.9fr)_minmax(0,1.25fr)]")}>
          {/* 左列 */}
          <div className={cn("min-w-0", mobileView === "map" && "hidden lg:block")}>
            <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border bg-card p-4 text-sm">
              {/* 目的地独占整行：过长才截断，悬停显示完整名称 */}
              <div className="col-span-2 flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground shrink-0">目的地</dt>
                <dd className="min-w-0 flex-1 truncate text-right font-medium" title={destination || "—"}>
                  {destination || "—"}
                </dd>
              </div>
              <SummaryRow label="天数" value={`${dayCount} 天`} />
              {budget > 0 && <SummaryRow label="预算" value={`${budget} 元`} />}
              {Math.round(itinerary.total_cost) > 0 && <SummaryRow label="预计费用" value={`${Math.round(itinerary.total_cost)} 元`} />}
              <SummaryRow label="游览时长" value={`${itinerary.total_minutes} 分钟`} />
            </dl>
            {(itinerary.score_json as any)?.budget_ok === false && (
              <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                预算校验：超出预算，建议调整点位或费用。
              </p>
            )}

            {editing ? (
              /* 编辑模式 */
              <div className="grid gap-4">
                {draftDays.map((day) => (
                  <div key={day} className="grid gap-2">
                    <div className="flex items-center justify-between">
                      <p className="text-muted-foreground text-xs font-medium">Day {day}</p>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="text-muted-foreground size-6" aria-label={`Day ${day} 操作`}>
                            <MoreVertical className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => addStop(day)}>
                            <Plus className="size-4" /> 添加节点
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    {draft.map((d, i) =>
                      d.day !== day ? null : (
                        <DraftRow key={i} index={i} onDropAt={moveDraft} value={d} regionPrefix={regionPrefix} onChange={(patch) => updateDraft(i, patch)} onRemove={() => setDraft((prev) => prev.filter((_, idx) => idx !== i))} />
                      ),
                    )}
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => addStop()}>
                  <Plus className="size-4" /> 添加景点
                </Button>
              </div>
            ) : (
              <>
                {days.length > 1 && (
                  <div className="mb-4 flex flex-wrap gap-2">
                    {days.map((group) => (
                      <button
                        key={group.day}
                        onClick={() => setActiveDay(group.day)}
                        className={cn(
                          "rounded-full px-3 py-1 text-sm",
                          activeDay === group.day ? "space-btn" : "bg-muted text-muted-foreground hover:bg-muted/70",
                        )}
                      >
                        Day {group.day}
                      </button>
                    ))}
                  </div>
                )}

                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-semibold">地图点位</h2>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label="点位显示设置">
                        <MoreVertical className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      {FILTER_OPTIONS.map((option) => (
                        <DropdownMenuItem
                          key={option.key}
                          onClick={() => setVisibleGroups((prev) => ({ ...prev, [option.key]: !prev[option.key] }))}
                          className="justify-between gap-3"
                        >
                          <span className="flex items-center gap-2">
                            <Check className={cn("size-3.5", visibleGroups[option.key] ? "opacity-100" : "opacity-0")} />
                            {option.label}
                          </span>
                          <b className="text-muted-foreground tabular-nums">{countByGroup(currentStops, option.key)}</b>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <ol className="grid gap-4">
                  {visibleDayStops.map((item, idx) => {
                    const active = activeId === item.id
                    const num = markerIndexById[item.id]
                    const meta = (item.meta_json as any) || {}
                    const photos: string[] = Array.isArray(meta.images) ? meta.images : []
                    // 与下一个可见点之间的高德真实分段（按 routeLegs 的 from/to 名匹配）
                    const next = visibleDayStops[idx + 1]
                    const leg = next
                      ? routeLegs.find(
                          (l) =>
                            l.status === "ok" &&
                            l.from_index !== undefined &&
                            routePoints[l.from_index]?.name === item.place_name &&
                            l.to_index !== undefined &&
                            routePoints[l.to_index]?.name === next.place_name,
                        )
                      : undefined
                    return (
                      <li key={item.id} className="flex gap-3">
                        {/* 站点序号 + 竖轴 */}
                        <div className="flex flex-col items-center">
                          <button
                            type="button"
                            onClick={() => focusOnMap(item)}
                            className={cn(
                              "grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors",
                              num ? (active ? "bg-[#20352c] text-white" : "space-btn") : "bg-amber-100 text-amber-700",
                            )}
                            title={item.place_name}
                          >
                            {num || "!"}
                          </button>
                          <span className="mt-1 w-px flex-1 bg-border" />
                        </div>

                        {/* 站点内容卡片 */}
                        <div className="min-w-0 flex-1">
                          <div
                            onClick={() => focusOnMap(item)}
                            className={cn(
                              "flex flex-col gap-3 rounded-2xl border p-3 transition-colors sm:flex-row",
                              active ? "space-active-row" : "cursor-pointer hover:bg-muted/50",
                            )}
                          >
                            {photos.length > 0 && (
                              <img src={photos[0]} alt={item.place_name} loading="lazy" className="h-40 w-full rounded-xl object-cover sm:h-24 sm:w-32 sm:shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2">
                                <time className="space-text text-sm font-bold tabular-nums">{item.arrival_time || "-"}</time>
                                <h3 className="truncate text-base font-semibold">{item.place_name}</h3>
                                <button
                                  type="button"
                                  aria-label="查看详情"
                                  title="查看点位详情"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInfoStop(item)
                                  }}
                                  className="text-muted-foreground hover:text-foreground grid size-6 shrink-0 place-items-center rounded-full hover:bg-muted"
                                >
                                  <Eye className="size-4" />
                                </button>
                              </div>
                              <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                                <span className="flex items-center gap-1">
                                  <Clock className="size-3.5" />
                                  {item.duration_minutes ? `游览约 ${item.duration_minutes} 分钟` : "时长待定"}
                                </span>
                                <span className="flex items-center gap-1">
                                  <Wallet className="size-3.5" />
                                  {item.estimated_cost ? `人均约 ${Math.round(item.estimated_cost)} 元` : "费用待核实"}
                                </span>
                              </div>
                              {item.reason && <p className="text-muted-foreground mt-1.5 line-clamp-3 text-sm">{item.reason}</p>}
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <Tag>{pointType(item)}</Tag>
                                {(item.meta_json as any)?.include_in_route === false && <Tag>不进主路线</Tag>}
                                {needsCorrection(item) && <Tag warn>坐标待核实</Tag>}
                                {item.reservation_status === "requires_confirmation" && <Tag warn>需确认预约</Tag>}
                                {needsCorrection(item) && (
                                  <button
                                    className="space-text text-xs font-medium hover:underline"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      openCorrection(item)
                                    }}
                                  >
                                    修正地址
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                          {/* 相邻两站之间的交通耗时：多模式（步行/驾车/公交地铁含费用），点击打开高德导航 */}
                          {next && (
                            <TransitLine
                              leg={leg}
                              from={{ name: item.place_name, longitude: Number(item.longitude), latitude: Number(item.latitude) }}
                              to={{ name: next.place_name, longitude: Number(next.longitude), latitude: Number(next.latitude) }}
                              mode={routeMode}
                              loading={routeStatus === "loading"}
                            />
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ol>
                {visibleDayStops.length === 0 && <p className="text-muted-foreground py-8 text-center text-sm">当前筛选下暂无点位。</p>}
              </>
            )}
          </div>

          {/* 右列地图 */}
          {showMap && (
            <div className={cn("lg:sticky lg:top-16", mobileView === "plan" && "hidden lg:block")}>
              {/* 移动端地图视图的 Day 切换 */}
              {days.length > 1 && (
                <div className="mb-2 flex flex-wrap gap-2 lg:hidden">
                  {days.map((group) => (
                    <button
                      key={group.day}
                      onClick={() => setActiveDay(group.day)}
                      className={cn(
                        "rounded-full px-3 py-1 text-sm",
                        activeDay === group.day ? "space-btn" : "bg-muted text-muted-foreground",
                      )}
                    >
                      Day {group.day}
                    </button>
                  ))}
                </div>
              )}
              <div className="h-[360px] overflow-hidden rounded-xl border bg-muted lg:h-[calc(100dvh-260px)] lg:min-h-[380px] lg:max-h-[560px]">
                {mapPanel}
              </div>
            </div>
          )}
        </div>
      </div>

      {panoramaLinks.length > 0 && <div className="mx-auto mb-6 flex w-full max-w-6xl flex-wrap gap-2 px-4">{panoramaLinks.map(link => <Button key={link.url} asChild variant="outline"><a href={link.url} target="_blank" rel="noopener noreferrer">{link.title}</a></Button>)}</div>}
      {/* 点位详情弹窗 */}
      {infoStop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setInfoStop(null)}>
          <div role="dialog" aria-modal="true" aria-label="景点介绍" className="bg-card max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-start justify-between">
              <div className="space-soft space-text flex size-12 items-center justify-center rounded-xl text-xs font-bold">
                {pointType(infoStop)}
              </div>
              <button className="text-muted-foreground hover:text-foreground" onClick={() => setInfoStop(null)} aria-label="关闭">
                <X className="size-5" />
              </button>
            </div>
            <p className="text-muted-foreground text-xs">点位详情</p>
            <h2 className="mt-0.5 text-lg font-semibold">{infoStop.place_name}</h2>
            {infoStop.reason && <p className="text-muted-foreground mt-2 text-sm">{infoStop.reason}</p>}
            <dl className="mt-3 grid gap-1.5 text-sm">
              <SummaryRow label="时间" value={infoStop.arrival_time || "-"} />
              <SummaryRow label="行政区" value={regionText(infoStop) || "待补充"} />


            </dl>
            <div className="mt-5 rounded-xl bg-muted/40 p-4">
              <h3 className="mb-2 text-sm font-semibold">景点介绍</h3>
              <p className="whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{String(infoStop.meta_json?.ai_introduction || infoStop.meta_json?.description || infoStop.reason || "点击问问 AI，了解这里的特色与游览建议。")}</p>
              {Boolean(infoStop.meta_json?.ai_introduction) && <p className="mt-2 text-xs text-muted-foreground">AI生成 · 出行信息请以官方最新公告为准</p>}
            </div>
            <Button variant="outline" disabled={introBusy} className="mt-4 w-full" onClick={async () => {
              const selectedId = infoStop.id
              setIntroBusy(true)
              try {
                const { data } = await api.post(`/itineraries/${id}/items/${selectedId}/introduction`)
                setInfoStop(current => current?.id === selectedId ? { ...current, meta_json: { ...current.meta_json, ai_introduction: data.introduction } } : current)
                qc.invalidateQueries({ queryKey: ["user", "itinerary", itineraryId] })
              } catch (error: any) { toast.error(error?.response?.data?.detail || "介绍生成失败") }
              finally { setIntroBusy(false) }
            }}><Sparkles className="size-4" /> {introBusy ? "正在询问…" : "问问 AI"}</Button>
            {needsCorrection(infoStop) && (
              <Button className="mt-4 w-full" onClick={() => openCorrection(infoStop)}>修正这个点位</Button>
            )}
          </div>
        </div>
      )}

      {/* 点位修正弹窗 */}
      {correctionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => closeCorrection()}>
          <form
            className="bg-card w-full max-w-md rounded-2xl p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault()
              submitCorrection.mutate()
            }}
          >
            <div className="mb-2 flex items-center justify-between">
              <p className="text-muted-foreground text-xs">点位修正</p>
              <button type="button" className="text-muted-foreground hover:text-foreground" onClick={closeCorrection} aria-label="关闭">
                <X className="size-5" />
              </button>
            </div>
            <h2 className="text-lg font-semibold">{correctionStop?.place_name}</h2>
            <label className="mt-3 block">
              <span className="text-sm font-medium">详细地址或可检索名称</span>
              <textarea
                className="border-input mt-1 w-full rounded-md border p-2 text-sm"
                rows={4}
                value={correctionAddress}
                onChange={(e) => setCorrectionAddress(e.target.value)}
                placeholder="例如：上海市松江区广富林街道广富林文化遗址"
              />
            </label>
            <p className="text-muted-foreground mt-1 text-xs">系统会只重新定位这个点位，并清空旧的专属地图链接，方便你重新生成地图。</p>
            {correctionError && <p className="mt-2 text-sm text-[#a6423a]">{correctionError}</p>}
            <Button type="submit" className="mt-3 w-full" disabled={submitCorrection.isPending || !correctionAddress.trim()}>
              {submitCorrection.isPending ? "正在核验…" : "确认修正"}
            </Button>
          </form>
        </div>
      )}

      {/* 放大地图 */}
      {mapExpanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setMapExpanded(false)}>
          <div className="relative h-[min(760px,calc(100dvh-64px))] w-[min(1120px,calc(100vw-36px))] overflow-hidden rounded-xl bg-white" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="map-ctrl absolute top-2 right-2 z-10 grid size-9 place-items-center"
              aria-label="退出放大地图"
              onClick={() => setMapExpanded(false)}
            >
              <X className="size-4" />
            </button>
            <AmapView stops={mapStops} activeId={activeId} showAuxiliary showLabels={showMapLabels} routePolylines={routePolylines} onSelect={onMapSelect} />
          </div>
        </div>
      )}

      {itinerary && <ShareToCommunityModal itinerary={itinerary} open={shareOpen} onOpenChange={setShareOpen} />}
    </>
  )
}

/** 时间选择器：点击输入框弹出时/分两列滚动面板（自绘，更美观），也可手动输入「09:30 / 0930」。 */
function TimeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value)
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => setText(value), [value])

  const HOURS = useMemo(() => Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")), [])
  const MINS = useMemo(() => Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0")), [])
  const [hh, mm] = (/^\d{2}:\d{2}$/.test(text) ? text : "09:00").split(":")

  const normalize = (raw: string) => {
    const digits = raw.replace(/[^\d]/g, "")
    const m = raw.match(/(\d{1,2})\s*[:：时]\s*(\d{1,2})/)
    if (m) return `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}`
    if (digits.length === 3) return `0${digits[0]}:${digits.slice(1)}`
    if (digits.length === 4) return `${digits.slice(0, 2)}:${digits.slice(2)}`
    return raw.trim()
  }

  const commit = (raw: string) => {
    const v = normalize(raw)
    setText(v)
    onChange(v)
  }

  function setHM(nh: string, nm: string) {
    const v = `${nh}:${nm}`
    setText(v)
    onChange(v)
  }

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [])

  useEffect(() => {
    if (!open) return
    // 打开时把已选时/分滚动到可见处
    panelRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: "center" })
  }, [open])

  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        <input
          className="border-input bg-background h-9 w-full rounded-md border pr-7 pl-2 text-sm tabular-nums focus:border-[var(--space-accent)] focus:outline-none"
          value={text}
          placeholder="09:30"
          inputMode="numeric"
          onClick={() => setOpen(true)}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => commit(text)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit(text)
            if (e.key === "Escape") setOpen(false)
          }}
        />
        <Clock className="text-muted-foreground pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 size-3.5" />
      </div>
      {open && (
        <div ref={panelRef} className="bg-popover absolute z-40 mt-1 flex h-52 w-36 overflow-hidden rounded-lg border shadow-xl">
          <div className="flex-1 overflow-y-auto p-1">
            {HOURS.map((h) => (
              <button
                key={h}
                type="button"
                data-selected={h === hh}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setHM(h, mm)}
                className={cn(
                  "block w-full rounded px-2 py-1.5 text-center text-sm tabular-nums",
                  h === hh ? "bg-[var(--space-accent)] font-medium text-[var(--space-accent-fg)]" : "hover:bg-muted",
                )}
              >
                {h}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto border-l p-1">
            {MINS.map((m) => (
              <button
                key={m}
                type="button"
                data-selected={m === mm}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setHM(hh, m)}
                className={cn(
                  "block w-full rounded px-2 py-1.5 text-center text-sm tabular-nums",
                  m === mm ? "bg-[var(--space-accent)] font-medium text-[var(--space-accent-fg)]" : "hover:bg-muted",
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** 地址联想：地区前缀（如「安徽省黄山市」）与景点名分开存储；聚焦时前缀浮现，失焦只看景点名。 */
function AddressField({
  value,
  defaultRegion,
  onChange,
}: {
  value: ItineraryItemInput
  defaultRegion: string
  onChange: (patch: Partial<ItineraryItemInput>) => void
}) {
  const region = value.region || ""
  const [text, setText] = useState(value.place_name)
  const [items, setItems] = useState<PlaceCandidate[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<number | null>(null)
  // 误删恢复：记住最近一次确认好的「前缀 + 景点名 + 坐标」
  const baselineRef = useRef({
    region: region || defaultRegion,
    name: value.place_name,
    longitude: value.longitude,
    latitude: value.latitude,
    province: value.province || "",
    city: value.city || "",
    district: value.district || "",
    address_query: value.address_query || "",
  })

  const deviated = region !== baselineRef.current.region || value.place_name !== baselineRef.current.name
  const canRestore = !!baselineRef.current.name && deviated

  function restore() {
    const b = baselineRef.current
    setText(b.name)
    onChange({
      region: b.region,
      place_name: b.name,
      longitude: b.longitude,
      latitude: b.latitude,
      province: b.province,
      city: b.city,
      district: b.district,
      address_query: b.address_query,
    })
  }

  useEffect(() => {
    setText(value.place_name)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.id])

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [])

  function runSearch(q: string) {
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    if (q.trim().length < 2) {
      setItems([])
      setOpen(false)
      return
    }
    debounceRef.current = window.setTimeout(async () => {
      setLoading(true)
      try {
        const res = await searchPlaces(q.trim(), value.city || "")
        setItems(res)
        setOpen(res.length > 0)
      } catch {
        setItems([])
      } finally {
        setLoading(false)
      }
    }, 280)
  }

  function pick(place: PlaceCandidate) {
    const newRegion = [place.province, place.city].filter(Boolean).join("")
    // 景点名：剥掉 省/市/区 前缀，保留纯景点名
    let name = place.name || ""
    for (const prefix of [newRegion, place.district].filter(Boolean)) {
      if (name.startsWith(prefix)) name = name.slice(prefix.length)
    }
    name = name.replace(/^[\s·,，-]+/, "") || place.name
    const address_query = place.address ? `${newRegion}${place.district || ""}${place.address}` : `${newRegion}${name}`
    baselineRef.current = {
      region: newRegion,
      name,
      longitude: place.longitude,
      latitude: place.latitude,
      province: place.province,
      city: place.city,
      district: place.district,
      address_query,
    }
    onChange({
      region: newRegion,
      place_name: name,
      longitude: place.longitude,
      latitude: place.latitude,
      province: place.province,
      city: place.city,
      district: place.district,
      address_query,
    })
    setText(name)
    setOpen(false)
  }

  const detailAddress = region ? `${region}${value.place_name}` : value.place_name

  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
        <Input
          className="space-input h-9 pl-8"
          placeholder="点击后输入景点名称（如：南湖书院）"
          value={text}
          onFocus={() => {
            // 聚焦时浮现地区前缀，便于用户在其后补充景点名
            const base = region || defaultRegion
            setText(base ? `${base} ${value.place_name}`.trimEnd() : value.place_name)
            if (!region && base) onChange({ region: base })
            if (items.length > 0) setOpen(true)
          }}
          onChange={(e) => {
            const raw = e.target.value
            setText(raw)
            const base = region || defaultRegion
            if (base && raw.startsWith(base)) {
              const nm = raw.slice(base.length).replace(/^[\s·,，-]+/, "")
              onChange({ region: base, place_name: nm, longitude: value.longitude, latitude: value.latitude })
              runSearch(`${base}${nm}`)
            } else {
              // 用户改动了前缀 → 视为重新定位，清空经纬度
              onChange({ region: "", place_name: raw, longitude: 0, latitude: 0, province: "", city: "", district: "", town: "", address_query: "" })
              runSearch(raw)
            }
          }}
          onBlur={() => {
            setText(value.place_name)
            setOpen(false)
          }}
        />
        {loading ? (
          <Loader2 className="text-muted-foreground absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin" />
        ) : canRestore ? (
          <button
            type="button"
            aria-label="恢复到之前的地点"
            title="恢复"
            onMouseDown={(e) => e.preventDefault()}
            onClick={restore}
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2"
          >
            <RotateCcw className="size-3.5" />
          </button>
        ) : null}
      </div>

      {/* 详细地址：只读展示（地区前缀 + 景点名），可复制 */}
      <div className="relative mt-1.5">
        <MapPin className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
        <input
          readOnly
          tabIndex={-1}
          value={detailAddress}
          placeholder="选择地点后自动填入详细地址"
          className="border-input bg-muted/50 text-muted-foreground h-9 w-full cursor-default rounded-md border pr-8 pl-8 text-sm"
        />
        {detailAddress && (
          <button
            type="button"
            aria-label="复制详细地址"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => navigator.clipboard?.writeText(detailAddress).then(() => toast.success("地址已复制"))}
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2"
          >
            <Copy className="size-3.5" />
          </button>
        )}
      </div>

      {open && items.length > 0 && (
        <ul className="bg-popover absolute top-full right-0 left-0 z-50 mt-1 max-h-64 overflow-auto rounded-md border shadow-xl">
          {items.map((p, i) => (
            <li key={`${p.poi_id}-${i}`}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                className="hover:bg-muted flex w-full flex-col items-start px-3 py-2 text-left text-sm"
                onClick={() => pick(p)}
              >
                <span className="font-medium">{p.name}</span>
                <span className="text-muted-foreground text-xs">{[p.province, p.city, p.district, p.address].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 编辑模式下的单个点位行：地址联想（地区前缀 + 景点名）+ 时间选择器 + 景点介绍。
 *  辅助点（餐厅/车站/停车等）默认收起为单行，点击展开。 */
function DraftRow({ value, regionPrefix, onChange, onRemove, index, onDropAt }: { value: ItineraryItemInput; regionPrefix: string; onChange: (patch: Partial<ItineraryItemInput>) => void; onRemove: () => void; index?: number; onDropAt?: (from: number, to: number) => void }) {
  const site = useSiteConfig()
  const isAux = AUX_TYPES.has(value.point_type)
  const [collapsed, setCollapsed] = useState(isAux)
  const [aiWriting, setAiWriting] = useState(false)
  const draggable = index !== undefined && onDropAt !== undefined

  const dragProps = draggable
    ? {
        onDragOver: (e: React.DragEvent) => e.preventDefault(),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault()
          const from = Number(e.dataTransfer.getData("text/draft-index"))
          if (!Number.isNaN(from) && from !== index) onDropAt!(from, index!)
        },
      }
    : {}

  const handle = draggable ? (
    <span
      role="button"
      tabIndex={0}
      aria-label="拖拽排序"
      title="拖动调整顺序"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/draft-index", String(index))
        e.dataTransfer.effectAllowed = "move"
      }}
      className="text-muted-foreground hover:text-foreground mt-0.5 size-5 shrink-0 cursor-grab active:cursor-grabbing"
    >
      <GripVertical className="size-4" />
    </span>
  ) : null

  if (collapsed) {
    return (
      <div className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm shadow-xs" {...dragProps}>
        {handle}
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={() => setCollapsed(false)}
        >
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
            <ChevronRight className="size-3.5" />
          </span>
          <span className="shrink-0 tabular-nums text-muted-foreground">{value.arrival_time || "—"}</span>
          <span className="truncate font-medium">{value.place_name || "未命名点位"}</span>
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{value.point_type}</span>
          {!value.include_in_route && <span className="shrink-0 text-xs text-muted-foreground">不进主路线</span>}
        </button>
        <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive size-7 shrink-0" aria-label="删除点位" onClick={onRemove}>
          <Trash2 className="size-4" />
        </Button>
      </div>
    )
  }

  return (
    <div className="rounded-xl border bg-card p-3 shadow-xs" {...dragProps}>
      <div className="flex items-start gap-2">
        {handle}
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground mt-0.5 size-8 shrink-0"
          aria-label="收起该点位"
          title="收起"
          onClick={() => setCollapsed(true)}
        >
          <ChevronDown className="size-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <AddressField value={value} defaultRegion={regionPrefix} onChange={onChange} />
        </div>
        <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive mt-0.5 size-8 shrink-0" aria-label="删除点位" onClick={onRemove}>
          <Trash2 className="size-4" />
        </Button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="时间">
          <TimeField value={value.arrival_time} onChange={(v) => onChange({ arrival_time: v })} />
        </Field>
        <Field label="类型">
          <select
            className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
            value={value.point_type}
            onChange={(e) => {
              const t = e.target.value
              onChange({ point_type: t, include_in_route: !AUX_TYPES.has(t) })
            }}
          >
            {POINT_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="第几天">
          <Input className="space-input h-9" type="number" min={1} value={value.day} onChange={(e) => onChange({ day: Math.max(1, Number(e.target.value) || 1) })} />
        </Field>
        <Field label="费用（元）">
          <Input className="space-input h-9" type="number" min={0} value={value.estimated_cost} onChange={(e) => onChange({ estimated_cost: Number(e.target.value) || 0 })} />
        </Field>
      </div>

      <div className="mt-2.5 grid gap-2">
        <Field label="介绍">
          <div className="grid gap-1.5">
            <textarea
              className="border-input bg-background min-h-[3.25rem] w-full resize-y rounded-md border px-2.5 py-1.5 text-sm leading-6"
              placeholder="这个点位的亮点 / 安排（可留空，或点右侧「AI 帮我写」）"
              value={value.reason}
              onChange={(e) => onChange({ reason: e.target.value })}
            />
            {site.ai_itinerary_stop_write_enabled !== false && (
              <button
                type="button"
                disabled={aiWriting || !value.place_name}
                onClick={async () => {
                  setAiWriting(true)
                  try {
                    const [text] = await generateDescriptions(regionPrefix || "", [
                      { place_name: value.place_name, region: regionPrefix, address: (value as any).address_query || "" },
                    ])
                    if (text) onChange({ reason: text })
                    else toast.error("AI 未能生成内容")
                  } catch {
                    toast.error("AI 生成失败，请稍后重试")
                  } finally {
                    setAiWriting(false)
                  }
                }}
                className="text-primary ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs hover:bg-primary/5 disabled:opacity-60"
              >
                <Sparkles className={cn("size-3.5", aiWriting && "animate-spin")} />
                {aiWriting ? "生成中…" : "AI 帮我写"}
              </button>
            )}
          </div>
        </Field>
        <label className="text-muted-foreground flex items-center gap-2 text-xs">
          <input type="checkbox" className="size-3.5" checked={value.include_in_route} onChange={(e) => onChange({ include_in_route: e.target.checked })} />
          进地图主路线
        </label>

        {/* 点位图片（最多 9 张），可单独控制是否显示在社区 */}
        <div className="rounded-lg border border-dashed p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-muted-foreground text-xs">点位图片（{value.images?.length || 0}/9）</span>
            <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                className="size-3.5"
                checked={value.show_in_community !== false}
                onChange={(e) => onChange({ show_in_community: e.target.checked })}
              />
              分享到社区时显示
            </label>
          </div>
          <StopImages
            images={value.images || []}
            onChange={(images) => onChange({ images })}
          />
        </div>
      </div>
    </div>
  )
}

/** 点位图片：缩略图网格 + 上传（最多 9 张）。 */
function StopImages({ images, onChange }: { images: string[]; onChange: (images: string[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    setUploading(true)
    try {
      const next = [...images]
      for (const file of Array.from(files)) {
        if (next.length >= 9) break
        if (!file.type.startsWith("image/")) continue
        try {
          next.push(await uploadImage(file))
        } catch {
          toast.error("部分图片上传失败")
        }
      }
      onChange(next.slice(0, 9))
    } finally {
      setUploading(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {images.map((url, i) => (
        <div key={i} className="group/img relative size-14 overflow-hidden rounded-md border">
          <img src={url} alt="" className="size-full object-cover" />
          <button
            type="button"
            aria-label="移除图片"
            onClick={() => onChange(images.filter((_, idx) => idx !== i))}
            className="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-black/60 text-white opacity-0 group-hover/img:opacity-100"
          >
            <X className="size-3" />
          </button>
        </div>
      ))}
      {images.length < 9 && (
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="text-muted-foreground hover:text-foreground grid size-14 place-items-center rounded-md border border-dashed"
          aria-label="添加图片"
        >
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = ""
        }}
      />
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-foreground/70 text-[13px] font-medium">{label}</span>
      {children}
    </label>
  )
}

function countByGroup(items: ItineraryItem[], key: GroupKey) {
  return items.filter((item) => itemGroup(item) === key).length
}

/** 行程封面：方形预览 + 旁边上传/更换按钮。 */
function CoverUploader({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  async function upload(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("请选择图片文件")
    setUploading(true)
    try {
      const url = await uploadImage(file)
      onChange(url)
      toast.success("封面已上传")
    } catch {
      toast.error("上传失败")
    } finally {
      setUploading(false)
    }
  }
  return (
    <div className="flex items-center gap-2">
      <div className="bg-muted grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg border">
        {value ? <img src={value} alt="封面" className="size-full object-cover" /> : <Pencil className="text-muted-foreground size-4" />}
      </div>
      <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
        {uploading ? <Loader2 className="size-3.5 animate-spin" /> : null}
        {value ? "更换封面" : "上传封面"}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) upload(f)
          e.target.value = ""
        }}
      />
    </div>
  )
}

function Chip({ children, highlight }: { children: React.ReactNode; highlight?: boolean }) {
  return (
    <span className={cn("rounded-full px-3 py-1", highlight ? "bg-emerald-100 text-emerald-700" : "bg-muted text-muted-foreground")}>
      {children}
    </span>
  )
}

function Tag({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  return (
    <span className={cn("rounded-md px-2 py-0.5 text-xs", warn ? "bg-amber-100 text-amber-700" : "bg-muted text-muted-foreground")}>
      {children}
    </span>
  )
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground shrink-0">{label}</dt>
      <dd className="min-w-0 flex-1 truncate text-right font-medium" title={value}>
        {value}
      </dd>
    </div>
  )
}

/** 用户端页头（不依赖管理端 Sidebar 上下文）。 */
function UserHeader({ title }: { title: string }) {
  return (
    <header className="bg-background/90 sticky top-0 z-10 flex h-14 items-center border-b px-4 backdrop-blur lg:hidden">
      <span className="truncate text-sm font-medium">{title}</span>
    </header>
  )
}
