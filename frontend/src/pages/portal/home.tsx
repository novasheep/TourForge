import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, ArrowUpRight, Compass, MapPinned, Sparkles } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { SmartImage } from "@/components/portal/smart-image"
import { AutoCarousel } from "@/components/portal/auto-carousel"
import { Reveal } from "@/components/portal/reveal"
import { searchVillages, fetchVillageResources, type Village } from "@/lib/user-api"
import { fetchCommunityPosts } from "@/lib/community"
import { useSiteConfig } from "@/lib/site-config"

const TYPE_LABEL: Record<string, string> = {
  workshop: "手作体验", culture: "文化讲解", nature: "自然风光",
  cafe: "乡村消费", homestay: "住宿", food: "乡村美食",
}

import { useI18n } from "@/lib/i18n"

export default function PortalHome() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [q, setQ] = useState("")
  const site = useSiteConfig()

  const { data: villages = [] } = useQuery({ queryKey: ["portal", "villages"], queryFn: () => searchVillages() })
  const { data: resources = [] } = useQuery({ queryKey: ["portal", "experiences"], queryFn: () => fetchVillageResources(1) })
  const { data: posts = [] } = useQuery({ queryKey: ["portal", "home-community"], queryFn: () => fetchCommunityPosts() })

  const destinations = villages.slice(0, 5)
  const experiences = resources.filter((r) => ["workshop", "culture", "cafe", "homestay"].includes(r.resource_type)).slice(0, 3)

  // 首页推荐村落：优先用系统设置里指定的村落，否则取第一个
  const featuredId = Number(site.home_featured_village_id || 0)
  const featured = (featuredId && villages.find((v) => v.id === featuredId)) || destinations[0]
  const featuredImages = featured
    ? (featured.images?.length ? featured.images : [featured.cover_image_url].filter(Boolean))
    : []

  function startPlanning() {
    const text = q.trim()
    navigate(text ? `/app/ai?new=1&q=${encodeURIComponent(text)}` : "/app/ai")
  }

  return (
    <div className="bg-portal-bg text-portal-ink">
      {/* Hero：非对称双栏 */}
      <section className="mx-auto flex min-h-svh w-full max-w-6xl items-center px-5 pt-10 pb-16 md:px-8 md:pt-16 md:pb-24">
        <div className="grid w-full items-center gap-10 md:grid-cols-[1.05fr_0.95fr] md:gap-14">
          <div>
            {/*<p className="text-sm font-medium tracking-wide text-portal-forest">{site.site_name} 2.0</p>*/}
            <h1 className="mt-4 text-[40px] leading-[1.08] font-semibold tracking-tight text-balance sm:text-[52px] md:text-[60px]">
              {t("home.hero.line1")}
              <br className="hidden sm:block" />
              {t("home.hero.line2")}
            </h1>
            <p className="mt-6 max-w-md text-[17px] leading-8 text-portal-warmgray">
              {t("home.hero.desc")}
            </p>

            {/* AI 规划输入 */}
            <div className="portal-ring mt-8 flex items-center gap-2 rounded-full border border-portal-line bg-white p-1.5 pl-5 shadow-[0_10px_40px_-20px_rgba(32,53,44,.35)]">
              <Sparkles className="size-4 shrink-0 text-portal-forest" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && startPlanning()}
                placeholder="想去哪里？例如：周末去宏村看徽派建筑"
                className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none placeholder:text-portal-warmgray/80"
                aria-label="描述你的旅行想法"
              />
              <button
                type="button"
                onClick={startPlanning}
                className="portal-ring inline-flex shrink-0 items-center gap-1.5 rounded-full bg-portal-forest px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#245741]"
              >
                开始规划
                <ArrowRight className="size-4" />
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
              <Link to="/discover" className="portal-ring group inline-flex items-center gap-1.5 rounded text-portal-forest">
                探索乡村目的地
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link to="/community" className="portal-ring inline-flex items-center gap-1.5 rounded text-portal-warmgray hover:text-portal-ink">
                浏览旅行攻略
              </Link>
            </div>
          </div>

          {/* 右侧大幅风景：推荐村落图库自动轮播（无圆点/切换图标） */}
          <div className="relative">
            <AutoCarousel
              images={featuredImages}
              alt={featured?.name || "乡村风景"}
              className="aspect-[4/5] w-full rounded-[20px] sm:aspect-[5/4] md:aspect-[4/5]"
            />
            {featured && (
              <Link
                to={`/destinations/${featured.id}`}
                className="portal-ring absolute bottom-4 left-4 right-4 flex items-center justify-between rounded-2xl bg-white/92 px-4 py-3 backdrop-blur-md"
              >
                <div className="min-w-0">
                  <p className="text-xs text-portal-warmgray">本期推荐</p>
                  <p className="truncate font-medium">{featured.name}</p>
                </div>
                <ArrowUpRight className="size-4 shrink-0 text-portal-forest" />
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* 发现值得去的乡村 */}
      <Section
        eyebrow="发现值得去的乡村"
        title="沿着山水，走进真实的村落"
        action={{ to: "/discover", label: "全部目的地" }}
      >
        {destinations.length === 0 ? (
          <EmptyHint text="平台正在陆续收录乡村资料，敬请期待。" />
        ) : (
          <div className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {destinations.map((v, i) => (
              <Reveal key={v.id} delay={i * 60}>
                <DestinationCard village={v} />
              </Reveal>
            ))}
          </div>
        )}
      </Section>

      {/* 文化与非遗体验 */}
      <Section eyebrow="文化与非遗体验" title="亲手触摸在地的手艺与生活" action={{ to: "/culture", label: "更多体验" }}>
        {experiences.length === 0 ? (
          <EmptyHint text="体验资源正在陆续审核入库。" />
        ) : (
          <div className="grid gap-6 md:grid-cols-3">
            {experiences.map((r, i) => (
              <Reveal key={r.id} delay={i * 60}>
                <article className="group">
                  <div className="flex items-baseline justify-between gap-3 border-t border-portal-line pt-4">
                    <span className="text-xs font-medium tracking-wide text-portal-clay">{TYPE_LABEL[r.resource_type] || "在地体验"}</span>
                  </div>
                  <h3 className="mt-3 text-lg font-medium leading-snug">{r.name}</h3>
                  <p className="mt-2 line-clamp-3 text-sm leading-7 text-portal-warmgray">{r.description}</p>
                </article>
              </Reveal>
            ))}
          </div>
        )}
      </Section>

      {/* 旅行攻略社区精选（真实帖子，无数据时为空状态） */}
      <Section eyebrow="旅行攻略社区" title="来自路上的真实分享" action={{ to: "/community", label: "进入社区" }}>
        {posts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-portal-line bg-white/60 px-6 py-14 text-center">
            <Compass className="mx-auto size-6 text-portal-sage" />
            <p className="mt-3 font-medium">社区即将开放</p>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-7 text-portal-warmgray">
              未来你可以发布图文游记、分享旅行路线，并把喜欢的公开路线保存为自己的行程副本。
            </p>
          </div>
        ) : (
          <div className="grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {posts.slice(0, 3).map((p) => (
              <Link key={p.id} to={`/community/${p.id}`} className="portal-ring group block">
                {p.cover_image_url ? (
                  <img src={p.cover_image_url} alt={p.title} loading="lazy" className="aspect-[3/2] w-full rounded-xl object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                ) : (
                  <div className="flex aspect-[3/2] w-full items-end rounded-xl bg-gradient-to-br from-[#2f6b4f] to-[#7ba98c] p-4">
                    <span className="line-clamp-2 text-lg font-semibold text-white">{p.title}</span>
                  </div>
                )}
                <h3 className="mt-3.5 font-medium leading-snug">{p.title}</h3>
                <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-portal-warmgray">{p.excerpt}</p>
                <p className="mt-2 text-xs text-portal-warmgray/90">
                  {p.author_name} · {p.destination} · {p.days} 天
                </p>
              </Link>
            ))}
          </div>
        )}
      </Section>

      {/* AI 旅行规划能力 + 地图展示 */}
      <Section eyebrow="AI 旅行规划" title="一句话，生成可保存的攻略与专属地图">
        <div className="grid gap-6 md:grid-cols-[1.1fr_0.9fr] md:gap-12">
          <div className="grid gap-5">
            <Feature icon={Sparkles} title="会追问、能修改的规划助手" desc="用自然语言说出旅行想法，AI 理解需求、发现真实资源，生成可反复修改的攻略草稿。" />
            <Feature icon={MapPinned} title="确认后生成高德专属地图" desc="行程确认后一键生成专属地图，站内查看或在高德地图中打开继续导航。" />
            <Feature icon={Compass} title="自动整理成结构化行程" desc="攻略落库为按天、按点位的结构化行程，可保存到「我的行程」随时回看。" />
          </div>
          <Link
            to="/app/ai"
            className="portal-ring group flex flex-col justify-between rounded-2xl bg-portal-ink p-7 text-white transition-colors hover:bg-[#1a2c25]"
          >
            <div>
              <p className="text-sm text-white/60">打开 AI 伴旅</p>
              <p className="mt-3 text-xl leading-8 font-medium">说说你的旅行想法，剩下的交给它。</p>
            </div>
            <span className="mt-8 inline-flex items-center gap-1.5 text-sm">
              开始对话
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        </div>
      </Section>

      {/* 品牌故事 / 底部转化 */}
      <section className="mx-auto w-full max-w-6xl px-5 py-16 md:px-8 md:py-24">
        <Reveal>
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-medium tracking-wide text-portal-forest">关于{site.site_name}</p>
            <h2 className="mt-4 text-[28px] leading-snug font-semibold tracking-tight text-balance sm:text-[34px]">
              让每一段乡村旅行，都被认真对待。
            </h2>
            <p className="mt-5 text-[16px] leading-8 text-portal-warmgray">
              我们以 AI 连接真实的乡村资源、文化故事与经营者，帮助旅行者发现问题、规划路线、留下分享；
              也让更多人看见乡村的价值。东勤村只是起点，系统面向全国不同省市与目的地。
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                to="/discover"
                className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#245741]"
              >
                开始探索
                <ArrowRight className="size-4" />
              </Link>
              <Link
                to="/app/ai"
                className="portal-ring inline-flex items-center gap-1.5 rounded-full border border-portal-line px-6 py-3 text-sm font-medium transition-colors hover:bg-portal-forest/8"
              >
                <Sparkles className="size-4 text-portal-forest" />
                让 AI 帮我规划
              </Link>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  )
}

