import { Navigation } from "lucide-react"
import { amapNavigationUrl, type RouteLeg, type RouteLegOption } from "@/lib/user-api"
import { cn } from "@/lib/utils"

const MODE_LABEL: Record<string, string> = { walking: "步行", driving: "驾车", taxi: "打车", transit: "地铁/公交" }

function modeLabel(mode: string) {
  return MODE_LABEL[mode] || mode
}

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} 米`
}

function opt(leg: RouteLeg | undefined, mode: string): RouteLegOption | undefined {
  return leg?.options?.find((o) => o.mode === mode)
}

/**
 * 生成一到两条交通提示：模式标签由 chip 显示，文本只给耗时/距离/费用。
 * - 近距（≤1.5km）：步行 + 驾车；
 * - 远距：驾车（打车）+ 公交地铁（含预计费用）。
 */
function transitSegments(leg: RouteLeg | undefined): { key: string; text: string; mode: string }[] {
  if (!leg) return []
  // 过滤掉耗时为 0 的方案（如无真实公交数据时的空结果），避免出现「地铁/公交 约 0 分钟」
  const walk = valid(opt(leg, "walking"))
  const drive = valid(opt(leg, "driving"))
  const transit = valid(opt(leg, "transit"))
  const near = (leg.distance_meters || walk?.distance_meters || 0) <= 1500
  const out: { key: string; text: string; mode: string }[] = []
  if (near) {
    if (walk) out.push({ key: "walk", mode: "walking", text: `约 ${walk.duration_minutes} 分钟 · ${formatDistance(walk.distance_meters)}` })
    if (drive) out.push({ key: "drive", mode: "driving", text: `约 ${drive.duration_minutes} 分钟 · ${formatDistance(drive.distance_meters)}` })
  } else {
    if (drive) out.push({ key: "drive", mode: "taxi", text: `约 ${drive.duration_minutes} 分钟 · ${formatDistance(drive.distance_meters)}` })
    if (transit)
      out.push({
        key: "transit",
        mode: "transit",
        text: `约 ${transit.duration_minutes} 分钟${transit.cost > 0 ? ` · 约 ¥${transit.cost}` : ""}`,
      })
    if (!drive && !transit && walk) out.push({ key: "walk", mode: "walking", text: `约 ${walk.duration_minutes} 分钟 · ${formatDistance(walk.distance_meters)}` })
  }
  return out
}

function valid(o: RouteLegOption | undefined): RouteLegOption | undefined {
  return o && (o.duration_minutes || 0) > 0 ? o : undefined
}

interface TransitLineProps {
  leg?: RouteLeg
  from: { name: string; longitude: number; latitude: number }
  to: { name: string; longitude: number; latitude: number }
  /** 主交通方式（用于生成导航链接的默认方式） */
  mode?: string
  loading?: boolean
  emptyText?: string
  className?: string
}

/** 相邻两点之间的交通耗时行：更醒目的字号，点击整行打开高德导航。 */
export function TransitLine({ leg, from, to, mode = "driving", loading, emptyText = "交通耗时待查询", className }: TransitLineProps) {
  const segments = transitSegments(leg)
  const hasCoords = from.longitude && from.latitude && to.longitude && to.latitude
  if (!segments.length) {
    return (
      <div className={cn("text-portal-warmgray flex items-center gap-1.5 px-1 py-1.5 text-sm", className)}>
        <span className="border-portal-line border-l border-dashed pl-2">{loading ? "交通耗时查询中…" : emptyText}</span>
      </div>
    )
  }
  const body = (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
      {segments.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1">
          <ModeIcon mode={s.mode} />
          {s.text}
        </span>
      ))}
    </span>
  )
  return (
    <div className={cn("text-muted-foreground px-1 py-1.5 text-sm", className)}>
      {hasCoords ? (
        <a
          href={amapNavigationUrl(from, to, mode)}
          target="_blank"
          rel="noopener noreferrer"
          title="在高德地图中打开这段导航"
          className="border-portal-line hover:text-portal-forest inline-flex flex-wrap items-center gap-1.5 border-l border-dashed pl-2 font-medium hover:underline"
        >
          <Navigation className="size-3.5 shrink-0" />
          {body}
        </a>
      ) : (
        <span className="border-portal-line border-l border-dashed pl-2">{body}</span>
      )}
    </div>
  )
}

function ModeIcon({ mode }: { mode: string }) {
  const label = modeLabel(mode)
  return (
    <span className="bg-portal-forest/8 text-portal-forest rounded px-1 py-px text-[11px] leading-4 font-medium">{label}</span>
  )
}
