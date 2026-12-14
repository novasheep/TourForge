import { useEffect, useRef } from "react"
import * as echarts from "echarts"

/** 极简 ECharts 封装：给定 option 渲染，自适应容器尺寸变化。 */
export function EChart({ option, height = 320, className }: { option: echarts.EChartsOption; height?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)

  useEffect(() => {
    if (!ref.current) return
    const chart = echarts.init(ref.current)
    chartRef.current = chart
    const onResize = () => chart.resize()
    window.addEventListener("resize", onResize)
    return () => {
      window.removeEventListener("resize", onResize)
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    chartRef.current?.setOption(option, true)
  }, [option])

  return <div ref={ref} className={className} style={{ height }} />
}

/** 学术风格分组指标对比（默认配色克制、含图例与坐标轴说明）。 */
export function metricBarOption(
  algorithms: string[],
  series: { name: string; data: number[] }[],
  yName = "取值",
): echarts.EChartsOption {
  const palette = ["#2f6b4f", "#3d6b7a", "#b45309", "#7a5c3d", "#5c4a7a", "#8f372f"]
  return {
    color: palette,
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    legend: { top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 48, right: 20, bottom: 40, top: 40, containLabel: true },
    xAxis: {
      type: "category",
      data: algorithms,
      axisLabel: { fontSize: 10, interval: 0, width: 90, overflow: "break" },
      axisTick: { alignWithLabel: true },
    },
    yAxis: { type: "value", name: yName, nameTextStyle: { fontSize: 10 }, axisLabel: { fontSize: 10 }, splitLine: { lineStyle: { type: "dashed", color: "#e5e7eb" } } },
    series: series.map((s) => ({
      name: s.name,
      type: "bar",
      data: s.data,
      barMaxWidth: 34,
      label: { show: true, position: "top", fontSize: 10, formatter: (p: any) => (typeof p.value === "number" ? p.value.toFixed(2) : p.value) },
    })),
  }
}

/** 学术风格雷达图：多维指标对比（更适合展示「综合能力」）。 */
export function metricRadarOption(
  indicators: { name: string; max: number }[],
  series: { name: string; values: number[] }[],
): echarts.EChartsOption {
  const palette = ["#2f6b4f", "#3d6b7a", "#b45309", "#7a5c3d", "#5c4a7a"]
  return {
    color: palette,
    tooltip: {},
    legend: { top: 0, textStyle: { fontSize: 11 } },
    radar: {
      indicator: indicators,
      radius: "62%",
      center: ["50%", "56%"],
      axisName: { fontSize: 10, color: "#4b5563" },
      splitLine: { lineStyle: { color: "#e5e7eb" } },
      splitArea: { areaStyle: { color: ["#ffffff", "#f9fafb"] } },
    },
    series: [
      {
        type: "radar",
        data: series.map((s) => ({ name: s.name, value: s.values, areaStyle: { opacity: 0.08 } })),
      },
    ],
  }
}