function Section({
  eyebrow,
  title,
  action,
  children,
}: {
  eyebrow: string
  title: string
  action?: { to: string; label: string }
  children: React.ReactNode
}) {
  return (
    <section className="mx-auto w-full max-w-6xl px-5 py-10 md:px-8 md:py-14">
      <Reveal>
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium tracking-wide text-portal-forest">{eyebrow}</p>
            <h2 className="mt-2 text-[24px] leading-tight font-semibold tracking-tight sm:text-[30px]">{title}</h2>
          </div>
          {action && (
            <Link to={action.to} className="portal-ring group hidden shrink-0 items-center gap-1 text-sm text-portal-warmgray hover:text-portal-ink sm:inline-flex">
              {action.label}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>
      </Reveal>
      {children}
    </section>
  )
}

function DestinationCard({ village }: { village: Village }) {
  const region = village.region_display || [village.province, village.city, village.district].filter(Boolean).join(" ")
  return (
    <Link to={`/destinations/${village.id}`} className="portal-ring group block">
      <SmartImage
        src={village.cover_image_url}
        alt={village.name}
        className="aspect-[4/3] w-full rounded-xl"
        imgClassName="transition-transform duration-500 group-hover:scale-[1.04]"
      />
      <div className="mt-3.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-medium">{village.name}</h3>
          <p className="mt-1 truncate text-sm text-portal-warmgray">{region || "乡村目的地"}</p>
        </div>
        <ArrowUpRight className="mt-1 size-4 shrink-0 text-portal-sage transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-portal-forest" />
      </div>
    </Link>
  )
}

function Feature({ icon: Icon, title, desc }: { icon: any; title: string; desc: string }) {
  return (
    <div className="flex gap-4">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-portal-forest/10 text-portal-forest">
        <Icon className="size-5" />
      </div>
      <div>
        <h3 className="font-medium">{title}</h3>
        <p className="mt-1.5 text-sm leading-7 text-portal-warmgray">{desc}</p>
      </div>
    </div>
  )
}

function EmptyHint({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-portal-line bg-white/60 px-5 py-8 text-center text-sm text-portal-warmgray">{text}</p>
}
