import { useEffect, useMemo, useState } from "react"
import { useParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, ListChecks, MapPinned, MonitorUp, Route, Trophy } from "lucide-react"
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Button } from "@/components/ui/button"
import { AmapView, type AmapStop } from "@/components/user/amap-view"
import { api } from "@/lib/api"

interface Run {
  id: number
  algorithm_key: string
  algorithm_name: string
  status: string
  metrics_json: Record<string, any>
  constraint_report_json: Record<string, any>
  route_summary_json: Record<string, any>
  trace_json: Record<string, any>
  runtime_ms: number
  items: Array<{
    id?: number
    resource_id?: number
    order_no?: number
    place_name: string
    estimated_cost: number
    duration_minutes: number
    score: number
    longitude?: number
    latitude?: number
    meta_json?: Record<string, any>
  }>
}

interface RouteLeg {
  from_name?: string
  to_name?: string
  status?: string
  distance_meters?: number
  duration_seconds?: number
  polyline?: string
  error?: string
}

interface TraceEvent {
  step?: number
  resource_id?: number
  action?: string
  score?: number
  reason?: string
  violations?: string[]
}

interface Experiment {
  id: number
  name: string
  scenario_key?: string
  dataset_version: string
  random_seed: number
  created_at: string
  runs?: Run[]
}

function pct(value: unknown) {
  return Math.round((Number(value) || 0) * 100)
}

function presentationScore(run: Run) {
  const hard = run.metrics_json.hard_constraint_satisfied ? 100 : 0
  const culture = (Number(run.metrics_json.culture_score_avg) || 0) * 100
  const interest = (Number(run.metrics_json.interest_match_avg) || 0) * 100
  const longTail = pct(run.metrics_json.long_tail_ratio)
  const violations = Number(run.metrics_json.schedule_violation_count) || 0
  return Math.round(hard * 0.35 + culture * 0.25 + interest * 0.25 + longTail * 0.15 - violations * 8)
}

function km(value: unknown) {
  const meters = Number(value) || 0
  return meters ? (meters / 1000).toFixed(1) : "0"
}

function minutesFromSeconds(value: unknown) {
  const seconds = Number(value) || 0
  return seconds ? Math.round(seconds / 60) : 0
}

function routeLegs(run?: Run) {
  return ((run?.route_summary_json?.legs || []) as RouteLeg[]).filter(Boolean)
}

const violationLabels: Record<string, string> = {
  resource_rejected: "资源未通过审核",
  availability_closed: "资源已关闭",
  availability_paused: "资源已暂停",
  availability_full: "资源已满",
  capacity_insufficient: "可接待容量不足",
  slot_unavailable: "没有开放场次",
  slot_capacity_insufficient: "场次剩余容量不足",
  slot_time_window_too_short: "场次时间不足",
  time_window_too_short: "开放时间不足",
  single_resource_over_budget: "单项费用超预算",
}

const actionLabels: Record<string, string> = {
  select: "选入行程",
  skip_budget: "预算约束跳过",
  reorder_time_window: "按时间窗调整顺序",
  preserve: "保留原行程资源",
  replace: "加入替代资源",
  drop_blocked: "移除不可用资源",
  drop_infeasible: "移除不满足约束的资源",
}

const scoreComponentLabels: Record<string, string> = {
  interest: "兴趣匹配",
  culture: "文化价值",
  local_benefit: "乡村收益",
  cost_penalty: "成本惩罚",
  time_window_penalty: "时间窗惩罚",
  time_window_bonus: "时间窗加分",
}

const verificationLabels: Record<string, string> = {
  source_confirmed: "来源已确认",
  verified: "已核验",
  pending_operation: "运营待确认",
  pending: "待核验",
  rejected: "未通过审核",
}

const routeStatusLabels: Record<string, string> = {
  ok: "路线已加载",
  partial_failed: "部分路段失败",
  failed: "路线失败",
  not_requested: "未启用路线规划",
  not_required: "无需路线（点位不足）",
  unavailable: "高德不可用",
}

