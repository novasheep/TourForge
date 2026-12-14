import { useQuery } from "@tanstack/react-query"
import { CircleX, TrendingUp, type LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { api } from "@/lib/api"

interface Kpi {
  key: string
  title: string
  value: number | string
  hint: string
  trend?: { delta: number | null; note: string }
}

async function fetchKpis(): Promise<Kpi[]> {
  const { data } = await api.get("/admin/overview")
  return [
    {
      key: "resources",
      title: "乡村资源数量",
      value: data.resource_count ?? 0,
      hint: `其中已核验 ${data.verified_resource_count ?? 0} 项`,
      trend: { delta: null, note: "受管护约束的资源" },
    },
    {
      key: "merchants",
      title: "入驻经营者",
      value: data.merchant_count ?? 0,
      hint: "已绑定的经营主体",
    },
    {
      key: "inquiries",
      title: "待处理咨询",
      value: data.pending_inquiry_count ?? 0,
      hint: `累计 ${data.inquiry_count ?? 0} 条咨询`,
    },
    {
      key: "itineraries",
      title: "累计旅行行程",
      value: data.itinerary_count ?? 0,
      hint: `覆盖 ${data.chat_session_count ?? 0} 个 AI 会话`,
    },
  ]
}

export function SectionCards() {
  const { data, isLoading, error } = useQuery({ queryKey: ["admin", "overview"], queryFn: fetchKpis })

  if (error) {
    return (
      <div className="text-muted-foreground flex items-center gap-2 px-4 text-sm lg:px-6">
        <CircleX className="size-4" /> 运营数据加载失败，请稍后重试
      </div>
    )
  }

  const kpis = data || []
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 px-4 *:data-[slot=card]:shadow-xs lg:px-6 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="h-32 animate-pulse bg-muted/40" />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 px-4 *:data-[slot=card]:shadow-xs lg:px-6 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
      {kpis.map((kpi) => (
        <Card key={kpi.key} className="@container/card">
          <CardHeader>
            <CardDescription>{kpi.title}</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              {typeof kpi.value === "number" ? kpi.value.toLocaleString() : kpi.value}
            </CardTitle>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1.5 text-sm">
            <div className="line-clamp-1 flex items-center gap-2 font-medium">
              {kpi.trend?.delta != null ? (
                <Badge variant="outline" className="gap-1">
                  <TrendingUp className="size-3" />
                  {kpi.trend.delta > 0 ? "+" : ""}
                  {kpi.trend.delta}%
                </Badge>
              ) : null}
              {kpi.hint}
            </div>
          </CardFooter>
        </Card>
      ))}
    </div>
  )
}
