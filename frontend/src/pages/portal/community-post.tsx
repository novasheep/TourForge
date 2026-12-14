import { useMemo, useState } from "react"
import { useParams, Link, useNavigate } from "react-router-dom"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  ArrowDown,
  Bookmark,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  Eye,
  Flame,
  Map as MapIcon,
  MessageSquare,
  Pencil,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  ThumbsUp,
  UserRound,
  Wallet,
  Wand2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { SmartImage } from "@/components/portal/smart-image"
import { MarkdownMessage } from "@/components/user/markdown"
import { MarkdownEditor } from "@/components/common/markdown-editor"
import { AmapView } from "@/components/user/amap-view"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  addCommunityComment,
  aiPostTitle,
  aiRewriteContent,
  collectCommunityPost,
  deleteCommunityComment,
  deleteCommunityPost,
  fetchCommunityComments,
  fetchCommunityPost,
  likeCommunityPost,
  saveCommunityRouteToItinerary,
  toggleCommentLike,
  updateCommunityComment,
  updateCommunityPost,
  type CommunityPost,
} from "@/lib/community"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { fetchPublishedItinerary, type Itinerary, type ItineraryItem } from "@/lib/user-api"
import { useCachedRoute } from "@/lib/use-cached-route"
import { TransitLine } from "@/components/user/route-leg-transit"
import { cn } from "@/lib/utils"
import { useAuth } from "@/lib/auth"
import { confirmDialog } from "@/components/common/confirm-dialog"

