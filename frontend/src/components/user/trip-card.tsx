import { useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { CalendarDays, Check, ChevronLeft, ChevronRight, Loader2, Map as MapIcon, MapPinned, Pencil, Route, Share2, Trash2, WalletCards } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardFooter, CardTitle } from "@/components/ui/card"
import { ShareToCommunityModal } from "@/components/user/share-to-community-modal"
import { useAuth } from "@/lib/auth"
import type { Itinerary } from "@/lib/user-api"
import { cn } from "@/lib/utils"

/** 图标按钮：悬停显示深色提示（类似工具栏），视觉更省空间。 */
function IconAction({
  label,
  children,
  className,
  asChild,
  ...props
}: {
  label: string
  children: React.ReactNode
  className?: string
  asChild?: boolean
} & React.ComponentProps<typeof Button>) {
  return (
    <span className="group/ia relative inline-flex">
      <Button
        variant="ghost"
        size="icon"
        asChild={asChild}
        aria-label={label}
        className={cn("text-muted-foreground hover:text-foreground size-9 rounded-full border border-transparent hover:border-border", className)}
        {...props}
      >
        {children as any}
      </Button>
      <span className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 rounded-lg bg-[#1f2320] px-2.5 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 transition-opacity group-hover/ia:opacity-100">
        {label}
        <span className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-[#1f2320]" />
      </span>
    </span>
  )
}

function readNumber(value: unknown, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function destinationOf(itinerary: Itinerary) {
  return String(itinerary.request_json?.destination || itinerary.title || "未命名目的地")
}

function daysOf(itinerary: Itinerary) {
  return readNumber(itinerary.request_json?.days, Math.max(...itinerary.items.map((item) => item.day), 1))
}

function budgetOf(itinerary: Itinerary) {
  const value = itinerary.request_json?.budget
  if (typeof value === "string" && value.trim()) return value
  if (typeof value === "number" && value > 0) return `¥${Math.round(value)}`
  return itinerary.total_cost > 0 ? `¥${Math.round(itinerary.total_cost)}` : "待估算"
}

export function TripCard({
  itinerary,
  mapUrl,
  onGenerateMap,
  onDelete,
  mapLoading = false,
  compact = false,
}: {
  itinerary: Itinerary
  mapUrl?: string
  onGenerateMap?: () => void
  onDelete?: () => void
  mapLoading?: boolean
  compact?: boolean
}) {
  const days = daysOf(itinerary)
  const routeItems = useMemo(
    () =>
      itinerary.items
        .filter((item) => (item.meta_json as any)?.include_in_route !== false)
        .slice()
        .sort((a, b) => a.day - b.day || a.order_no - b.order_no),
    [itinerary.items],
  )
  const [previewDay, setPreviewDay] = useState(1)
  const dayItems = routeItems.filter((item) => item.day === previewDay).slice(0, compact ? 4 : 6)
  const hasMap = !!(mapUrl || itinerary.map_url)
  const cover = String((itinerary.request_json as any)?.cover_image_url || "")
  const navigate = useNavigate()
  const { auth } = useAuth()
  const [shareOpen, setShareOpen] = useState(false)

  function onShareClick() {
    if (!auth?.token) {
      location.href = `/login?redirect=${encodeURIComponent("/app/trips")}`
      return
    }
    setShareOpen(true)
  }

  return (
    <Card
      onClick={() => navigate(`/app/itineraries/${itinerary.id}`)}
      className="relative cursor-pointer gap-0 rounded-2xl border-[#e6e8e4] py-0 shadow-[0_8px_28px_rgba(24,34,28,.06)] transition-shadow hover:shadow-[0_10px_34px_rgba(24,34,28,.12)]"
    >
      {/* 状态行 */}
      <div className="flex items-center justify-between gap-2 rounded-t-2xl border-b bg-muted px-4 py-2">
        <span className="space-text flex items-center gap-1.5 text-xs font-medium">
          <Check className="size-3.5" /> 攻略已保存
        </span>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-medium",
            hasMap ? "bg-emerald-100 text-emerald-700" : "bg-muted text-muted-foreground",
          )}
        >
          {hasMap ? "地图已就绪" : "地图未生成"}
        </span>
      </div>

      {/* 主体：列表=左图(等高于主体)右内容；网格=上图下内容（无图则不显示图片） */}
      <div className={cn(compact ? "flex flex-col" : "flex items-stretch gap-4 px-4 pt-4 pb-3")}>
        {cover && (
          <div className={cn("shrink-0 overflow-hidden bg-muted", compact ? "aspect-[16/9] w-full" : "w-32 self-stretch rounded-lg")}>
            <img src={cover} alt={itinerary.title} className="size-full object-cover" />
          </div>
        )}

        <div className={cn("flex min-w-0 flex-1 flex-col", compact && "px-4 py-3")}>
          <CardTitle className="truncate text-base">{itinerary.title}</CardTitle>
          <p className="text-muted-foreground mt-1 text-sm">{destinationOf(itinerary)}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="text-muted-foreground flex items-center gap-1.5 rounded-full bg-[#f2f4f0] px-3 py-1">
              <CalendarDays className="size-3.5" />
              {days} 天{days > 1 ? ` ${days - 1} 夜` : ""}
            </span>
            <span className="text-muted-foreground flex items-center gap-1.5 rounded-full bg-[#f2f4f0] px-3 py-1">
              <WalletCards className="size-3.5" />
              预算 {budgetOf(itinerary)}
            </span>
            <span className="text-muted-foreground flex items-center gap-1.5 rounded-full bg-[#f2f4f0] px-3 py-1">
              <Route className="size-3.5" />
              {routeItems.length} 个点位
            </span>
          </div>

          {/* 行程预览 */}
          <div className="mt-3 flex min-h-0 flex-1 flex-col">
            {routeItems.length > 0 ? (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-muted-foreground text-xs font-medium">行程预览</span>
                  {days > 1 && (
                    <div className="flex items-center gap-1 text-xs" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" className="size-6" onClick={() => setPreviewDay((d) => Math.max(1, d - 1))} disabled={previewDay <= 1}>
                        <ChevronLeft className="size-3.5" />
                      </Button>
                      <span className="text-muted-foreground tabular-nums">
                        第 {previewDay} 天 / 共 {days} 天
                      </span>
                      <Button variant="ghost" size="icon" className="size-6" onClick={() => setPreviewDay((d) => Math.min(days, d + 1))} disabled={previewDay >= days}>
                        <ChevronRight className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
                <ul className="grid gap-1.5">
                  {dayItems.map((item) => (
                    <li key={item.id} className="flex items-start gap-2 text-sm">
                      <span className="text-muted-foreground w-11 shrink-0 tabular-nums">{item.arrival_time || "—"}</span>
                      <span className="min-w-0 truncate">{item.place_name}</span>
                    </li>
                  ))}
                  {dayItems.length === 0 && <li className="text-muted-foreground text-sm">当天暂无点位</li>}
                </ul>
              </>
            ) : (
              <p className="text-muted-foreground rounded-md border border-dashed p-3 text-sm">
                攻略正文已生成，结构化点位仍在解析或暂未保存。
              </p>
            )}
          </div>
        </div>
      </div>

      <CardFooter
        className="flex items-center justify-end gap-1 rounded-b-2xl border-t px-4 py-2"
        onClick={(e) => e.stopPropagation()}
      >
        <IconAction label="前往编辑" asChild>
          <Link to={`/app/itineraries/${itinerary.id}?edit=1`}>
            <Pencil className="size-4" />
          </Link>
        </IconAction>
        <IconAction
          label={hasMap ? "重新生成地图" : "生成高德专属地图"}
          disabled={mapLoading}
          onClick={() => onGenerateMap?.()}
        >
          {mapLoading ? <Loader2 className="size-4 animate-spin" /> : <MapPinned className="size-4" />}
        </IconAction>
        {hasMap && (
          <IconAction label="打开高德地图" asChild>
            <a href={mapUrl || itinerary.map_url} target="_blank" rel="noopener noreferrer">
              <MapIcon className="size-4" />
            </a>
          </IconAction>
        )}
        {onDelete && (
          <IconAction label="删除行程" onClick={() => onDelete()}>
            <Trash2 className="size-4" />
          </IconAction>
        )}
        <IconAction label="分享到社区" onClick={onShareClick}>
          <Share2 className="size-4" />
        </IconAction>
      </CardFooter>

      <ShareToCommunityModal itinerary={itinerary} open={shareOpen} onOpenChange={setShareOpen} />
    </Card>
  )
}
