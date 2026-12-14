import { Link } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ArrowRight, Landmark } from "lucide-react"
import { fetchVillageResources } from "@/lib/user-api"

const TYPE_LABEL: Record<string, string> = {
  workshop: "手作体验", culture: "文化讲解", nature: "自然风光",
  cafe: "乡村消费", homestay: "住宿", food: "乡村美食",
}

/** 公开文化体验页：按审核状态展示可咨询、可预约或待核验的文化与农旅体验。 */
export default function PortalCulture() {
  const { data: all = [], isLoading } = useQuery({ queryKey: ["portal", "culture"], queryFn: () => fetchVillageResources(1) })
  const items = all.filter((r) => ["workshop", "culture", "cafe", "homestay"].includes(r.resource_type))

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 md:px-8 md:py-14">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-2xl">
          <h1 className="text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-[38px]">
            亲手触摸在地的手艺与生活
          </h1>
        </div>
        <Link to="/app/ai" className="portal-ring group inline-flex items-center gap-1.5 text-[15px] text-portal-forest">
          用体验生成行程
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </header>

      {isLoading ? (
        <p className="mt-12 text-sm text-portal-warmgray">正在读取体验资源…</p>
      ) : items.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-portal-line bg-white/60 px-6 py-16 text-center">
          <Landmark className="mx-auto size-6 text-portal-sage" />
          <p className="mt-3 font-medium">暂无体验资源</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-portal-warmgray">资源入库并在后台完成资料审核后，会展示在这里。</p>
        </div>
      ) : (
        <div className="mt-12 grid gap-x-6 gap-y-10 md:grid-cols-3">
          {items.map((r) => (
            <article key={r.id} className="group">
              {r.cover_image_url ? (
                <img src={r.cover_image_url} alt={r.name} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
              ) : (
                <div className="flex aspect-[4/3] w-full items-end rounded-xl bg-gradient-to-br from-[#2f6b4f] to-[#7ba98c] p-4 transition-transform duration-500 group-hover:scale-[1.03]">
                  <span className="font-semibold text-white/90">{r.name}</span>
                </div>
              )}
              <span className="text-portal-clay mt-3 block text-xs font-medium tracking-wide">{TYPE_LABEL[r.resource_type] || "在地体验"}</span>
              <h3 className="mt-1.5 text-lg font-medium leading-snug">{r.name}</h3>
              <p className="mt-2 line-clamp-3 text-sm leading-7 text-portal-warmgray">{r.description}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
