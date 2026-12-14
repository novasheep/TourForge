import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ArrowRight, Check, ChevronRight, Compass, Eye, Flame, Heart, MapPin, PenLine, Search, SlidersHorizontal } from "lucide-react"
import { Reveal } from "@/components/portal/reveal"
import { fetchCommunityPosts, fetchRegionCounts } from "@/lib/community"
import { CHINA_REGIONS } from "@/lib/china-regions"
import { cn } from "@/lib/utils"

const SORTS = [
  { key: "latest", label: "最新发布" },
  { key: "hot", label: "热度最高" },
  { key: "likes", label: "点赞最多" },
  { key: "collects", label: "收藏最多" },
]

const EMPTY_COUNTS = { province: {}, city: {}, district: {} } as Record<string, Record<string, number>>

/** 公开旅行攻略社区：支持全国省/市/县区级联筛选、按热度/日期等排序，筛选面板由 SVG 按钮控制显隐。 */
export default function PortalCommunity() {
  const [keyword, setKeyword] = useState("")
  const [submitted, setSubmitted] = useState("")
  const [province, setProvince] = useState("")
  const [city, setCity] = useState("")
  const [district, setDistrict] = useState("")
  const [sort, setSort] = useState("latest")
  const [filterOpen, setFilterOpen] = useState(false)

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["portal", "community", submitted, district || city || province, sort],
    queryFn: () => fetchCommunityPosts({ keyword: submitted, region: district || city || province, sort }),
  })
  const { data: counts = EMPTY_COUNTS as any } = useQuery({
    queryKey: ["portal", "community-region-counts"],
    queryFn: fetchRegionCounts,
  })

  const activeProvince = useMemo(() => CHINA_REGIONS.find((p) => p.name === province), [province])
  const activeCity = useMemo(() => activeProvince?.cities.find((c) => c.name === city), [activeProvince, city])
  const regionLabel = district || city || province
  const activeCount = (regionLabel ? 1 : 0) + (sort !== "latest" ? 1 : 0)

  // 按含攻略数量排序：有内容的地区排前面，其余保持原顺序
  const provinces = useMemo(() => {
    const list = [...CHINA_REGIONS]
    list.sort((a, b) => (counts.province?.[b.name] || 0) - (counts.province?.[a.name] || 0))
    return list
  }, [counts])

  function pickProvince(name: string) {
    if (province === name) { setProvince(""); setCity(""); setDistrict("") }
    else { setProvince(name); setCity(""); setDistrict("") }
  }
  function pickCity(name: string) {
    if (city === name) { setCity(""); setDistrict("") }
    else { setCity(name); setDistrict("") }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 md:px-8 md:py-14">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-2xl">
          <h1 className="mt-3 text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-[38px]">
            来自路上的真实分享
          </h1>
          <p className="mt-4 text-[16px] leading-8 text-portal-warmgray">
            浏览旅行者公开的图文游记与路线。私人行程默认不公开，发布由你自己决定。
          </p>
        </div>
        <Link to="/app/ai" className="portal-ring group inline-flex items-center gap-1.5 text-[15px] text-portal-forest">
          <PenLine className="size-4" />
          先规划一段行程
        </Link>
      </header>

      {/* 搜索 + 筛选按钮 */}
      <div className="mt-8 flex items-center gap-2">
        <div className="portal-ring flex w-full max-w-md items-center gap-2 rounded-full border border-portal-line bg-white px-4 py-1">
          <Search className="size-4 shrink-0 text-portal-warmgray" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && setSubmitted(keyword)}
            placeholder="搜索攻略、目的地或作者"
            className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none placeholder:text-portal-warmgray/80"
          />
        </div>
        <button
          type="button"
          aria-label="筛选"
          aria-expanded={filterOpen}
          onClick={() => setFilterOpen((v) => !v)}
          className={cn(
            "portal-ring relative grid size-10 shrink-0 place-items-center rounded-full border transition-colors",
            filterOpen || activeCount ? "border-portal-forest bg-portal-forest text-white" : "border-portal-line bg-white text-portal-ink hover:bg-portal-forest/8",
          )}
        >
          <SlidersHorizontal className="size-4" />
          {activeCount > 0 && (
            <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-portal-clay text-[10px] font-bold text-white">{activeCount}</span>
          )}
        </button>
      </div>

      {/* 筛选面板（SVG 按钮控制显隐） */}
      {filterOpen && (
        <div className="portal-ring mt-4 grid gap-4 rounded-2xl border border-portal-line bg-white/70 p-4 sm:p-5">
          <div className="grid gap-2">
            <p className="text-portal-warmgray text-xs font-medium">排序方式</p>
            <div className="flex flex-wrap gap-1.5">
              {SORTS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setSort(s.key)}
                  className={cn(
                    "portal-ring inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm transition-colors",
                    sort === s.key ? "bg-portal-forest text-white" : "bg-portal-forest/8 text-portal-ink/70 hover:bg-portal-forest/14",
                  )}
                >
                  {s.key === "hot" && <Flame className="size-3.5" />}
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2.5">
            <p className="text-portal-warmgray text-xs font-medium">按地区（全国省 / 市 / 县区）</p>
            {/* 面包屑 */}
            <div className="flex flex-wrap items-center gap-1 text-sm">
              <button type="button" onClick={() => { setProvince(""); setCity(""); setDistrict("") }} className={cn("portal-ring rounded-full px-3 py-1", !province ? "bg-portal-forest text-white" : "text-portal-forest hover:underline")}>
                全国
              </button>
              {province && (
                <>
                  <ChevronRight className="text-portal-warmgray size-3.5" />
                  <button type="button" onClick={() => { setCity(""); setDistrict("") }} className={cn("portal-ring rounded-full px-3 py-1", !city ? "bg-portal-forest text-white" : "text-portal-forest hover:underline")}>
                    {province}
                  </button>
                </>
              )}
              {city && (
                <>
                  <ChevronRight className="text-portal-warmgray size-3.5" />
                  <button type="button" onClick={() => setDistrict("")} className={cn("portal-ring rounded-full px-3 py-1", !district ? "bg-portal-forest text-white" : "text-portal-forest hover:underline")}>
                    {city}
                  </button>
                </>
              )}
              {district && (
                <>
                  <ChevronRight className="text-portal-warmgray size-3.5" />
                  <span className="bg-portal-forest rounded-full px-3 py-1 text-white">{district}</span>
                </>
              )}
            </div>

            {/* 当前层级可选列表（全国数据，含攻略数量） */}
            <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto">
              {!province
                ? provinces.map((p) => <RegionChip key={p.name} name={p.name} count={counts.province?.[p.name] || 0} active={false} onClick={() => pickProvince(p.name)} />)
                : activeProvince?.cities.length
                  ? !city
                    ? activeProvince.cities.map((c) => <RegionChip key={c.name} name={c.name} count={counts.city?.[c.name] || 0} active={false} onClick={() => pickCity(c.name)} />)
                    : activeCity?.districts.map((dstr) => (
                        <RegionChip key={dstr} name={dstr} count={counts.district?.[dstr] || 0} active={district === dstr} onClick={() => setDistrict(district === dstr ? "" : dstr)} />
                      ))
                  : /* 直辖市：直接展示区县 */
                    activeProvince?.directDistricts.map((dstr) => (
                      <RegionChip key={dstr} name={dstr} count={counts.district?.[dstr] || 0} active={district === dstr} onClick={() => setDistrict(district === dstr ? "" : dstr)} />
                    ))}
            </div>
          </div>

          {(regionLabel || sort !== "latest" || submitted) && (
            <button
              type="button"
              onClick={() => { setProvince(""); setCity(""); setDistrict(""); setSort("latest"); setSubmitted(""); setKeyword("") }}
              className="text-portal-warmgray hover:text-portal-ink w-fit text-xs underline underline-offset-4"
            >
              清除全部筛选
            </button>
          )}
        </div>
      )}

      {isLoading ? (
        <p className="mt-12 text-sm text-portal-warmgray">正在读取社区内容…</p>
      ) : posts.length === 0 ? (
        <Reveal>
          <div className="mt-12 rounded-2xl border border-dashed border-portal-line bg-white/60 px-6 py-16 text-center">
            <Compass className="mx-auto size-6 text-portal-sage" />
            <p className="mt-3 font-medium">没有找到匹配的攻略</p>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-7 text-portal-warmgray">
              {activeCount || submitted ? "换个筛选条件或关键词试试。" : "社区还在陆续收录内容，先去发现乡野或让 AI 帮你规划一段旅程。"}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to="/discover"
                className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#245741]"
              >
                发现乡野
                <ArrowRight className="size-4" />
              </Link>
              <Link
                to="/app/ai"
                className="portal-ring inline-flex items-center gap-1.5 rounded-full border border-portal-line px-5 py-2.5 text-sm font-medium transition-colors hover:bg-portal-forest/8"
              >
                让 AI 帮我规划
              </Link>
            </div>
          </div>
        </Reveal>
      ) : (
        <div className="mt-12 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p, i) => (
            <Reveal key={p.id} delay={(i % 3) * 60}>
              <Link to={`/community/${p.id}`} className="portal-ring group block">
                {p.cover_image_url ? (
                  <img
                    src={p.cover_image_url}
                    alt={p.title}
                    loading="lazy"
                    className="aspect-[3/2] w-full rounded-xl object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                ) : (
                  <PostCoverFallback seed={p.id} title={p.title} destination={p.destination} />
                )}
                <h3 className="mt-3.5 font-medium leading-snug">{p.title}</h3>
                <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-portal-warmgray">{p.excerpt}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-portal-warmgray/90">
                  <span>{p.author_name} · {p.destination} · {p.days} 天</span>
                  {(p.hot_score ?? 0) > 0 && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full bg-[#f6ede1] px-2 py-0.5 text-[11px] font-medium text-[#a2691f]"
                      title={`热度 ${p.hot_score}（阅读 ${p.view_count ?? 0} · 点赞 ${p.like_count} · 收藏 ${p.collect_count} · 评论 ${p.comment_count}）`}
                    >
                      <Flame className="size-3" /> 热度 {Math.round(p.hot_score ?? 0)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1"><Eye className="size-3" /> {p.view_count ?? 0}</span>
                  <span className="inline-flex items-center gap-1"><Heart className="size-3" /> {p.like_count}</span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  )
}

function RegionChip({ name, count, active, onClick }: { name: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "portal-ring inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm transition-colors",
        active ? "bg-portal-forest text-white" : "bg-portal-forest/8 text-portal-ink/70 hover:bg-portal-forest/14",
      )}
    >
      {active ? <Check className="size-3.5" /> : <MapPin className="size-3.5" />}
      {name}
      {count > 0 && <span className="opacity-60">{count}</span>}
    </button>
  )
}

/** 无配图时的默认封面：按帖子 id 生成柔和渐变 + 大字目的地，避免列表单调。 */
const COVER_GRADIENTS = [
  "from-[#2f6b4f] to-[#7ba98c]",
  "from-[#3d6b7a] to-[#8fb7c2]",
  "from-[#7a5c3d] to-[#c2ac8f]",
  "from-[#5c4a7a] to-[#a89fc2]",
  "from-[#7a3d4a] to-[#c28f9b]",
  "from-[#3d7a6b] to-[#8fc2b7]",
]

function PostCoverFallback({ seed, title, destination }: { seed: number; title: string; destination: string }) {
  const grad = COVER_GRADIENTS[seed % COVER_GRADIENTS.length]
  return (
    <div
      className={`flex aspect-[3/2] w-full flex-col justify-end rounded-xl bg-gradient-to-br ${grad} p-4 transition-transform duration-500 group-hover:scale-[1.04]`}
    >
      <p className="text-xs font-medium text-white/80">{destination || "旅行攻略"}</p>
      <p className="mt-1 line-clamp-2 text-lg leading-snug font-semibold text-white">{title}</p>
    </div>
  )
}
