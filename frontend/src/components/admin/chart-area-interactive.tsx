import { useState } from "react"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis } from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

interface Point {
  date: string
  count: number
}

// 真实时间序列优先；无数据时不伪造曲线
export function ChartAreaInteractive({ series }: { series: Point[] }) {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("90d")
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90
  const data = series.slice(-days)

  const ranges: { key: typeof range; label: string }[] = [
    { key: "7d", label: "近 7 天" },
    { key: "30d", label: "近 30 天" },
    { key: "90d", label: "近 90 天" },
  ]

  return (
    <Card className="pt-0">
      <CardHeader className="flex flex-col items-stretch space-y-0 border-b p-0 sm:flex-row">
        <div className="flex flex-1 flex-col justify-center gap-1 px-6 py-5 sm:py-6">
          <CardTitle>行程生成趋势</CardTitle>
          <CardDescription>按日期统计的 AI 行程生成数量</CardDescription>
        </div>
        <div className="flex items-center gap-2 px-6 py-4">
          {ranges.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={cn(
                "rounded-md border px-3 py-1 text-xs font-medium transition-colors",
                range === r.key ? "bg-primary text-primary-foreground border-primary" : "hover:bg-accent",
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="px-2 pt-4 sm:px-6 sm:pt-6">
        {data.length === 0 ? (
          <div className="text-muted-foreground flex h-[250px] items-center justify-center text-sm">
            暂无时间序列数据
          </div>
        ) : (
          <div className="aspect-auto h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ left: 12, right: 12 }}>
                <defs>
                  <linearGradient id="fillCount" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-chart-1)" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="var(--color-chart-1)" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
                <Area dataKey="count" type="natural" fill="url(#fillCount)" stroke="var(--color-chart-1)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
