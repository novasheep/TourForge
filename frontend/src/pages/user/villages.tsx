import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useSearchParams } from "react-router-dom"
import { Loader2, Map as MapIcon, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fetchRegions, searchVillages, type Village } from "@/lib/user-api"

const STATUS_LABEL: Record<string, string> = {
  seed: "试点收录",
  seed_public: "公开资料",
  verified: "已核验",
  pending: "待核验",
}

export default function VillagesPage() {
  const [params] = useSearchParams()
  const [keyword, setKeyword] = useState(params.get("q") || "")
  const [submitted, setSubmitted] = useState(params.get("q") || "")
  const [view, setView] = useState<"list" | "map">("list")
  const [regions, setRegions] = useState<string[]>([])

  const { data: villages = [], isLoading } = useQuery({
    queryKey: ["user", "villages", submitted],
    queryFn: () => searchVillages(submitted),
  })

  useEffect(() => {
    fetchRegions().then(setRegions).catch(() => setRegions([]))
  }, [])

  return (
    <div className="mx-auto w-full max-w-6xl p-4 md:p-8">
      <div className="mb-6">
        {/*<p className="space-text text-sm font-bold">发现乡野</p>*/}
        <h1 className="mt-1 text-3xl font-semibold">发现值得前往的乡村与文化目的地</h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
          搜索村落、地区、文化标签，或切换地图视图查看已收录的乡村点位。
        </p>
      </div>

      <div className="mb-6 flex max-w-2xl gap-2">
        <Input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && setSubmitted(keyword)}
          placeholder="输入村名、地区或文化标签"
          className="h-12"
        />
        <Button className="space-btn h-12" onClick={() => setSubmitted(keyword)}>
          <Search className="size-4" /> 搜索
        </Button>
        <Button variant="outline" className="h-12" onClick={() => setView(view === "list" ? "map" : "list")}>
          <MapIcon className="size-4" /> {view === "list" ? "地图视图" : "列表视图"}
        </Button>
      </div>

      {view === "map" ? (
        <div className="text-muted-foreground grid min-h-[320px] place-items-center rounded-xl border border-dashed border-[#9bb39f] bg-[#e8efe5] text-sm">
          地图视图正在建设中，敬请期待。
        </div>
      ) : isLoading ? (
        <p className="text-muted-foreground flex items-center gap-2 py-10 text-sm">
          <Loader2 className="size-4 animate-spin" /> 正在加载乡村资源…
        </p>
      ) : !villages.length ? (
        <div className="rounded-xl border bg-card p-6 text-sm">
          <p>没有找到与“{submitted}”匹配的已收录村落。</p>
          {regions.length ? (
            <p className="text-muted-foreground mt-1">
              目前已收录省份：{regions.join("、")}。可以换个关键词，或让 AI 旅伴帮你发现附近的目的地。
            </p>
          ) : (
            <p className="text-muted-foreground mt-1">平台正在陆续收录乡村资料，敬请期待。</p>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {villages.map((village) => (
            <VillageCard key={village.id} village={village} />
          ))}
        </div>
      )}
    </div>
  )
}

function VillageCard({ village }: { village: Village }) {
  const region = village.region_display || [village.province, village.city, village.district].filter(Boolean).join(" ")
  return (
    <Link to={`/app/villages/${village.id}`} className="hover: overflow-hidden rounded-xl border bg-card transition-colors">
      <div className="bg-muted aspect-[16/9] overflow-hidden">
        {village.cover_image_url ? (
          <img src={village.cover_image_url} alt={village.name} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#e8eee6] to-[#dde7dd] text-4xl font-extrabold text-[#2e6b52]/50">
            {village.name.slice(0, 1)}
          </div>
        )}
      </div>
      <div className="p-4">
        <Badge variant="outline" className="space-text border-[#cfe0d4] bg-muted">
          {STATUS_LABEL[village.verification_level || ""] || "试点收录"}
        </Badge>
        <h2 className="mt-2 text-lg font-semibold">{village.name}</h2>
        <p className="text-muted-foreground mt-1 text-sm">{region}</p>
        {village.description && <p className="text-muted-foreground mt-2 line-clamp-2 text-sm">{village.description}</p>}
      </div>
    </Link>
  )
}