function routeStatusText(status: unknown) {
  return routeStatusLabels[String(status || "not_requested")] || String(status || "未启用路线规划")
}

function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-md border border-cyan-300/20 bg-cyan-300/[0.06] p-4">
      <p className="text-xs tracking-[0.12em] text-cyan-200 uppercase">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums text-white">{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-slate-300">{hint}</p>}
    </div>
  )
}

export default function AdminAlgorithmLabScreen() {
  const { id } = useParams()
  const experimentId = Number(id || 0)
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null)
  const { data: experiment, isLoading } = useQuery({
    queryKey: ["admin", "algorithm-lab", "screen", experimentId],
    enabled: !!experimentId,
    queryFn: async () => (await api.get(`/admin/algorithm-lab/experiments/${experimentId}`)).data as Experiment,
  })

  const runs = experiment?.runs || []
  const sortedRuns = useMemo(() => runs.slice().sort((a, b) => presentationScore(b) - presentationScore(a)), [runs])
  const bestRun = sortedRuns[0]
  const selectedRun = useMemo(() => {
    return runs.find((run) => run.id === selectedRunId) || bestRun
  }, [bestRun, runs, selectedRunId])
  useEffect(() => {
    if (!selectedRunId && bestRun?.id) setSelectedRunId(bestRun.id)
  }, [bestRun?.id, selectedRunId])
  const chartData = useMemo(() => {
    return runs.map((run) => ({
      name: run.algorithm_name.replace(/[（）]/g, "").slice(0, 10),
      score: presentationScore(run),
      culture: Math.round((Number(run.metrics_json.culture_score_avg) || 0) * 100),
      interest: Math.round((Number(run.metrics_json.interest_match_avg) || 0) * 100),
      longTail: pct(run.metrics_json.long_tail_ratio),
      violations: Number(run.metrics_json.schedule_violation_count) || 0,
    }))
  }, [runs])
  const hardPassCount = runs.filter((run) => run.metrics_json.hard_constraint_satisfied).length
  const avgRuntime = runs.length ? Math.round(runs.reduce((sum, run) => sum + (Number(run.runtime_ms) || 0), 0) / runs.length) : 0
  const totalItems = runs.reduce((sum, run) => sum + (run.items?.length || 0), 0)
  const selectedRouteLegs = routeLegs(selectedRun)
  const selectedTrace = selectedRun?.trace_json || {}
  const traceEvents = (selectedTrace.events || []) as TraceEvent[]
  const candidateSummary = selectedTrace.candidate_summary || {}
  const violationCounts = candidateSummary.violation_counts || {}
  const itemNamesById = new Map((selectedRun?.items || []).map((item) => [Number(item.resource_id || item.id || item.order_no), item.place_name]))
  const constraintChecks = selectedRun?.constraint_report_json || {}
  const selectedRoutePolylines = selectedRouteLegs.filter((leg) => leg.status === "ok" && leg.polyline).map((leg) => String(leg.polyline))
  const selectedMapStops: AmapStop[] = useMemo(() => {
    return (selectedRun?.items || [])
      .map((item, index) => ({
        id: Number(item.id || index + 1),
        order_no: item.order_no ?? index + 1,
        place_name: item.place_name,
        longitude: Number(item.longitude || item.meta_json?.longitude || 0),
        latitude: Number(item.latitude || item.meta_json?.latitude || 0),
        meta_json: item.meta_json,
      }))
      .filter((item) => item.longitude && item.latitude)
  }, [selectedRun])
  const routeRows = useMemo(() => {
    return runs.map((run) => {
      const legs = routeLegs(run)
      return {
        id: run.id,
        name: run.algorithm_name,
        status: routeStatusText(run.route_summary_json?.status || run.metrics_json.route_status),
        distanceKm: km(run.route_summary_json?.total_distance_meters),
        durationMin: Number(run.route_summary_json?.total_duration_minutes) || minutesFromSeconds(run.route_summary_json?.total_duration_seconds),
        polylineCount: legs.filter((leg) => leg.status === "ok" && leg.polyline).length,
        legCount: legs.length,
      }
    })
  }, [runs])

  return (
    <main className="min-h-dvh bg-[#061331] text-slate-50">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(34,211,238,0.18),transparent_38%),linear-gradient(135deg,rgba(37,99,235,0.2),transparent_34%)]" />
      <div className="relative flex min-h-dvh flex-col gap-4 p-4">
        <header className="grid grid-cols-[1fr_auto_1fr] items-center border border-cyan-300/20 bg-slate-950/70 px-4 py-3">
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="border-cyan-300/30 bg-white/5 text-cyan-100 hover:bg-cyan-300/10" onClick={() => history.back()}>
              <ArrowLeft className="size-4" /> 返回
            </Button>
          </div>
          <div className="text-center">
            <p className="text-xs tracking-[0.24em] text-cyan-200 uppercase">Xiangjian Symbiosis 2.0</p>
            <h1 className="text-2xl font-semibold tracking-wide">算法研究实验可视化大屏</h1>
          </div>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" className="border-cyan-300/30 bg-white/5 text-cyan-100 hover:bg-cyan-300/10" onClick={() => document.documentElement.requestFullscreen?.()}>
              <MonitorUp className="size-4" /> 浏览器全屏
            </Button>
          </div>
        </header>

        {isLoading || !experiment ? (
          <div className="grid flex-1 place-items-center rounded-md border border-cyan-300/20 bg-slate-950/70 text-cyan-100">正在加载实验数据...</div>
        ) : (
          <div className="grid flex-1 gap-4 xl:grid-cols-[300px_1fr_340px]">
            <section className="grid gap-4">
              <div className="rounded-md border border-cyan-300/20 bg-slate-950/70 p-4">
                <p className="text-xs tracking-[0.16em] text-cyan-200 uppercase">Experiment</p>
                <h2 className="mt-2 text-lg font-semibold">{experiment.name}</h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">实验 #{experiment.id} · {experiment.dataset_version} · seed {experiment.random_seed}</p>
                <p className="mt-2 text-xs text-cyan-100">资源快照：MySQL 业务库 · {experiment.created_at ? new Date(experiment.created_at).toLocaleString("zh-CN") : "时间未记录"}</p>
              </div>
              <Kpi label="推荐算法" value={bestRun?.algorithm_name || "-"} hint="按展示评分排序" />
              <Kpi label="当前查看" value={selectedRun?.algorithm_name || "-"} hint="点击右侧排行切换路线" />
              <Kpi label="展示评分" value={bestRun ? presentationScore(bestRun) : 0} hint="硬约束优先的派生演示指标" />
              <Kpi label="硬约束通过" value={`${hardPassCount}/${runs.length}`} hint="真实后端指标" />
              <Kpi label="平均耗时" value={`${avgRuntime} ms`} hint="算法运行时间" />
            </section>

            <section className="grid gap-4">
              <div className="rounded-md border border-cyan-300/20 bg-slate-950/70 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Trophy className="size-5 text-cyan-200" />
                  <h2 className="text-lg font-semibold">算法综合对比</h2>
                </div>
                <div className="h-[410px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 18, left: -8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#cbd5e1", fontSize: 12 }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fill: "#cbd5e1", fontSize: 12 }} />
                      <Tooltip contentStyle={{ background: "#020617", border: "1px solid rgba(34,211,238,0.35)", color: "#f8fafc" }} />
                      <Legend />
                      <Bar dataKey="score" name="展示评分" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="culture" name="文化x100" fill="#a78bfa" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="interest" name="偏好x100" fill="#34d399" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="longTail" name="长尾%" fill="#facc15" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <Kpi label="结果点位总数" value={totalItems} />
                <Kpi label="路线状态" value={routeStatusText(selectedRun?.metrics_json.route_status)} />
                <Kpi label="排程违规" value={selectedRun?.metrics_json.schedule_violation_count ?? 0} />
              </div>

              <div className="rounded-md border border-cyan-300/20 bg-slate-950/70 p-4">
                <div className="mb-4 flex items-center gap-2">
                  <ListChecks className="size-5 text-cyan-200" />
                  <h2 className="text-lg font-semibold">规划过程与约束解释</h2>
                </div>
                {candidateSummary.total !== undefined ? (
                  <>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Kpi label="候选资源" value={candidateSummary.total} />
                      <Kpi label="满足单点约束" value={candidateSummary.feasible ?? 0} />
                      <Kpi label="未满足单点约束" value={candidateSummary.infeasible ?? 0} />
                    </div>
                    <div className="mt-4">
                      <h3 className="text-sm font-medium text-cyan-100">候选过滤原因命中</h3>
                      {Object.keys(violationCounts).length ? (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                          {Object.entries(violationCounts).map(([reason, count]) => (
                            <div key={reason} className="flex items-center justify-between gap-3 rounded border border-white/10 bg-white/[0.03] px-3 py-2 text-sm">
                              <span>{violationLabels[reason] || reason}</span>
                              <span className="font-semibold tabular-nums text-amber-200">{String(count)} 项</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-slate-300">没有候选因单点约束被过滤。</p>
                      )}
                      <p className="mt-2 text-xs text-slate-400">过滤原因是非互斥统计，同一资源可能命中多个原因。</p>
                    </div>
                    <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_1fr]">
                      <div>
                        <h3 className="text-sm font-medium text-cyan-100">算法决策事件</h3>
                        <div className="mt-2 grid max-h-[260px] gap-2 overflow-auto pr-1">
                          {traceEvents.length ? traceEvents.map((event, index) => {
                            const resourceName = event.resource_id ? itemNamesById.get(Number(event.resource_id)) || `资源 #${event.resource_id}` : "排序调整"
                            return (
                              <div key={`${event.action}-${event.resource_id}-${index}`} className="rounded border border-white/10 bg-white/[0.03] px-3 py-2">
                                <div className="flex items-start justify-between gap-3">
                                  <p className="text-sm">{event.step ? `${event.step}. ` : ""}{resourceName} · {actionLabels[event.action || ""] || event.action || "记录事件"}</p>
                                  {typeof event.score === "number" && <span className="shrink-0 text-xs tabular-nums text-cyan-100">分数 {event.score.toFixed(3)}</span>}
                                </div>
                                {event.reason && <p className="mt-1 text-xs text-slate-300">原因：{event.reason}</p>}
                                {!!event.violations?.length && <p className="mt-1 text-xs text-amber-200">约束：{event.violations.map((value) => violationLabels[value] || value).join("、")}</p>}
                              </div>
                            )
                          }) : <p className="rounded border border-white/10 px-3 py-5 text-sm text-slate-300">当前算法没有保存决策事件。</p>}
                        </div>
                      </div>
                      <div>
                        <h3 className="text-sm font-medium text-cyan-100">最终约束检查</h3>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {Object.entries(constraintChecks).filter(([key]) => key !== "violations").map(([key, value]) => (
                            <div key={key} className="flex items-center justify-between gap-3 rounded border border-white/10 bg-white/[0.03] px-3 py-2 text-sm">
                              <span>{({ budget_ok: "预算", availability_ok: "开放状态", capacity_ok: "接待容量", slot_ok: "活动场次", time_window_ok: "开放时间", coordinate_ok: "坐标" } as Record<string, string>)[key] || key}</span>
                              <span className={value === true ? "text-emerald-200" : value === false ? "text-amber-200" : "text-slate-300"}>{value === true ? "通过" : value === false ? "未通过" : String(value)}</span>
                            </div>
                          ))}
                        </div>
                        {!!constraintChecks.violations?.length && (
                          <div className="mt-3 grid gap-2">
                            {constraintChecks.violations.map((violation: any, index: number) => (
                              <div key={`${violation.resource_id}-${index}`} className="rounded border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-xs text-amber-100">
                                {violation.resource_name || `资源 #${violation.resource_id}`}：{(violation.violations || []).map((value: string) => violationLabels[value] || value).join("、")}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="mt-4">
                      <h3 className="text-sm font-medium text-cyan-100">入选资源评分构成与来源</h3>
                      <div className="mt-2 grid gap-2 md:grid-cols-2">
                        {(selectedRun?.items || []).map((item, index) => {
                          const meta = item.meta_json || {}
                          const components = meta.score_components || {}
                          const componentSum = Object.values(components).reduce((sum: number, value) => sum + Number(value || 0), 0)
                          return (
                            <div key={`${item.resource_id}-${index}`} className="rounded border border-white/10 bg-white/[0.03] p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-sm font-medium">{item.order_no || index + 1}. {item.place_name}</p>
                                <span className="text-xs tabular-nums text-cyan-100">总分 {Number(item.score || 0).toFixed(4)}</span>
                              </div>
                              {Object.keys(components).length ? (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {Object.entries(components).map(([key, value]) => (
                                    <span key={key} className="rounded border border-white/10 px-2 py-1 text-xs text-slate-300">
                                      {scoreComponentLabels[key] || key} {Number(value).toFixed(4)}
                                    </span>
                                  ))}
                                  <span className="rounded border border-cyan-300/20 px-2 py-1 text-xs text-cyan-100">分项和 {componentSum.toFixed(4)}</span>
                                </div>
                              ) : <p className="mt-2 text-xs text-slate-400">旧实验没有评分分项快照，请重新运行后查看。</p>}
                              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                                <span>数据来源：MySQL 资源快照</span>
                                <span>核验状态：{verificationLabels[meta.verification_status] || meta.verification_status || "未记录"}</span>
                                {meta.source_url ? (
                                  <a href={String(meta.source_url)} target="_blank" rel="noreferrer" className="text-cyan-200 underline underline-offset-2">查看来源</a>
                                ) : <span>未登记来源链接</span>}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="rounded border border-white/10 bg-white/[0.03] px-3 py-5 text-sm text-slate-300">
                    该实验记录没有候选过滤汇总，通常是由旧版本生成。重新运行实验后可查看完整过程记录。
                  </p>
                )}
              </div>

              <div className="rounded-md border border-cyan-300/20 bg-slate-950/70 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <MapPinned className="size-5 text-cyan-200" />
                  <h2 className="text-lg font-semibold">当前算法真实路线地图</h2>
                </div>
                {selectedRoutePolylines.length && selectedMapStops.length ? (
                  <div className="overflow-hidden rounded-md border border-cyan-300/20 bg-slate-900">
                    <AmapView
                      key={selectedRun?.id}
                      stops={selectedMapStops}
                      routePolylines={selectedRoutePolylines}
                      connectStops={false}
                      showLabels
                      routeColor="#22d3ee"
                      className="h-[300px] min-h-[300px] w-full"
                    />
                  </div>
                ) : (
                  <div className="grid h-[300px] place-items-center rounded-md border border-cyan-300/15 bg-white/[0.04] px-6 text-center text-sm text-slate-300">
                    当前算法没有可绘制的真实 polyline。请开启高德路线规划重新运行实验，或查看下方分段失败原因。
                  </div>
                )}
              </div>

              <div className="rounded-md border border-cyan-300/20 bg-slate-950/70 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Route className="size-5 text-cyan-200" />
                  <h2 className="text-lg font-semibold">真实路线对比</h2>
                </div>
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                  {routeRows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setSelectedRunId(row.id)}
                      className={`min-h-24 rounded-md border p-3 text-left transition hover:bg-cyan-300/10 ${
                        row.id === selectedRun?.id ? "border-cyan-300/70 bg-cyan-300/[0.12]" : "border-cyan-300/15 bg-white/[0.04]"
                      }`}
                    >
                      <p className="truncate text-sm font-medium">{row.name}</p>
                      <p className="mt-2 text-xs text-slate-300">状态：{row.status}</p>
                      <p className="mt-1 text-xs text-slate-300">距离：{row.distanceKm} km · 耗时：{row.durationMin} 分钟</p>
                      <p className="mt-1 text-xs text-slate-300">真实 polyline：{row.polylineCount}/{row.legCount || 0} 段</p>
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-slate-400">
                  仅展示高德 Web 服务或后端实验结果已返回的数据；没有 polyline 的路段不会被绘制成实际道路。
                </p>
              </div>
            </section>

            <section className="grid gap-4">
              <div className="rounded-md border border-cyan-300/20 bg-slate-950/70 p-4">
                <h2 className="text-lg font-semibold">算法排行</h2>
                <div className="mt-4 grid gap-3">
                  {sortedRuns.map((run, index) => (
                    <button
                      key={run.id}
                      type="button"
                      onClick={() => setSelectedRunId(run.id)}
                      className={`min-h-24 rounded-md border p-3 text-left transition hover:bg-cyan-300/10 ${
                        run.id === selectedRun?.id ? "border-cyan-300/70 bg-cyan-300/[0.12]" : "border-cyan-300/15 bg-white/[0.04]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">{index + 1}. {run.algorithm_name}</p>
                          <p className="mt-1 text-xs text-slate-300">
                            预算 {pct(run.metrics_json.budget_used_ratio)}% · 长尾 {pct(run.metrics_json.long_tail_ratio)}% · {run.runtime_ms} ms
                          </p>
                        </div>
                        <span className="text-xl font-semibold tabular-nums text-cyan-100">{presentationScore(run)}</span>
                      </div>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-cyan-300" style={{ width: `${Math.max(0, Math.min(100, presentationScore(run)))}%` }} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-md border border-cyan-300/20 bg-slate-950/70 p-4">
                <div className="flex items-center gap-2">
                  <Route className="size-5 text-cyan-200" />
                  <h2 className="text-lg font-semibold">当前算法点位</h2>
                </div>
                <div className="mt-4 grid gap-2">
                  {(selectedRun?.items || []).slice(0, 6).map((item, index) => (
                    <div key={`${item.place_name}-${index}`} className="flex items-center justify-between gap-3 rounded border border-white/10 bg-white/[0.03] px-3 py-2">
                      <span className="text-sm">{index + 1}. {item.place_name}</span>
                      <span className="text-xs text-slate-300">{item.duration_minutes} 分钟</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-md border border-cyan-300/20 bg-slate-950/70 p-4">
                <h2 className="text-lg font-semibold">当前算法路线分段</h2>
                <div className="mt-4 grid max-h-[330px] gap-2 overflow-auto pr-1">
                  {selectedRouteLegs.length ? selectedRouteLegs.map((leg, index) => (
                    <div key={`${leg.from_name}-${leg.to_name}-${index}`} className="rounded border border-white/10 bg-white/[0.03] px-3 py-2">
                      <p className="text-sm">{index + 1}. {leg.from_name || "起点"} → {leg.to_name || "终点"}</p>
                      <p className="mt-1 text-xs text-slate-300">
                        {leg.status === "ok" ? `${km(leg.distance_meters)} km · ${minutesFromSeconds(leg.duration_seconds)} 分钟` : `路线失败：${leg.error || leg.status || "未知原因"}`}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">polyline：{leg.polyline ? "已返回，可用于真实地图绘制" : "未返回"}</p>
                    </div>
                  )) : (
                    <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-6 text-center text-sm text-slate-300">
                      当前推荐算法没有路线分段数据。运行实验时开启“高德路线规划”后可展示真实路段。
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  )
}
