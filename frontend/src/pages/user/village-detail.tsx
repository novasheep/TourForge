import { useParams, Link } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { Compass, Loader2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { fetchVillage, fetchVillageResources, type Resource } from "@/lib/user-api"

const TYPE_LABEL: Record<string, string> = {
  workshop: "手作体验", culture: "文化讲解", nature: "自然风光",
  cafe: "乡村消费", homestay: "住宿", food: "乡村美食",
}
const AVAIL: Record<string, string> = {
  open: "开放", requires_confirmation: "需确认", full: "已满", paused: "暂停", closed: "关闭",
}
const VERIFY: Record<string, string> = {
  pending: "待核验", source_confirmed: "来源已确认", pending_operation: "运营待确认", rejected: "已驳回",
}

export default function VillageDetailPage() {
  const { id } = useParams()
  const villageId = Number(id)
  const { data: village } = useQuery({ queryKey: ["user", "village", villageId], queryFn: () => fetchVillage(villageId), enabled: !!villageId })
  const { data: resources = [], isLoading } = useQuery({
    queryKey: ["user", "village-resources", villageId],
    queryFn: () => fetchVillageResources(villageId),
    enabled: !!villageId,
  })

  const region = village ? [village.province, village.city, village.district].filter(Boolean).join(" ") : ""

  return (
    <div>
      {/* Hero */}
      <div className={`relative ${village?.cover_image_url ? "text-white" : ""}`}>
        {village?.cover_image_url && (
          <>
            <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${village.cover_image_url})` }} />
            <div className="absolute inset-0 bg-gradient-to-b from-[#0d1f18]/15 to-[#0d1f18]/80" />
          </>
        )}
        <div className={`relative ${village?.cover_image_url ? "" : "bg-gradient-to-r from-[#eef4ec] to-[#f6f1e7]"}`}>
          <div className="mx-auto flex min-h-[260px] max-w-6xl flex-col justify-end gap-2 p-6 md:min-h-[320px] md:p-8">
            <p className={`text-sm font-bold ${village?.cover_image_url ? "text-white/80" : "space-text"}`}>目的地详情</p>
            <h1 className="text-3xl font-semibold md:text-4xl">{village?.name || "目的地"}</h1>
            {region && <p className={village?.cover_image_url ? "text-white/80 text-sm" : "text-muted-foreground text-sm"}>{region}</p>}
            <p className={`max-w-2xl text-sm leading-6 ${village?.cover_image_url ? "text-white/90" : "text-muted-foreground"}`}>
              {village?.description || "正在读取该村落的介绍与资源。"}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild className="space-btn">
                <Link to={`/app/ai?villageId=${villageId}`}>规划此地行程</Link>
              </Button>
              {village?.vr_enabled && (
                <Button variant="outline" asChild>
                  <Link to={`/villages/${villageId}/vr?from=${encodeURIComponent(`/app/villages/${villageId}`)}`}>
                    <Compass className="size-4" /> VR 云游
                  </Link>
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link to="/app/ai">问 AI 导游</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 资源 */}
      <div className="mx-auto grid max-w-6xl gap-6 p-6 md:grid-cols-[minmax(0,1fr)_320px] md:p-8">
        <div>
          <p className="space-text text-sm font-bold">资源与体验</p>
          <h2 className="mb-4 text-xl font-semibold">已收录资源</h2>
          {isLoading ? (
            <p className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> 正在加载…</p>
          ) : !resources.length ? (
            <div className="text-muted-foreground rounded-xl border bg-card p-6 text-sm">该村落暂未录入资源，欢迎让 AI 旅伴先行了解。</div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {resources.map((item) => (
                <ResourceCard key={item.id} item={item} />
              ))}
            </div>
          )}
        </div>

        <aside className="rounded-xl border bg-card p-5">
          <h2 className="font-semibold">地图与核验</h2>
          <div className="text-muted-foreground mt-3 grid min-h-[200px] place-items-center rounded-lg border border-dashed border-[#9bb39f] bg-[#e8efe5] text-sm">
            高德地图容器预留
          </div>
          <p className="text-muted-foreground mt-3 text-sm leading-6">
            未核实坐标、开放时间或经营状态的内容不会被承诺为可直接预约。
          </p>
        </aside>
      </div>
    </div>
  )
}

function ResourceCard({ item }: { item: Resource }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <span className="text-[#9a6b3f] text-xs font-bold">
        {TYPE_LABEL[item.resource_type] || "资源"} · {AVAIL[item.availability_status || ""] || item.availability_status || "未知"}
      </span>
      <h3 className="mt-2 font-semibold">{item.name}</h3>
      <p className="text-muted-foreground mt-1 line-clamp-3 text-sm">{item.description}</p>
      <p className="text-muted-foreground mt-2 text-xs">
        核验：{VERIFY[item.verification_status] || "待核验"}；来源状态会影响行程推荐。
      </p>
    </div>
  )
}
