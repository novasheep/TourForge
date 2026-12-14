import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import * as echarts from "echarts"
import { ChevronDown } from "lucide-react"
import { SiteHeader } from "@/components/admin/site-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"

let chinaMapLoading: Promise<void> | null = null
/** 懒加载并注册中国地图（省级边界，来自公开边界数据，随前端静态资源分发）。 */
function ensureChinaMap(): Promise<void> {
  if (echarts.getMap("china")) return Promise.resolve()
  if (!chinaMapLoading) {
    chinaMapLoading = fetch("/map/china.json").then((r) => r.json()).then((geo) => {
      echarts.registerMap("china", geo)
    })
  }
  return chinaMapLoading
}

const FONT = { fontSize: 11 }
/** 多样化配色（不使用单一绿色）。 */
const PALETTE = ["#2f6b4f", "#3d7a8f", "#b07d3a", "#7a5c9e", "#c2603d", "#4f8f7b", "#9a6b8a", "#5c7aa8"]
/** 地图分档：浅黄 → 绿 */
const MAP_RANGE = ["#e8f0df", "#b7d4a8", "#7db499", "#4a8f6e", "#245c44"]

/** 通用 ECharts 容器：暴露实例给父组件（用于缩放等命令）。 */
function EChart({ option, height, onReady, className }: { option: any; height: number; onReady?: (chart: echarts.ECharts | null) => void; className?: string }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!el) return
    const chart = echarts.init(el)
    onReady?.(chart)
    const onResize = () => chart.resize()
    window.addEventListener("resize", onResize)
    return () => { window.removeEventListener("resize", onResize); onReady?.(null); chart.dispose() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el])
  useEffect(() => {
    if (el) echarts.getInstanceByDom(el)?.setOption(option, true)
  }, [el, option])
  return <div ref={setEl} className={className} style={{ height }} />
}