/** 发帖时间：当天显示时间，否则显示日期。 */
function formatDate(value?: string) {
  if (!value) return ""
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const pad = (n: number) => String(n).padStart(2, "0")
  return sameDay ? `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 评论时间：刚刚 / N分钟前 / N小时前 / 日期。 */
function relativeTime(value?: string) {
  if (!value) return ""
  const t = new Date(value).getTime()
  if (Number.isNaN(t)) return String(value).slice(0, 10)
  const diff = Date.now() - t
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return "刚刚"
  if (diff < hour) return `${Math.floor(diff / minute)}分钟前`
  if (diff < day) return `${Math.floor(diff / hour)}小时前`
  if (diff < 30 * day) return `${Math.floor(diff / day)}天前`
  const d = new Date(value)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** 评论头像：有头像用图片，没有则用昵称首字。 */
function CommentAvatar({ src, name, small = false }: { src?: string; name: string; small?: boolean }) {
  const cls = small ? "size-7 text-xs" : "size-9 text-sm"
  if (src) {
    return <img src={src} alt={name} loading="lazy" className={`${cls} shrink-0 rounded-full object-cover`} />
  }
  return (
    <span className={`grid ${cls} shrink-0 place-items-center rounded-full bg-portal-forest/12 font-medium text-portal-forest`} aria-hidden>
      {(name || "旅").slice(0, 1)}
    </span>
  )
}

function groupByDay(items: ItineraryItem[]): [number, ItineraryItem[]][] {
  const map = new Map<number, ItineraryItem[]>()
  for (const it of items) {
    const d = it.day || 1
    if (!map.has(d)) map.set(d, [])
    map.get(d)!.push(it)
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, list]) => [day, list.slice().sort((x, y) => (x.order_no || 0) - (y.order_no || 0))])
}

/** 关联行程卡片：图3 式简洁头，仅标题 + 点位数 + 查看入口。 */
function ItineraryRefCard({ itinerary, canEdit = false }: { itinerary: Itinerary; canEdit?: boolean }) {
  const hours = Math.round(itinerary.total_minutes / 60) || 1
  return (
    <section className="mt-10 rounded-2xl border border-portal-line bg-white/60 p-5">
      <p className="text-portal-forest text-xs font-medium">关联行程</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{itinerary.title}</h2>
          <p className="text-portal-warmgray mt-1 text-sm">
            {itinerary.items.length} 个点位 · 预计 {hours} 小时
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Link
              to={`/app/itineraries/${itinerary.id}?edit=1`}
              className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest px-4 py-2 text-sm font-medium text-white hover:bg-[#245741]"
            >
              <Pencil className="size-3.5" /> 编辑行程
            </Link>
          )}
          <a
            href="#published-itinerary"
            className="portal-ring inline-flex items-center gap-1.5 rounded-full border border-portal-line px-4 py-2 text-sm font-medium hover:bg-portal-forest/8"
          >
            查看公开行程 <ArrowUpRight className="size-4" />
          </a>
        </div>
      </div>
    </section>
  )
}

/** 行程详情区：桌面左侧逐站时间轴、右侧地图，窄屏上下排列。 */
function ItineraryDetails({ itinerary, postId }: { itinerary: Itinerary; postId: number }) {
  const { auth } = useAuth()
  const [active, setActive] = useState<ItineraryItem | null>(null)
  const [showMapLabels, setShowMapLabels] = useState(true)
  const days = groupByDay(itinerary.items)
  // 与地图编号同序：按天、再按点位顺序取有坐标的点位。
  const mapStops = useMemo(
    () => days.flatMap(([, items]) => items).filter((it) => Number(it.longitude) && Number(it.latitude) && it.verification_status !== "failed"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itinerary.id, itinerary.items],
  )
  const routeMode = String((itinerary.request_json as any)?.transport || "driving")
  const destination = String((itinerary.request_json as any)?.destination || "")
  const routeCity = /[一-龥]{2,12}(?:市|自治州|地区)/.exec(destination)?.[0] || ""

  // 已登录时查询当前公开点位的路线；未登录浏览只读取公开缓存。
  const route = useCachedRoute({
    points: mapStops.map((s) => ({ name: s.place_name, longitude: Number(s.longitude), latitude: Number(s.latitude) })),
    mode: routeMode,
    city: routeCity,
    scopeType: "community_post",
    scopeId: postId,
    day: 0,
    enabled: !!auth?.token,
    readOnly: !auth?.token,
  })
  // 按「起点→终点」名索引 leg，供逐站点位匹配交通耗时
  const legMap = useMemo(() => {
    const map = new Map<string, (typeof route.legs)[number]>()
    for (const leg of route.legs) {
      if (leg.status === "ok" && leg.from_name && leg.to_name) map.set(`${leg.from_name}>${leg.to_name}`, leg)
    }
    return map
  }, [route.legs])

  return (
    <section id="published-itinerary" className="mt-8 grid scroll-mt-20 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="grid min-w-0 gap-8">
        {route.status === "failed" && (
          <p role="status" className="text-sm text-portal-warmgray">交通路线查询失败，请在地图上点击重新查询。</p>
        )}
        {days.map(([day, items]) => (
          <div key={day}>
            <div className="mb-4 flex items-center gap-3">
              <span className="portal-ring rounded-lg border border-portal-line bg-white px-3 py-1 text-sm font-semibold text-portal-ink">
                Day {day}
              </span>
              <span className="text-portal-warmgray h-px flex-1 bg-portal-line" />
            </div>

            <ol className="relative grid gap-6 pl-1">
              {items.map((it, i) => {
                const meta = (it.meta_json || {}) as any
                const photos: string[] = meta.show_in_community === false ? [] : (Array.isArray(meta.images) ? meta.images : [])
                const cost = Number(it.estimated_cost) || 0
                const next = items[i + 1]
                const leg = next ? legMap.get(`${it.place_name}>${next.place_name}`) : undefined
                return (
                  <li key={it.id} className="relative flex gap-4">
                    {/* 站点序号 + 竖线 */}
                    <div className="flex flex-col items-center">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-portal-forest text-sm font-bold text-white">
                        {i + 1}
                      </span>
                      <span className="mt-1 w-px flex-1 bg-portal-line" />
                    </div>
                    <div className="flex-1">
                      {/* 站点内容卡片 */}
                      <button
                        type="button"
                        onClick={() => setActive(it)}
                        className="portal-ring flex w-full flex-col gap-3 rounded-2xl border border-portal-line bg-white/70 p-4 text-left transition-colors hover:bg-portal-forest/6 sm:flex-row"
                      >
                        {photos.length > 0 && (
                          <img src={photos[0]} alt={it.place_name} loading="lazy" className="h-40 w-full rounded-xl object-cover sm:h-28 sm:w-40 sm:shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <h3 className="text-lg font-semibold leading-snug">{it.place_name}</h3>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-portal-warmgray">
                            <span className="flex items-center gap-1.5">
                              <Clock className="size-3.5" /> 建议 {it.arrival_time || "—"}{it.duration_minutes ? `，游览约 ${it.duration_minutes} 分钟` : ""}
                            </span>
                            <span className="flex items-center gap-1.5">
                              <Wallet className="size-3.5" /> {cost > 0 ? `人均约 ${Math.round(cost)} 元` : "费用待核实"}
                            </span>
                          </div>
                          {it.reason && <p className="text-portal-warmgray mt-2 line-clamp-3 text-sm leading-6">{it.reason}</p>}
                          {photos.length > 1 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {photos.slice(1, 5).map((url, pi) => (
                                <img key={pi} src={url} alt="" loading="lazy" className="size-12 rounded-md border object-cover" />
                              ))}
                            </div>
                          )}
                        </div>
                      </button>
                      {/* 与下一站之间的交通耗时：多模式，点击打开高德导航 */}
                      {next && (
                        <TransitLine
                          leg={leg}
                          from={{ name: it.place_name, longitude: Number(it.longitude), latitude: Number(it.latitude) }}
                          to={{ name: next.place_name, longitude: Number(next.longitude), latitude: Number(next.latitude) }}
                          mode={routeMode}
                          loading={route.status === "loading"}
                          emptyText={route.status === "failed" || route.status === "partial" ? "暂未获取到此路段交通，请重新查询" : undefined}
                        />
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        ))}
      </div>

      {/* 桌面右侧吸顶地图；窄屏顺序展示。 */}
      {mapStops.length > 0 && (
        <div className="relative h-[360px] min-w-0 overflow-hidden rounded-2xl border border-portal-line md:h-[440px] lg:sticky lg:top-24 lg:h-[560px]">
          <AmapView
            stops={mapStops}
            activeId={active?.id ?? null}
            showAuxiliary
            showLabels={showMapLabels}
            routePolylines={route.polylines}
            connectStops={false}
            onSelect={(id) => setActive(mapStops.find((s) => s.id === id) || null)}
          />
          {auth?.token && mapStops.length >= 2 && (
            <button type="button" aria-label="重新查询交通路线" title="重新查询交通路线"
              onClick={route.refresh} disabled={route.refreshing || route.status === "loading"}
              className="map-ctrl absolute top-3 right-3 z-10 grid size-9 place-items-center disabled:opacity-50">
              <RefreshCw className={cn("size-4", (route.refreshing || route.status === "loading") && "animate-spin")} />
            </button>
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

        </div>
      )}

      {/* 点位详情弹窗 */}
      <SpotDialog item={active} onClose={() => setActive(null)} />
    </section>
  )
}

/** 点位详情弹窗：时间 + 地区前缀 + 介绍。 */
function SpotDialog({ item, onClose }: { item: ItineraryItem | null; onClose: () => void }) {
  if (!item) return null
  const m = (item.meta_json || {}) as any
  const region = m.region || [m.province, m.city, m.district].filter(Boolean).join("")
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {region && <p className="text-portal-warmgray text-xs">{region}</p>}
            <h3 className="mt-0.5 text-lg font-semibold">{item.place_name}</h3>
          </div>
          <button type="button" className="text-portal-warmgray hover:text-portal-ink" onClick={onClose} aria-label="关闭">
            <X className="size-5" />
          </button>
        </div>
        <div className="text-portal-warmgray mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span>{m.point_type || "景点"}</span>
          {item.arrival_time && <span>建议 {item.arrival_time}</span>}
          {!!item.duration_minutes && <span>{item.duration_minutes} 分钟</span>}
          {!!item.estimated_cost && <span>¥{item.estimated_cost}</span>}
        </div>
        {item.reason && <p className="mt-3 text-sm leading-7 text-portal-ink">{item.reason}</p>}
      </div>
    </div>
  )
}

/** 旅行攻略详情：Markdown 正文（作者可内联编辑 + AI 辅助）+ 关联行程（逐日 + 地图）+ 互动。 */
export default function PortalCommunityPost() {
  const { postId } = useParams()
  const id = Number(postId)
  const { auth } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [comment, setComment] = useState("")
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState("")
  const [editContent, setEditContent] = useState("")
  const [titleLoading, setTitleLoading] = useState(false)
  const [rewriteLoading, setRewriteLoading] = useState(false)
  const [editComment, setEditComment] = useState<number | null>(null)
  const [editCommentText, setEditCommentText] = useState("")
  const [deleteCommentId, setDeleteCommentId] = useState<number | null>(null)
  const [previewImage, setPreviewImage] = useState<{ src: string; alt: string } | null>(null)
  const [replyTarget, setReplyTarget] = useState<{ id: number; name: string } | null>(null)
  const [replyText, setReplyText] = useState("")

  const { data: post, isLoading } = useQuery({
    queryKey: ["portal", "community-post", id],
    queryFn: () => fetchCommunityPost(id),
    enabled: !!id,
  })
  const { data: itinerary, isLoading: itineraryLoading, isError: itineraryError, refetch: retryItinerary } = useQuery({
    queryKey: ["portal", "community-post-itinerary", id],
    queryFn: () => fetchPublishedItinerary(id),
    enabled: !!post?.itinerary_id,
  })
  const { data: comments = [] } = useQuery({
    queryKey: ["portal", "community-comments", id],
    queryFn: () => fetchCommunityComments(id),
    enabled: !!id,
  })

  const isAuthor = !!auth?.userId && !!post?.user_id && auth.userId === post.user_id

  const patchPost = (patch: Partial<CommunityPost>) =>
    qc.setQueryData<CommunityPost | null>(["portal", "community-post", id], (prev) => (prev ? { ...prev, ...patch } : prev))

  const like = useMutation({
    mutationFn: () => likeCommunityPost(id),
    onMutate: () => {
      if (!post) return
      patchPost({ liked: !post.liked, like_count: post.like_count + (post.liked ? -1 : 1) })
    },
    onSuccess: (res) => patchPost({ liked: res.liked, like_count: res.like_count }),
    onError: () => {
      qc.invalidateQueries({ queryKey: ["portal", "community-post", id] })
      toast.error("操作失败，请稍后重试")
    },
  })

  const collect = useMutation({
    mutationFn: () => collectCommunityPost(id),
    onMutate: () => {
      if (!post) return
      patchPost({ collected: !post.collected, collect_count: post.collect_count + (post.collected ? -1 : 1) })
    },
    onSuccess: (res) => patchPost({ collected: res.collected, collect_count: res.collect_count }),
    onError: () => {
      qc.invalidateQueries({ queryKey: ["portal", "community-post", id] })
      toast.error("操作失败，请稍后重试")
    },
  })

  const beginReply = (target: { id: number; name: string }) => {
    setReplyTarget(target)
    setReplyText("")
  }
  const cancelReply = () => {
    setReplyTarget(null)
    setReplyText("")
  }

  const commentM = useMutation({    mutationFn: () => addCommunityComment(id, comment.trim()),
    onSuccess: () => {
      setComment("")
      qc.invalidateQueries({ queryKey: ["portal", "community-comments", id] })
      qc.invalidateQueries({ queryKey: ["portal", "community-post", id] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "评论失败，请稍后重试"),
  })

  const editCommentM = useMutation({
    mutationFn: (cid: number) => updateCommunityComment(id, cid, editCommentText.trim()),
    onSuccess: () => {
      setEditComment(null)
      qc.invalidateQueries({ queryKey: ["portal", "community-comments", id] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "修改失败"),
  })

  const replyM = useMutation({
    mutationFn: (target: { id: number; name: string }) => addCommunityComment(id, replyText.trim(), target.id),
    onSuccess: () => {
      setReplyTarget(null)
      setReplyText("")
      qc.invalidateQueries({ queryKey: ["portal", "community-comments", id] })
      qc.invalidateQueries({ queryKey: ["portal", "community-post", id] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "回复失败，请稍后重试"),
  })

  const commentLikeM = useMutation({
    mutationFn: (cid: number) => toggleCommentLike(id, cid),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["portal", "community-comments", id] }),
    onError: (e: any) => toast.error(e?.response?.data?.detail || "点赞失败"),
  })

  const delCommentM = useMutation({
    mutationFn: (cid: number) => deleteCommunityComment(id, cid),
    onSuccess: () => {
      setDeleteCommentId(null)
      qc.invalidateQueries({ queryKey: ["portal", "community-comments", id] })
      qc.invalidateQueries({ queryKey: ["portal", "community-post", id] })
    },
    onError: (e: any) => {
      setDeleteCommentId(null)
      toast.error(e?.response?.data?.detail || "删除失败")
    },
  })

  const saveRoute = useMutation({
    mutationFn: () => saveCommunityRouteToItinerary(id),
    onSuccess: (saved) => {
      toast.success("已保存为我的行程副本")
      navigate(`/app/itineraries/${saved.itinerary_id}`)
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const saveEdit = useMutation({
    mutationFn: () => updateCommunityPost(id, { title: editTitle.trim(), content: editContent }),
    onSuccess: () => {
      setEditing(false)
      qc.invalidateQueries({ queryKey: ["portal", "community-post", id] })
      toast.success("已保存修改")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const withdraw = useMutation({
    mutationFn: () => deleteCommunityPost(id),
    onSuccess: () => {
      toast.success("已撤回分享")
      navigate("/community")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "撤回失败"),
  })

  function requireLogin() {
    location.href = `/login?redirect=${encodeURIComponent(`/community/${id}`)}`
  }

  function startEdit() {
    setEditTitle(post?.title || "")
    setEditContent(post?.content || post?.excerpt || "")
    setEditing(true)
  }

  async function genTitle() {
    if (!editContent.trim()) {
      toast.info("先写一点正文，再生成标题")
      return
    }
    setTitleLoading(true)
    try {
      const t = await aiPostTitle(editContent)
      if (t) setEditTitle(t)
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "标题生成失败")
    } finally {
      setTitleLoading(false)
    }
  }

  async function aiRewrite() {
    if (!editContent.trim()) {
      toast.info("先写一点正文，再让 AI 改写")
      return
    }
    setRewriteLoading(true)
    try {
      const t = await aiRewriteContent(editContent)
      if (t) setEditContent(t)
      toast.success("已改写文案")
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "改写失败")
    } finally {
      setRewriteLoading(false)
    }
  }

  if (isLoading) {
    return <div className="mx-auto max-w-3xl px-5 py-16 text-center text-portal-warmgray">正在读取攻略…</div>
  }

  if (!post) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col items-center justify-center px-6 text-center">
        <MessageSquare className="size-7 text-portal-sage" />
        <h1 className="mt-4 text-xl font-semibold">攻略暂不可用</h1>
        <p className="mt-2 max-w-md text-sm leading-7 text-portal-warmgray">该攻略可能已被作者撤回。你仍然可以先让 AI 帮你规划一段旅程。</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/app/ai" className="portal-ring rounded-full bg-portal-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-[#245741]">
            让 AI 帮我规划
          </Link>
          <Link to="/community" className="portal-ring inline-flex items-center gap-1.5 rounded-full border border-portal-line px-5 py-2.5 text-sm font-medium hover:bg-portal-forest/8">
            <ArrowLeft className="size-4" /> 返回社区
          </Link>
        </div>
      </div>
    )
  }

  return (
    <article className="mx-auto w-[92%] max-w-[900px] py-8 md:py-12">
      <Link to="/community" className="portal-ring inline-flex items-center gap-1.5 text-sm text-portal-warmgray hover:text-portal-ink">
        <ArrowLeft className="size-4" /> 旅行社区
      </Link>

      {/* 标题区：编辑时像直接在标题上改（图2 效果） */}
      {editing ? (
        <input
          autoFocus
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          placeholder="攻略标题"
          maxLength={60}
          className="mt-5 w-full border-b-2 border-portal-forest bg-transparent text-[30px] leading-tight font-semibold tracking-tight outline-none sm:text-[38px]"
        />
      ) : (
        <h1 className="mt-5 text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-[38px]">{post.title}</h1>
      )}

      {/* 元信息 + 作者 + 互动操作 + 发帖时间 */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-portal-warmgray">
        <span className="flex items-center gap-1.5"><UserRound className="size-4" /> {post.author_name}</span>
        <span className="flex items-center gap-1.5"><CalendarDays className="size-4" /> {post.days} 天</span>
        {post.published_at && (
          <span className="flex items-center gap-1.5 text-xs">
            <Clock className="size-3.5" /> {formatDate(post.published_at)} 发布
          </span>
        )}
        <span className="flex items-center gap-1.5 text-xs" title="阅读数（同一浏览器 30 分钟内只计一次）">
          <Eye className="size-3.5" /> {post.view_count ?? 0} 阅读
        </span>
        {(post.hot_score ?? 0) > 0 && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-[#f6ede1] px-2.5 py-0.5 text-xs font-medium text-[#a2691f]"
            title={`热度由阅读、点赞、收藏、评论按时间衰减综合计算（0-100）`}
          >
            <Flame className="size-3.5" /> 热度 {Math.round(post.hot_score ?? 0)} · {post.hot_level}
          </span>
        )}
        {/* 互动：点赞 / 收藏 / 评论（作者行内可直接操作） */}
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (auth?.token ? like.mutate() : requireLogin())}
            aria-label={post.liked ? "取消点赞" : "点赞"}
            className={`portal-ring inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm ${
              post.liked ? "border-portal-forest bg-portal-forest/8 text-portal-forest" : "border-portal-line text-portal-warmgray hover:bg-portal-forest/8"
            }`}
          >
            <Heart className={`size-4 ${post.liked ? "fill-current" : ""}`} /> {post.like_count}
          </button>
          <button
            type="button"
            onClick={() => (auth?.token ? collect.mutate() : requireLogin())}
            aria-label={post.collected ? "取消收藏" : "收藏"}
            className={`portal-ring inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm ${
              post.collected ? "border-portal-forest bg-portal-forest/8 text-portal-forest" : "border-portal-line text-portal-warmgray hover:bg-portal-forest/8"
            }`}
          >
            <Bookmark className={`size-4 ${post.collected ? "fill-current" : ""}`} /> {post.collect_count}
          </button>
          <button
            type="button"
            onClick={() => document.getElementById("post-comments")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            aria-label="查看评论"
            className="portal-ring inline-flex items-center gap-1 rounded-full border border-portal-line px-3 py-1 text-sm text-portal-warmgray hover:bg-portal-forest/8"
          >
            <MessageSquare className="size-4" /> {post.comment_count}
          </button>
        </span>
        {isAuthor && !editing && (
          <span className="flex items-center gap-3">
            <button type="button" className="portal-ring inline-flex items-center gap-1 text-portal-forest hover:underline" onClick={startEdit}>
              <Pencil className="size-3.5" /> 编辑
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-[#a6423a] hover:underline"
              disabled={withdraw.isPending}
              onClick={async () => {
                if (await confirmDialog({ title: "撤回分享", description: "撤回后其他旅行者将无法再看到。" })) withdraw.mutate()
              }}
            >
              <Trash2 className="size-3.5" /> 撤回
            </button>
          </span>
        )}
      </div>

      {post.cover_image_url && !editing && (
        <SmartImage src={post.cover_image_url} alt={post.title} className="mt-6 aspect-[16/9] w-full rounded-2xl" />
      )}

      {/* 正文：阅读 / 编辑 */}
      {editing ? (
        <div className="mt-6 overflow-hidden rounded-2xl border border-portal-line bg-white shadow-sm">
          {/* 工具栏 */}
          <div className="flex flex-wrap items-center gap-2 border-b border-portal-line bg-portal-forest/4 px-3 py-2">
            <span className="text-sm font-medium text-portal-ink">编辑攻略</span>
            <span className="text-xs text-portal-warmgray">支持 Markdown</span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                title="用 AI 生成标题"
                disabled={titleLoading}
                onClick={genTitle}
                className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest/10 px-3.5 py-1.5 text-sm text-portal-forest hover:bg-portal-forest/20 disabled:opacity-50"
              >
                <Sparkles className="size-4" /> {titleLoading ? "生成标题中…" : "AI 标题"}
              </button>
              <button
                type="button"
                onClick={aiRewrite}
                disabled={rewriteLoading}
                className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest/10 px-3.5 py-1.5 text-sm text-portal-forest hover:bg-portal-forest/20 disabled:opacity-50"
              >
                {rewriteLoading ? <Wand2 className="size-4 animate-pulse" /> : <Wand2 className="size-4" />}
                {rewriteLoading ? "改写中…" : "AI 改写文案"}
              </button>
              <Button variant="outline" size="sm" onClick={() => setEditing(false)} disabled={saveEdit.isPending}>
                <X className="size-4" /> 取消
              </Button>
              <Button size="sm" className="space-btn" onClick={() => saveEdit.mutate()} disabled={saveEdit.isPending || !editTitle.trim()}>
                <Save className="size-4" /> {saveEdit.isPending ? "保存中…" : "保存"}
              </Button>
            </div>
          </div>
          {/* Markdown 编辑器：支持上传图片到 MinIO、从我的图片插入 */}
          <div className="p-3">
            <MarkdownEditor value={editContent} onChange={setEditContent} height="clamp(560px, 72vh, 1000px)" placeholder="# 标题&#10;&#10;在这里用 Markdown 写正文…" />
          </div>
        </div>
      ) : (
        <div className="mt-8">
          <MarkdownMessage
            content={post.content || post.excerpt}
            article
            onImageClick={(src, alt) => setPreviewImage({ src, alt })}
          />
        </div>
      )}

      {/* 行程详情（图6）：紧接正文，左节点 / 右地图，不套卡片 */}
      {!editing && post.itinerary_id && itineraryLoading && (
        <p role="status" className="mt-8 text-sm text-portal-warmgray">正在加载行程安排与地图…</p>
      )}
      {!editing && post.itinerary_id && itineraryError && (
        <div role="alert" className="mt-8 rounded-2xl border border-portal-line p-5">
          <h2 className="font-semibold">行程安排与地图暂时无法加载</h2>
          <p className="mt-2 text-sm text-portal-warmgray">关联行程可能已被删除或暂不可访问，请稍后重试。</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => retryItinerary()}>重新加载</Button>
        </div>
      )}
      {!editing && itinerary && <ItineraryDetails itinerary={itinerary} postId={id} />}

      {/* 关联行程卡片（图3）：简洁引用（作者可进入编辑） */}
      {!editing && itinerary && <ItineraryRefCard itinerary={itinerary} canEdit={isAuthor} />}

      {/* 互动 + 保存为行程（作者本人不显示"保存为我的行程"） */}
      <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-portal-line pt-5">
        <button
          type="button"
          onClick={() => (auth?.token ? like.mutate() : requireLogin())}
          className={`portal-ring inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm ${
            post.liked ? "border-portal-forest bg-portal-forest/8 text-portal-forest" : "border-portal-line text-portal-warmgray hover:bg-portal-forest/8"
          }`}
        >
          <Heart className={`size-4 ${post.liked ? "fill-current" : ""}`} /> {post.like_count}
        </button>
        <button
          type="button"
          onClick={() => (auth?.token ? collect.mutate() : requireLogin())}
          className={`portal-ring inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm ${
            post.collected ? "border-portal-forest bg-portal-forest/8 text-portal-forest" : "border-portal-line text-portal-warmgray hover:bg-portal-forest/8"
          }`}
        >
          <Bookmark className={`size-4 ${post.collected ? "fill-current" : ""}`} /> {post.collect_count}
        </button>
        <span className="inline-flex items-center gap-1.5 text-sm text-portal-warmgray">
          <MessageSquare className="size-4" /> {post.comment_count}
        </span>
        {!isAuthor && (
          <div className="ml-auto">
            <button
              type="button"
              onClick={() => (auth?.token ? saveRoute.mutate() : requireLogin())}
              className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#245741]"
            >
              <MapIcon className="size-4" />
              保存为我的行程
            </button>
          </div>
        )}
      </div>

      {/* 评论 */}
      <section id="post-comments" className="mt-8 scroll-mt-20">
        <h2 className="text-sm font-semibold">评论 {comments.length > 0 && `· ${comments.length}`}</h2>
        <div className="mt-3 flex items-start gap-2">
          <Input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && comment.trim() && !commentM.isPending) {
                if (auth?.token) commentM.mutate()
                else requireLogin()
              }
            }}
            placeholder={auth?.token ? "写下你的想法…" : "登录后即可评论"}
            className="flex-1"
          />
          <Button className="space-btn" disabled={!comment.trim() || commentM.isPending} onClick={() => (auth?.token ? commentM.mutate() : requireLogin())}>
            <Send className="size-4" /> 发送
          </Button>
        </div>
        <ul className="mt-5 grid gap-5">
          {comments.map((c) => {
            const mine = auth?.userId && c.user_id === auth.userId
            return (
              <li key={c.id}>
                <div className="flex items-start gap-3 text-sm">
                  <CommentAvatar src={c.avatar_url} name={c.author_name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-portal-warmgray text-[13px] font-medium">{c.author_name}</span>
                      {c.region && <span className="text-portal-warmgray/75 text-xs">{c.region}</span>}
                      <span className="text-portal-warmgray/75 text-xs">{relativeTime(c.created_at)}</span>
                      <span className="ml-auto flex items-center gap-3 text-xs text-portal-warmgray">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 hover:text-portal-forest"
                          onClick={() => (auth?.token ? beginReply({ id: c.id, name: c.author_name }) : requireLogin())}
                        >
                          <MessageSquare className="size-3.5" /> 回复
                        </button>
                        {mine && editComment !== c.id && (
                          <>
                            <button
                              type="button"
                              className="text-portal-forest hover:underline"
                              onClick={() => {
                                setEditComment(c.id)
                                setEditCommentText(c.content)
                              }}
                            >
                              修改
                            </button>
                            <button
                              type="button"
                              className="text-[#a6423a] hover:underline"
                              onClick={() => setDeleteCommentId(c.id)}
                            >
                              删除
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          aria-label={c.liked ? "取消点赞评论" : "点赞评论"}
                          className={`inline-flex items-center gap-1 hover:text-portal-forest ${c.liked ? "text-portal-forest" : ""}`}
                          onClick={() => (auth?.token ? commentLikeM.mutate(c.id) : requireLogin())}
                        >
                          <ThumbsUp className={`size-3.5 ${c.liked ? "fill-current" : ""}`} /> {c.like_count}
                        </button>
                      </span>
                    </div>
                    {editComment === c.id ? (
                      <div className="mt-2 flex items-start gap-2">
                        <Input value={editCommentText} onChange={(e) => setEditCommentText(e.target.value)} className="flex-1" />
                        <Button size="sm" className="space-btn" disabled={editCommentM.isPending || !editCommentText.trim()} onClick={() => editCommentM.mutate(c.id)}>
                          <Check className="size-3.5" /> 保存
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditComment(null)}>
                          取消
                        </Button>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[15px] leading-7 whitespace-pre-wrap">{c.content}</p>
                    )}
                    {replyTarget?.id === c.id && (
                      <div className="mt-2 flex items-start gap-2">
                        <Input
                          autoFocus
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && replyText.trim() && !replyM.isPending) replyM.mutate(replyTarget)
                            if (e.key === "Escape") cancelReply()
                          }}
                          placeholder={`回复 @${replyTarget.name}…`}
                          className="flex-1"
                        />
                        <Button size="sm" className="space-btn" disabled={!replyText.trim() || replyM.isPending} onClick={() => replyM.mutate(replyTarget)}>
                          <Send className="size-3.5" /> 回复
                        </Button>
                        <Button size="sm" variant="ghost" onClick={cancelReply}>
                          取消
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {!!c.replies?.length && (
                  <ul className="mt-3 ml-12 grid gap-3 border-l border-portal-line/70 pl-3">
                    {c.replies.map((r) => {
                      const replyMine = auth?.userId && r.user_id === auth.userId
                      return (
                        <li key={r.id} className="flex items-start gap-2.5 text-sm">
                          <CommentAvatar src={r.avatar_url} name={r.author_name} small />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-portal-warmgray text-[13px] font-medium">{r.author_name}</span>
                              {r.region && <span className="text-portal-warmgray/75 text-xs">{r.region}</span>}
                              {r.reply_to_name && <span className="text-portal-warmgray/75 text-xs">回复 @{r.reply_to_name}</span>}
                              <span className="text-portal-warmgray/75 text-xs">{relativeTime(r.created_at)}</span>
                              <span className="ml-auto flex items-center gap-3 text-xs text-portal-warmgray">
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 hover:text-portal-forest"
                                  onClick={() => (auth?.token ? beginReply({ id: c.id, name: r.author_name }) : requireLogin())}
                                >
                                  <MessageSquare className="size-3.5" /> 回复
                                </button>
                                {replyMine && (
                                  <button
                                    type="button"
                                    className="text-[#a6423a] hover:underline"
                                    onClick={() => setDeleteCommentId(r.id)}
                                  >
                                    删除
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label={r.liked ? "取消点赞评论" : "点赞评论"}
                                  className={`inline-flex items-center gap-1 hover:text-portal-forest ${r.liked ? "text-portal-forest" : ""}`}
                                  onClick={() => (auth?.token ? commentLikeM.mutate(r.id) : requireLogin())}
                                >
                                  <ThumbsUp className={`size-3.5 ${r.liked ? "fill-current" : ""}`} /> {r.like_count}
                                </button>
                              </span>
                            </div>
                            <p className="mt-1 text-[15px] leading-7 whitespace-pre-wrap">{r.content}</p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
          {comments.length === 0 && <li className="text-sm text-portal-warmgray">还没有评论，来说两句吧。</li>}
        </ul>
      </section>

      {/* 正文图片点击预览 */}
      <Dialog open={!!previewImage} onOpenChange={(open) => !open && setPreviewImage(null)}>
        <DialogContent className="max-w-[92vw] border-0 bg-transparent p-0 shadow-none ring-0 sm:max-w-[92vw]" showCloseButton={false}>
          <DialogTitle className="sr-only">{previewImage?.alt || "图片预览"}</DialogTitle>
          {previewImage && (
            <>
              <img
                src={previewImage.src}
                alt={previewImage.alt}
                className="mx-auto max-h-[86vh] w-auto max-w-full rounded-xl object-contain"
              />
              <button
                type="button"
                aria-label="关闭预览"
                onClick={() => setPreviewImage(null)}
                className="absolute -top-2 -right-2 grid size-9 place-items-center rounded-full bg-white text-foreground shadow"
              >
                <X className="size-4" />
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 删除评论确认（统一风格） */}
      <AlertDialog open={deleteCommentId !== null} onOpenChange={(v) => !v && setDeleteCommentId(null)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>删除这条评论？</AlertDialogTitle>
            <AlertDialogDescription>删除后不可恢复。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-[#a6423a] hover:bg-[#8f372f]"
              disabled={delCommentM.isPending}
              onClick={() => deleteCommentId && delCommentM.mutate(deleteCommentId)}
            >
              {delCommentM.isPending ? "删除中…" : "确认删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 右侧：向上/向下滑动按钮 */}
      {!editing && (
        <div className="fixed right-4 bottom-24 z-40 flex flex-col gap-2 md:right-8">
          <button
            type="button"
            aria-label="向上滚动"
            onClick={() => window.scrollBy({ top: -window.innerHeight * 0.85, behavior: "smooth" })}
            className="portal-ring grid size-10 place-items-center rounded-full border border-portal-line bg-white/90 text-portal-ink shadow-md backdrop-blur transition-colors hover:bg-white"
          >
            <ArrowUp className="size-5" />
          </button>
          <button
            type="button"
            aria-label="向下滚动"
            onClick={() => window.scrollBy({ top: window.innerHeight * 0.85, behavior: "smooth" })}
            className="portal-ring grid size-10 place-items-center rounded-full border border-portal-line bg-white/90 text-portal-ink shadow-md backdrop-blur transition-colors hover:bg-white"
          >
            <ArrowDown className="size-5" />
          </button>
        </div>
      )}
    </article>
  )
}
