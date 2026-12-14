import { useEffect, useRef, useState } from "react"
import * as echarts from "echarts"
import { Button } from "@/components/ui/button"
import { CHINA_REGIONS } from "@/lib/china-regions"
import { MapZoomControls } from "@/components/common/map-zoom-controls"

interface VillageRegion { id: number; province: string }

export function ResourceProvinceMap({ villages, province, onSelect }: { villages: VillageRegion[]; province: string; onSelect: (name: string) => void }) {
  const el = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const [error, setError] = useState("")
  useEffect(() => {
    let disposed = false
    let chart: echarts.ECharts | undefined
    let observer: ResizeObserver | undefined
    async function render() {
      try {
        if (!echarts.getMap("resource-china")) {
          const response = await fetch("/map/china.json")
          if (!response.ok) throw new Error("地图加载失败")
          echarts.registerMap("resource-china", await response.json())
        }
        if (disposed || !el.current) return
        let mapName = "resource-china"
        if (province) {
          const full = echarts.getMap("resource-china").geoJSON
          const features = (full as { features: { properties: { name: string } }[] }).features.filter((f) => f.properties.name === province)
          if (features.length) {
            mapName = `resource-province-${province}`
            echarts.registerMap(mapName, { ...full, features } as Parameters<typeof echarts.registerMap>[1])
          }
        }
        chart = echarts.init(el.current, undefined, { renderer: "svg" })
        chartRef.current = chart
        // 宽容器的全国视图放大一级；省份留出边距，窄屏则优先完整展示。
        const layoutSize = () => province ? "88%" : chart!.getWidth() >= chart!.getHeight() * 1.5 ? "137.5%" : "92%"
        const counts = new Map<string, number>()
        villages.forEach((v) => counts.set(v.province, (counts.get(v.province) || 0) + 1))
        chart.setOption({
          animation: false,
          tooltip: { trigger: "item", renderMode: "richText", formatter: (p: unknown) => { const row = p as { name: string }; return `${row.name}\n已收录：${counts.get(row.name) || 0} 个村落 / 景区\n点击筛选` } },
          series: [{ type: "map", map: mapName, roam: false, selectedMode: "single",
            layoutCenter: ["50%", "50%"], layoutSize: layoutSize(), ...(province ? {} : { center: [104, 37] }),
            label: { show: true, fontSize: 10, formatter: (p: { name: string }) => (counts.get(p.name) || 0) > 0 ? `${p.name.replace(/省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区/g, "")}\n${counts.get(p.name)}` : "" },
            itemStyle: { areaColor: "#eeeeee", borderColor: "#fff", borderWidth: 1 },
            emphasis: { label: { show: true }, itemStyle: { areaColor: "#b7d4a8" } },
            select: { itemStyle: { areaColor: "#2f6b4f" }, label: { color: "#fff" } },
            data: CHINA_REGIONS.map((p) => ({ name: p.name, value: counts.get(p.name) || 0, selected: province === p.name, itemStyle: { areaColor: counts.get(p.name) ? "#a8cda0" : "#eeeeee" } })),
          }],
        })
        chart.on("click", (p) => { if (CHINA_REGIONS.some((r) => r.name === p.name)) onSelect(p.name) })
        observer = new ResizeObserver(() => {
          chart?.resize()
          chart?.setOption({ series: [{ layoutSize: layoutSize() }] })
        })
        observer.observe(el.current)
      } catch { if (!disposed) setError("地图加载失败，请使用上方地区筛选，或刷新页面重试。") }
    }
    void render()
    return () => { disposed = true; observer?.disconnect(); chartRef.current = null; chart?.dispose() }
  }, [villages, province, onSelect])
  return <section className="rounded-xl border bg-card p-4" aria-label="全国村落收录地图">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">{province || "全国"}村落与景区</h3><p className="text-muted-foreground mt-1 text-sm">点击省份联动地区筛选及下方列表；数量来自当前收录数据。</p></div>{province && <Button variant="outline" size="sm" onClick={() => onSelect("")}>返回全国地图</Button>}</div>
    {error ? <p role="alert" className="py-10 text-center text-sm">{error}</p> : <div className="relative">
      <div ref={el} className="h-[320px] w-full sm:h-[480px]" />
      <MapZoomControls onZoomIn={() => zoom(1.25)} onZoomOut={() => zoom(0.8)} />
    </div>}
  </section>

  function zoom(factor: number) {
    const chart = chartRef.current
    if (!chart) return
    const series = chart.getOption().series as { zoom?: number }[]
    chart.setOption({ series: [{ zoom: Math.max(0.5, Math.min(5, (series[0]?.zoom || 1) * factor)) }] })
  }
}