/** 省份分布中国地图：默认适配窗口，支持 +/- 缩放与重置，按数量分档着色。 */
function ChinaMap({ data, height, zoom }: { data: { name: string; value: number }[]; height: number; zoom: number }) {
  const [ready, setReady] = useState(false)
  useEffect(() => { ensureChinaMap().then(() => setReady(true)).catch(() => {}) }, [])
  const option = useMemo(() => {
    if (!ready) return {}
    const max = Math.max(1, ...data.map((d) => d.value))
    return {
      tooltip: {
        trigger: "item",
        formatter: (p: any) => `${p.name}<br/>已收录村落：<b>${Number.isFinite(p.value) ? p.value : 0}</b> 个`,
      },
      visualMap: {
        min: 0, max, left: 12, bottom: 12, text: ["多", "少"], calculable: true,
        inRange: { color: MAP_RANGE },
        outOfRange: { color: "#f4f6f2" },
        textStyle: { ...FONT }, itemWidth: 12, itemHeight: 90,
      },
      series: [{
        // 默认放大显示：layoutSize 让地图撑满容器，zoom 在此基础上再缩放
        type: "map", map: "china", roam: true, zoom, center: [104, 37],
        layoutCenter: ["50%", "50%"], layoutSize: "118%",
        label: {
          show: true, fontSize: 10, color: "#374151",
          formatter: (p: any) => (p.value > 0 ? `${p.name.replace(/(省|市|自治区|壮族|回族|维吾尔)/g, "")}\n${p.value}` : ""),
        },
        itemStyle: { borderColor: "#ffffff", borderWidth: 0.8 },
        emphasis: { label: { show: true, fontSize: 12 }, itemStyle: { areaColor: "#245c44" } },
        select: { disabled: true },
        data,
      }],
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, zoom])
  return (
    <div>
      {ready ? (
        <EChart option={option} height={height} />
      ) : (
        <div className="text-muted-foreground grid place-items-center text-sm" style={{ height }}>地图加载中…</div>
      )}
    </div>
  )
}

export default function AdminAnalytics() {
  const { data } = useQuery({
    queryKey: ["admin", "stats-dashboard"],
    queryFn: async () => (await api.get("/admin/stats/dashboard")).data,
  })
  // 指标卡折叠状态（保存在本地，便于截图时收起数字）
  const [metricsOpen, setMetricsOpen] = useState(() => localStorage.getItem("xj_analytics_metrics_open") !== "0")
  const [mapZoom, setMapZoom] = useState(1.1)
  const [trendRange, setTrendRange] = useState<7 | 30 | 90>(30)
  function toggleMetrics() {
    setMetricsOpen((v) => {
      localStorage.setItem("xj_analytics_metrics_open", v ? "0" : "1")
      return !v
    })
  }

  const metrics = [
    { label: "村落数", value: data?.village_count ?? 0 },
    { label: "资源数", value: data?.resource_count ?? 0 },
    { label: "已核验资源", value: data?.verified_resource_count ?? 0 },
    { label: "待核验资源", value: data?.pending_resource_count ?? 0 },
    { label: "经营主体", value: data?.merchant_count ?? 0 },
    { label: "平台用户", value: data?.user_count ?? 0 },
    { label: "累计行程", value: data?.itinerary_count ?? 0 },
    { label: "地图生成成功率", value: `${Math.round((data?.map_success_rate ?? 1) * 100)}%` },
  ]

  const provinceData = Object.entries(data?.province_distribution || {}).map(([name, value]) => ({ name, value: Number(value) }))
  const tripSeries = data?.trip_series || []

  const resourceTypes = Object.entries(data?.resource_type_distribution || {}).map(([name, value]) => ({ name: RESOURCE_LABEL[name] || name, value: Number(value) }))
  const verifyDist = Object.entries(data?.verify_distribution || {}).map(([name, value]) => ({ name: VERIFY_LABEL[name] || name, value: Number(value) }))
  const roleDist = Object.entries(data?.role_distribution || {}).map(([name, value]) => ({ name: ROLE_LABEL[name] || name, value: Number(value) }))
  const dayDist = data?.day_distribution || []
  const hotVillages = useMemo(
    () => [...(data?.hot_villages || [])].sort((a: any, b: any) => Number(b.value) - Number(a.value)),
    [JSON.stringify(data?.hot_villages)],
  )
  const hotKey = JSON.stringify(hotVillages)

  const tripKey = JSON.stringify(tripSeries)
  // 趋势：按所选区间截取近 N 天
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const trendSeries = useMemo(() => tripSeries.slice(-trendRange), [tripKey, trendRange])
  const trendTotal = trendSeries.reduce((s: number, p: any) => s + (p.count || 0), 0)
  const trendHas = trendSeries.some((p: any) => p.count > 0)
  const optionTrips = useMemo(() => ({
    tooltip: { trigger: "axis", axisPointer: { type: "line", lineStyle: { color: "#c2603d", width: 1 } } },
    grid: { left: 48, right: 20, top: 20, bottom: 36 },
    xAxis: {
      type: "category", data: trendSeries.map((p: any) => p.date.slice(5)),
      boundaryGap: false, axisLine: { lineStyle: { color: "#d6d3cd" } }, axisTick: { show: false },
      axisLabel: { ...FONT, color: "#8a8a85" }, axisPointer: { label: { show: false } },
    },
    yAxis: {
      type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { ...FONT, color: "#8a8a85" }, splitLine: { lineStyle: { color: "#ecebe7" } },
    },
    series: [{
      type: "line", smooth: true, showSymbol: false, data: trendSeries.map((p: any) => p.count),
      lineStyle: { width: 2.5, color: "#c2603d" },
      itemStyle: { color: "#c2603d" },
      emphasis: { itemStyle: { color: "#c2603d", borderColor: "#fff", borderWidth: 2 } },
      areaStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: "rgba(194,96,61,0.35)" },
          { offset: 0.7, color: "rgba(194,96,61,0.06)" },
          { offset: 1, color: "rgba(194,96,61,0)" },
        ]),
      },
    }],
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [JSON.stringify(trendSeries)])

  const optionDonut = (list: { name: string; value: number }[], unit: string) => ({
    tooltip: { trigger: "item", formatter: `{b}<br/>{c} ${unit} ({d}%)` },
    legend: { bottom: 0, textStyle: { ...FONT }, itemWidth: 10, itemHeight: 10 },
    color: PALETTE,
    series: [{
      type: "pie", radius: ["42%", "68%"], center: ["50%", "44%"], avoidLabelOverlap: true,
      itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 4 },
      label: { show: false }, labelLine: { show: false },
      data: list,
    }],
  })

  const optionBar = useMemo(() => ({
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    grid: { left: 84, right: 32, top: 16, bottom: 30 },
    xAxis: { type: "value", minInterval: 1, axisLine: { lineStyle: { color: "#d6d3cd" } }, axisTick: { show: false }, axisLabel: { fontSize: 12, color: "#8a8a85" }, splitLine: { lineStyle: { color: "#ecebe7" } } },
    yAxis: { type: "category", inverse: true, data: hotVillages.map((h: any) => h.name), axisLine: { lineStyle: { color: "#d6d3cd" } }, axisTick: { show: false }, axisLabel: { fontSize: 12, color: "#4b4b47" } },
    series: [{
      type: "bar", data: hotVillages.map((h: any) => h.value), barWidth: 16, itemStyle: { borderRadius: [0, 8, 8, 0], color: "#b07d3a" },
      label: { show: true, position: "right", fontSize: 12, color: "#4b4b47" },
    }],
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [hotKey])

  return (
    <>
      <SiteHeader title="数据分析" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        {/* 指标卡（可折叠） */}
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground text-sm">核心指标</p>
          <Button variant="ghost" size="sm" className="text-muted-foreground gap-1" onClick={toggleMetrics} aria-expanded={metricsOpen}>
            {metricsOpen ? "收起指标" : "展开指标"}
            <ChevronDown className={`size-4 transition-transform ${metricsOpen ? "rotate-180" : ""}`} />
          </Button>
        </div>
        {metricsOpen && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {metrics.map((m) => (
              <Card key={m.label}>
                <CardHeader className="pb-1.5">
                  <CardDescription>{m.label}</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">{typeof m.value === "number" ? m.value.toLocaleString() : m.value}</CardTitle>
                </CardHeader>
              </Card>
            ))}
          </div>
        )}

        {/* 中国地图 + 热门目的地 */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>省份分布（中国地图）</CardTitle>
                <CardDescription>已收录村落按省份数量分档着色，颜色越深收录越多</CardDescription>
              </div>
              {/* 缩放控制：与标题同一行，横排 */}
              <div className="bg-card flex shrink-0 overflow-hidden rounded-lg border shadow-sm">
                <button type="button" aria-label="放大地图" title="放大" onClick={() => setMapZoom((z) => Math.min(6, +(z + 0.25).toFixed(2)))} className="hover:bg-muted grid size-8 place-items-center text-lg leading-none">+</button>
                <button type="button" aria-label="缩小地图" title="缩小" onClick={() => setMapZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)))} className="hover:bg-muted grid size-8 place-items-center border-l text-lg leading-none">−</button>
                <button type="button" aria-label="重置地图" title="适配窗口" onClick={() => setMapZoom(1.6)} className="hover:bg-muted text-muted-foreground grid place-items-center border-l px-2.5 text-xs">重置</button>
              </div>
            </CardHeader>
            <CardContent>
              {provinceData.length === 0 ? (
                <div className="text-muted-foreground flex h-[560px] items-center justify-center text-sm">暂无村落数据</div>
              ) : (
                <ChinaMap data={provinceData} height={560} zoom={mapZoom} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>热门目的地</CardTitle>
              <CardDescription>按收藏数排序的村落 Top {hotVillages.length || 0}</CardDescription>
            </CardHeader>
            <CardContent>
              {hotVillages.length === 0 ? (
                <div className="text-muted-foreground grid h-[560px] place-items-center text-sm">暂无收藏数据</div>
              ) : (
                <EChart option={optionBar} height={560} />
              )}
            </CardContent>
          </Card>
        </div>

        {/* 行程趋势 */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>行程生成趋势</CardTitle>
              <CardDescription>按日期统计的 AI 行程生成数量 · 近 {trendRange} 天共 {trendTotal} 条</CardDescription>
            </div>
            <div className="bg-muted flex shrink-0 rounded-lg p-0.5">
              {([7, 30, 90] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setTrendRange(r)}
                  className={`rounded-md px-3 py-1 text-sm transition-colors ${trendRange === r ? "bg-foreground text-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                  近 {r} 天
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {!trendHas ? (
              <div className="text-muted-foreground flex h-[280px] items-center justify-center text-sm">暂无行程数据</div>
            ) : (
              <EChart option={optionTrips} height={280} />
            )}
          </CardContent>
        </Card>

        {/* 三个环形图 */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader><CardTitle className="text-base">资源类型分布</CardTitle><CardDescription>按资源种类统计</CardDescription></CardHeader>
            <CardContent>{resourceTypes.length ? <EChart option={optionDonut(resourceTypes, "个")} height={260} /> : <Empty height={260} />}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">核验状态分布</CardTitle><CardDescription>资源核验进度</CardDescription></CardHeader>
            <CardContent>{verifyDist.length ? <EChart option={optionDonut(verifyDist, "个")} height={260} /> : <Empty height={260} />}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">用户角色分布</CardTitle><CardDescription>平台账号构成</CardDescription></CardHeader>
            <CardContent>{roleDist.length ? <EChart option={optionDonut(roleDist, "人")} height={260} /> : <Empty height={260} />}</CardContent>
          </Card>
        </div>

        {/* 行程天数 + 社区概况 */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="md:col-span-2">
            <CardHeader><CardTitle className="text-base">行程天数分布</CardTitle><CardDescription>按行程天数统计（7 天及以上合并为 7+）</CardDescription></CardHeader>
            <CardContent>
              {dayDist.length ? (
                <EChart
                  option={{
                    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
                    grid: { left: 44, right: 20, top: 20, bottom: 30 },
                    xAxis: { type: "category", data: dayDist.map((d: any) => d.name), axisLine: { lineStyle: { color: "#d6d3cd" } }, axisTick: { show: false }, axisLabel: { fontSize: 12, color: "#4b4b47" } },
                    yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { fontSize: 12, color: "#8a8a85" }, splitLine: { lineStyle: { color: "#ecebe7" } } },
                    series: [{ type: "bar", data: dayDist.map((d: any) => d.value), barWidth: 28, itemStyle: { borderRadius: [6, 6, 0, 0], color: "#7a5c9e" }, label: { show: true, position: "top", fontSize: 12, color: "#4b4b47" } }],
                  }}
                  height={240}
                />
              ) : <Empty height={240} />}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">社区内容</CardTitle><CardDescription>已发布攻略与互动</CardDescription></CardHeader>
            <CardContent className="grid gap-3">
              {[
                { label: "已发布攻略", value: data?.community_post_count ?? 0 },
                { label: "累计点赞", value: data?.community_like_count ?? 0 },
                { label: "累计收藏", value: data?.community_collect_count ?? 0 },
                { label: "AI 会话", value: data?.chat_session_count ?? 0 },
                { label: "咨询记录", value: data?.inquiry_count ?? 0 },
              ].map((it) => (
                <div key={it.label} className="flex items-center justify-between rounded-lg border px-3 py-2">
                  <span className="text-muted-foreground text-sm">{it.label}</span>
                  <span className="font-semibold tabular-nums">{it.value.toLocaleString()}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}

function Empty({ height }: { height: number }) {
  return <div className="text-muted-foreground grid place-items-center text-sm" style={{ height }}>暂无数据</div>
}

const RESOURCE_LABEL: Record<string, string> = {
  workshop: "手作体验", culture: "文化讲解", nature: "自然风光", cafe: "乡村消费", homestay: "住宿", food: "乡村美食",
}
const VERIFY_LABEL: Record<string, string> = {
  pending: "待核验", source_confirmed: "来源已确认", verified: "已核验", pending_operation: "经营方待确认",
  source_loc_pending: "来源位置待核实", rejected: "已驳回",
}
const ROLE_LABEL: Record<string, string> = { user: "普通用户", merchant: "经营者", admin: "管理员" }
