import { Link, useParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, ArrowRight, ArrowUpRight, MapPin, Sparkles } from "lucide-react"
import { AmapView, type AmapStop } from "@/components/user/amap-view"
import { AutoCarousel } from "@/components/portal/auto-carousel"
import { FavoriteButton } from "@/components/portal/favorite-button"
import { fetchVillage, fetchVillageResources } from "@/lib/user-api"

const TYPE_LABEL: Record<string, string> = {
  workshop: "手作体验", culture: "文化讲解", nature: "自然风光",
  cafe: "乡村消费", homestay: "住宿", food: "乡村美食",
}

/** 单个景点的详情页：大图 + 介绍 + 定位地图。 */
export default function PortalSpotDetail() {
  const { id, spotId } = useParams()
  const villageId = Number(id)
  const resourceId = Number(spotId)

  const { data: village } = useQuery({ queryKey: ["portal", "village", villageId], queryFn: () => fetchVillage(villageId), enabled: !!villageId })
  const { data: resources = [] } = useQuery({
    queryKey: ["portal", "village-resources", villageId],
    queryFn: () => fetchVillageResources(villageId),
    enabled: !!villageId,
  })

  const resource = resources.find((r) => r.id === resourceId)

  const stops: AmapStop[] =
    resource && Number(resource.longitude) && Number(resource.latitude)
      ? [{ id: resource.id, place_name: resource.name, longitude: Number(resource.longitude), latitude: Number(resource.latitude) }]
      : []

  if (!resource) {
    return (
      <div className="mx-auto flex min-h-[50vh] w-full max-w-3xl flex-col items-center justify-center px-5 text-center">
        <p className="text-portal-warmgray">未找到该景点。</p>
        <Link to={`/destinations/${villageId}`} className="portal-ring mt-4 inline-flex items-center gap-1.5 text-portal-forest">
          <ArrowLeft className="size-4" /> 返回目的地
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 md:px-8 md:py-12">
      <Link to={`/destinations/${villageId}`} className="portal-ring inline-flex items-center gap-1.5 text-sm text-portal-warmgray hover:text-portal-ink">
        <ArrowLeft className="size-4" /> 返回 {village?.name || "目的地"}
      </Link>

      {resource.cover_image_url || (resource.images && resource.images.length > 0) ? (
        <AutoCarousel
          images={resource.images?.length ? resource.images : [resource.cover_image_url || ""].filter(Boolean)}
          alt={resource.name}
          showArrows
          className="mt-5 aspect-[16/9] w-full rounded-2xl"
        />
      ) : (
        <div className="mt-5 flex aspect-[16/9] w-full items-end rounded-2xl bg-gradient-to-br from-[#2f6b4f] to-[#7ba98c] p-6">
          <span className="text-2xl font-semibold text-white/90">{resource.name}</span>
        </div>
      )}

      <p className="text-portal-clay mt-6 text-xs font-medium tracking-wide">{TYPE_LABEL[resource.resource_type] || "在地景点"}</p>
      <h1 className="mt-1.5 text-[30px] leading-tight font-semibold tracking-tight sm:text-[38px]">{resource.name}</h1>
      {resource.address && (
        <p className="text-portal-warmgray mt-3 flex items-center gap-1.5 text-sm">
          <MapPin className="size-4" /> {resource.address}
        </p>
      )}

      {resource.description && (
        <p className="mt-6 text-[16px] leading-8 whitespace-pre-wrap text-portal-ink">{resource.description}</p>
      )}
      {!!resource.merchant_names?.length && <section className="mt-5 rounded-2xl border border-portal-line p-5">
        <h2 className="font-semibold">关联商户</h2>
        <p className="mt-2">{resource.merchant_names.join("、")}</p>
        <p className="mt-2 text-sm text-portal-warmgray">经营关系、价格及实时可订状态需另行确认。</p>
      </section>}
      {resource.open_time && <p className="mt-3 text-sm text-portal-warmgray">公开营业时段：{resource.open_time}（出行前确认）</p>}
      {!stops.length && <p className="mt-4 text-sm text-portal-warmgray">该地点的独立坐标尚未核实，暂不绘制地图标记。</p>}
      {resource.source_url && (
        <a href={resource.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm text-portal-forest underline underline-offset-4">
          查看资料来源
        </a>
      )}

      <div className="mt-7 flex flex-wrap gap-3">
        <Link
          to={`/app/ai?new=1&q=${encodeURIComponent(`帮我规划去${village?.name || ""}${resource.name}的行程`)}`}
          className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#245741]"
        >
          <Sparkles className="size-4" /> 用 AI 规划此地行程 <ArrowRight className="size-4" />
        </Link>
        <Link
          to={`/app/ai`}
          className="portal-ring inline-flex items-center gap-1.5 rounded-full border border-portal-line px-5 py-2.5 text-sm font-medium transition-colors hover:bg-portal-forest/8"
        >
          <ArrowUpRight className="size-4" /> 问 AI 导游
        </Link>
        <FavoriteButton targetType="resource" targetId={resource.id} note={resource.name} withLabel />
      </div>

      {stops.length > 0 && (
        <div className="mt-8 h-[360px] overflow-hidden rounded-2xl border border-portal-line">
          <AmapView stops={stops} showLabels />
        </div>
      )}
    </div>
  )
}
