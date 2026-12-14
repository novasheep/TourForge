import { useMemo, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Download, FileText, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { SiteHeader } from "@/components/admin/site-header"
import { EChart, metricBarOption, metricRadarOption } from "@/components/admin/echart"
import { MarkdownMessage } from "@/components/user/markdown"
import { api } from "@/lib/api"
import { useSiteConfig } from "@/lib/site-config"
import { cn } from "@/lib/utils"

interface RunItem {
  resource_id: number
  day: number
  order_no: number
  place_name: string
  duration_minutes: number
  estimated_cost: number
  score: number
  reason: string
}
interface Run {
  id: number
  algorithm_key: string
  algorithm_name: string
  status: string
  runtime_ms: number
  metrics_json: Record<string, any>
  route_summary_json: Record<string, any>
  items: RunItem[]
}
interface Experiment {
  id: number
  name: string
  scenario_key: string
  dataset_version: string
  random_seed: number
  status: string
  created_at: string
  config_json: Record<string, any>
  runs: Run[]
}

const routeStatusLabels: Record<string, string> = {
  ok: "路线已加载", partial_failed: "部分路段失败", failed: "路线失败",
  not_requested: "未启用路线规划", not_required: "无需路线（点位不足）", unavailable: "高德不可用",
}
const runStatusLabels: Record<string, string> = { completed: "已完成", failed: "失败", pending: "待运行", running: "运行中" }
const scheduleLabels: Record<string, string> = { true: "可行", false: "不可行", not_checked: "未校验" }

function n(v: unknown, digits = 2) {
  const x = Number(v)
  return Number.isFinite(x) ? x.toFixed(digits) : "-"
}
function pct(v: unknown) {
  const x = Number(v)
  return Number.isFinite(x) ? `${Math.round(x * 100)}%` : "-"
}
function scheduleText(v: unknown) {
  return scheduleLabels[String(v)] ?? "-"
}

export default function AdminAlgorithmLabDetail() {
  const { id } = useParams()
  const experimentId = Number(id)
  const qc = useQueryClient()
  const site = useSiteConfig()
  const [conclusion, setConclusion] = useState("")

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "algorithm-lab", "experiment", experimentId],
    queryFn: async () => (await api.get<Experiment>(`/admin/algorithm-lab/experiments/${experimentId}`)).data,
    enabled: !!experimentId,
  })

  const runs = data?.runs || []
  const names = runs.map((r) => r.algorithm_name)

  const chartData = useMemo(
    () => runs.map((r) => ({
      culture: Number(r.metrics_json.culture_score_avg) || 0,
      interest: Number(r.metrics_json.interest_match_avg) || 0,
      local: Number(r.metrics_json.local_benefit_avg) || 0,
      longTail: Number(r.metrics_json.long_tail_ratio) || 0,
      budget: Number(r.metrics_json.budget_used_ratio) || 0,
      hard: r.metrics_json.hard_constraint_satisfied ? 1 : 0,
    })),
    [runs],
  )

  const barOption = useMemo(
    () => metricBarOption(names, [
      { name: "文化价值均分", data: chartData.map((c) => c.culture) },
      { name: "偏好匹配度", data: chartData.map((c) => c.interest) },
      { name: "本地带动均分", data: chartData.map((c) => c.local) },
      { name: "长尾资源占比", data: chartData.map((c) => c.longTail) },
    ], "分值（0-1）"),
    [names, chartData],
  )
  const radarOption = useMemo(
    () => metricRadarOption(
      [
        { name: "文化价值", max: 1 },
        { name: "本地带动", max: 1 },
        { name: "偏好匹配", max: 1 },
        { name: "长尾覆盖", max: 1 },
        { name: "硬约束", max: 1 },
      ],
      runs.map((r) => ({
        name: r.algorithm_name,
        values: [
          Number(r.metrics_json.culture_score_avg) || 0,
          Number(r.metrics_json.local_benefit_avg) || 0,
          Number(r.metrics_json.interest_match_avg) || 0,
          Number(r.metrics_json.long_tail_ratio) || 0,
          r.metrics_json.hard_constraint_satisfied ? 1 : 0,
        ],
      })),
    ),
    [runs],
  )

  const savedConclusion = String((data?.config_json || {}).conclusion || "")
  const shownConclusion = conclusion || savedConclusion

  const gen = useMutation({
    mutationFn: async () => (await api.post<{ conclusion: string }>(`/admin/algorithm-lab/experiments/${experimentId}/conclusion`, {}, { timeout: 120000 })).data,
    onSuccess: (res) => {
      setConclusion(res.conclusion)
      toast.success("已生成实验结论解读")
      qc.invalidateQueries({ queryKey: ["admin", "algorithm-lab", "experiment", experimentId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "结论生成失败"),
  })

  async function exportFile(kind: "json" | "csv") {
    const path = kind === "json" ? `/admin/algorithm-lab/experiments/${experimentId}/export` : `/admin/algorithm-lab/experiments/${experimentId}/export.csv`
    const { data: blob } = await api.get(path, kind === "csv" ? { responseType: "blob" } : {})
    const content = kind === "csv" ? (blob as Blob) : new Blob([JSON.stringify(blob, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(content)
    const a = document.createElement("a")
    a.href = url
    a.download = `algorithm-experiment-${experimentId}.${kind}`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (isLoading) {
    return (
      <>
        <SiteHeader title="实验详情" />
        <div className="text-muted-foreground p-10 text-center text-sm">加载中…</div>
      </>
    )
  }
  if (!data) {
    return (
      <>
        <SiteHeader title="实验详情" />
        <div className="text-muted-foreground p-10 text-center text-sm">未找到该实验。</div>
      </>
    )
  }

  return (
    <>
      <SiteHeader title={`实验 #${data.id}`} />
      <div className="flex flex-1 flex-col gap-5 p-4 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin/algorithm-lab"><ArrowLeft className="size-4" /> 返回实验台</Link>
            </Button>
            <div>
              <h2 className="text-lg font-semibold">{data.name}</h2>
              <p className="text-muted-foreground text-xs">
                {data.scenario_key} · 数据来源 {data.dataset_version} · 随机种子 {data.random_seed} · {runs.length} 个算法
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => exportFile("json")}><Download className="size-4" /> JSON</Button>
            <Button variant="outline" size="sm" onClick={() => exportFile("csv")}><Download className="size-4" /> CSV</Button>
          </div>
        </div>

        {/* 指标对比图表 */}
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">多维指标对比</CardTitle>
              <CardDescription>文化价值、偏好匹配、本地带动与长尾覆盖的分组对比。</CardDescription>
            </CardHeader>
            <CardContent><EChart option={barOption} height={320} /></CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">算法综合能力雷达</CardTitle>
              <CardDescription>同一候选集合下，各算法在五项指标上的综合表现。</CardDescription>
            </CardHeader>
            <CardContent><EChart option={radarOption} height={320} /></CardContent>
          </Card>
        </div>

        {/* 指标汇总表 */}
        <Card>
          <CardHeader><CardTitle className="text-base">指标汇总</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground border-b text-left">
                <tr>
                  <th className="py-2 pr-4 font-medium">算法</th>
                  <th className="py-2 pr-4 font-medium">硬约束</th>
                  <th className="py-2 pr-4 font-medium">文化均分</th>
                  <th className="py-2 pr-4 font-medium">本地带动</th>
                  <th className="py-2 pr-4 font-medium">偏好匹配</th>
                  <th className="py-2 pr-4 font-medium">长尾占比</th>
                  <th className="py-2 pr-4 font-medium">预算占用</th>
                  <th className="py-2 pr-4 font-medium">排程</th>
                  <th className="py-2 pr-4 font-medium">路线状态</th>
                  <th className="py-2 pr-4 font-medium">运行耗时</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b last:border-b-0">
                    <td className="py-2 pr-4 font-medium">{r.algorithm_name}</td>
                    <td className="py-2 pr-4">
                      <Badge variant={r.metrics_json.hard_constraint_satisfied ? "success" : "destructive"}>
                        {r.metrics_json.hard_constraint_satisfied ? "满足" : "未满足"}
                      </Badge>
                    </td>
                    <td className="py-2 pr-4 tabular-nums">{n(r.metrics_json.culture_score_avg, 3)}</td>
                    <td className="py-2 pr-4 tabular-nums">{n(r.metrics_json.local_benefit_avg, 3)}</td>
                    <td className="py-2 pr-4 tabular-nums">{n(r.metrics_json.interest_match_avg, 3)}</td>
                    <td className="py-2 pr-4 tabular-nums">{pct(r.metrics_json.long_tail_ratio)}</td>
                    <td className="py-2 pr-4 tabular-nums">{pct(r.metrics_json.budget_used_ratio)}</td>
                    <td className="py-2 pr-4">{scheduleText(r.metrics_json.schedule_feasible)}</td>
                    <td className="py-2 pr-4">{routeStatusLabels[String(r.metrics_json.route_status)] || r.metrics_json.route_status || "未启用"}</td>
                    <td className="py-2 pr-4 tabular-nums">{r.runtime_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* 各算法入选点位 */}
        {runs.map((r) => (
          <Card key={r.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {r.algorithm_name}
                <Badge variant={r.status === "completed" ? "success" : "destructive"}>{runStatusLabels[r.status] || r.status}</Badge>
              </CardTitle>
              <CardDescription>入选 {r.items.length} 个点位 · 运行耗时 {r.runtime_ms}ms</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {r.items.length === 0 ? (
                <p className="text-muted-foreground text-sm">该算法未产出点位。</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-muted-foreground border-b text-left">
                    <tr>
                      <th className="py-2 pr-4 font-medium">顺序</th>
                      <th className="py-2 pr-4 font-medium">点位</th>
                      <th className="py-2 pr-4 font-medium">时长</th>
                      <th className="py-2 pr-4 font-medium">费用</th>
                      <th className="py-2 pr-4 font-medium">算法评分</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.items.map((it) => (
                      <tr key={it.resource_id} className="border-b last:border-b-0">
                        <td className="py-2 pr-4 tabular-nums">{it.order_no}</td>
                        <td className="py-2 pr-4">{it.place_name}</td>
                        <td className="py-2 pr-4 tabular-nums">{it.duration_minutes} 分钟</td>
                        <td className="py-2 pr-4 tabular-nums">¥{it.estimated_cost}</td>
                        <td className="py-2 pr-4 tabular-nums">{n(it.score, 3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        ))}

        {/* 实验结论解读：置于最后 */}
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle className="flex items-center gap-2 text-base"><FileText className="size-4" /> 实验结论解读</CardTitle>
            {site.ai_experiment_conclusion_button !== false && (
              <Button size="sm" className="space-btn shrink-0" disabled={gen.isPending} onClick={() => gen.mutate()}>
                <Sparkles className={cn("size-4", gen.isPending && "animate-spin")} />
                {gen.isPending ? "生成中…" : shownConclusion ? "重新生成" : "生成解读"}
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {shownConclusion ? (
              <MarkdownMessage content={shownConclusion} />
            ) : (
              <p className="text-muted-foreground text-sm">尚无结论解读，可点击右上角「生成解读」由大模型根据本次实验指标撰写。</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
