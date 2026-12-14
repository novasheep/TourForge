import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Download, ExternalLink, FlaskConical, MapPin, MonitorUp, Play, RefreshCw, Route, Search, Trophy } from "lucide-react"
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SiteHeader } from "@/components/admin/site-header"
import { api } from "@/lib/api"

interface Scenario {
  key: string
  name: string
  village_id: number
  dataset_version: string
  description: string
}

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
  items: Array<{ place_name: string; estimated_cost: number; duration_minutes: number; score: number; meta_json?: Record<string, any> }>
}

interface Experiment {
  id: number
  name: string
  scenario_key?: string
  dataset_version: string
  random_seed: number
  status: string
  created_at: string
  runs?: Run[]
}

interface DataQuality {
  resource_count: number
  coordinate_coverage_ratio: number
  verified_ratio: number
  availability_coverage_ratio: number
  capacity_configured_ratio: number
  slot_configured_ratio: number
  open_time_structured_ratio: number
  route_ready_ratio: number
  issues: Array<{ resource_id: number; resource_name: string; resource_type: string; issues: string[] }>
}

interface LivePoiSearch {
  status: string
  provider: string
  queried_at: string
  provider_info?: string
  infocode?: string
  results: Array<{
    name: string
    address: string
    province: string
    city: string
    district: string
    longitude: number
    latitude: number
    poi_id: string
    type: string
  }>
}

const ALGORITHMS = [
  { key: "baseline_greedy_cost", label: "成本优先贪心基线 Cost-Greedy" },
  { key: "standard_constraint_v0", label: "硬约束贪心基线 Constraint-Only" },
  { key: "culture_aware_v0", label: "文化感知规划 Culture-Aware" },
  { key: "symbiosis_v0", label: "乡村共生规划 Symbiosis" },
  { key: "schedule_aware_v0", label: "时间窗感知规划 Time-Window Aware" },
]

const DEMO_ALGORITHMS = ["standard_constraint_v0", "culture_aware_v0", "symbiosis_v0", "schedule_aware_v0"]
const DEMO_INTERESTS = "非遗,滨江,美食,慢节奏"
/** 默认测试场景：广富林文化遗址（village_id = 22）。 */
const DEFAULT_VILLAGE_ID = 22
function Metric({ label, value }: { label: string; value: string | number | boolean }) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{typeof value === "boolean" ? (value ? "是" : "否") : value}</p>
    </div>
  )
}

function pct(value: unknown) {  return Math.round((Number(value) || 0) * 100)
}

/** 指标口径的中文名称 */
const METRIC_NAMES: Record<string, string> = {
  hard_constraint_satisfied: "硬约束满足",
  total_cost: "总费用",
  total_minutes: "总游玩时长",
  culture_score_avg: "文化价值均分",
  interest_match_avg: "偏好匹配度",
  local_benefit_avg: "本地带动均分",
  long_tail_ratio: "长尾资源占比",
  coordinate_coverage_ratio: "坐标覆盖",
  route_duration_minutes: "路线交通耗时",
  slot_usage_ratio: "活动场次命中",
  time_window_coverage_ratio: "时间窗覆盖",
  schedule_feasible: "排程可行",
  schedule_violation_count: "排程违规",
  schedule_reordered: "是否按时间窗重排",
  standard_constraint_baseline: "标准约束基线说明",
  preserved_resource_ratio: "资源保留率",
  perturbation_count: "扰动点数",
}

function metricName(key: string) {
  return METRIC_NAMES[key] || key
}

/** 路线规划状态：英文代码 → 中文 */
function routeStatusLabel(status: unknown) {
  const map: Record<string, string> = {
    ok: "路线已加载",
    partial_failed: "部分路段失败",
    failed: "路线失败",
    not_requested: "未启用路线规划",
    not_required: "无需路线（点位不足）",
    unavailable: "高德不可用",
  }
  return map[String(status || "not_requested")] || String(status || "未启用路线规划")
}

/** 算法运行状态：英文代码 → 中文 */
function runStatusLabel(status: unknown) {
  const map: Record<string, string> = { completed: "已完成", failed: "失败", pending: "待运行", running: "运行中" }
  return map[String(status || "")] || String(status || "未知")
}

/** 资源类型：英文代码 → 中文 */
function resourceTypeLabel(type: unknown) {
  const map: Record<string, string> = {
    culture: "文化体验", nature: "自然风光", workshop: "手作体验",
    cafe: "乡村消费", homestay: "住宿", food: "乡村美食",
  }
  return map[String(type || "")] || String(type || "其他")
}

/** 数据质量问题：英文代码 → 中文 */
function dataIssueLabel(issue: unknown) {
  const map: Record<string, string> = {
    missing_coordinate: "缺少坐标",
    low_verification: "核验等级低",
    missing_availability: "缺少开放状态",
    unstructured_open_time: "开放时间未结构化",
  }
  return map[String(issue || "")] || String(issue || "")
}

function presentationScore(run: Run) {
  const hard = run.metrics_json.hard_constraint_satisfied ? 100 : 0
  const culture = (Number(run.metrics_json.culture_score_avg) || 0) * 100
  const interest = (Number(run.metrics_json.interest_match_avg) || 0) * 100
  const longTail = pct(run.metrics_json.long_tail_ratio)
  const violations = Number(run.metrics_json.schedule_violation_count) || 0
  return Math.round(hard * 0.35 + culture * 0.25 + interest * 0.25 + longTail * 0.15 - violations * 8)
}

export default function AdminAlgorithmLab() {
  const qc = useQueryClient()
  const [selectedScenario, setSelectedScenario] = useState("")
  const [budget, setBudget] = useState("600")
  const [people, setPeople] = useState("2")
  const [days, setDays] = useState("1")
  const [travelDate, setTravelDate] = useState("")
  const [interests, setInterests] = useState("非遗,滨江,美食")
  const [poiKeyword, setPoiKeyword] = useState("")
  const [poiCity, setPoiCity] = useState("")
  const [useRoute, setUseRoute] = useState(false)
  const [selectedAlgorithms, setSelectedAlgorithms] = useState<string[]>(["baseline_greedy_cost", "culture_aware_v0"])
  const [experiment, setExperiment] = useState<Experiment | null>(null)
  const [showBigScreen, setShowBigScreen] = useState(true)

  const { data: scenarios = [] } = useQuery({
    queryKey: ["admin", "algorithm-lab", "scenarios"],
    queryFn: async () => (await api.get("/admin/algorithm-lab/scenarios")).data as Scenario[],
  })
  const { data: metricDefs = {} } = useQuery({
    queryKey: ["admin", "algorithm-lab", "metrics"],
    queryFn: async () => (await api.get("/admin/algorithm-lab/metrics")).data as Record<string, string>,
  })
  const { data: recentExperiments = [] } = useQuery({
    queryKey: ["admin", "algorithm-lab", "experiments"],
    queryFn: async () => (await api.get("/admin/algorithm-lab/experiments?limit=100")).data as Experiment[],
  })
  const [expPage, setExpPage] = useState(1)
  const EXP_PAGE_SIZE = 5
  const expTotalPages = Math.max(1, Math.ceil(recentExperiments.length / EXP_PAGE_SIZE))
  const expPageItems = recentExperiments.slice((expPage - 1) * EXP_PAGE_SIZE, expPage * EXP_PAGE_SIZE)
  const livePoiSearch = useMutation({
    mutationFn: async () => {
      const params = new URLSearchParams({ keyword: poiKeyword.trim(), city: poiCity.trim(), limit: "8" })
      const { data } = await api.get(`/admin/algorithm-lab/live-pois?${params.toString()}`)
      return data as LivePoiSearch
    },
    onError: (error: any) => toast.error(error?.response?.data?.detail || "高德 POI 查询失败"),
  })

  const activeScenario = useMemo(() => {
    const fallback = scenarios.find((item) => item.village_id === DEFAULT_VILLAGE_ID) || scenarios[0]
    return scenarios.find((item) => item.key === selectedScenario) || fallback
  }, [scenarios, selectedScenario])
  const { data: dataQuality } = useQuery({
    queryKey: ["admin", "algorithm-lab", "data-quality", activeScenario?.village_id],
    enabled: !!activeScenario?.village_id,
    queryFn: async () => (await api.get(`/admin/algorithm-lab/data-quality?village_id=${activeScenario!.village_id}`)).data as DataQuality,
  })
  const chartData = useMemo(() => {
    return (experiment?.runs || []).map((run) => ({
      name: run.algorithm_name.replace(/[（）]/g, "").slice(0, 12),
      algorithm: run.algorithm_name,
      budget: pct(run.metrics_json.budget_used_ratio),
      culture: Math.round((Number(run.metrics_json.culture_score_avg) || 0) * 100),
      interest: Math.round((Number(run.metrics_json.interest_match_avg) || 0) * 100),
      longTail: pct(run.metrics_json.long_tail_ratio),
      scheduleViolations: Number(run.metrics_json.schedule_violation_count) || 0,
      runtime: Number(run.runtime_ms) || 0,
      score: presentationScore(run),
    }))
  }, [experiment])
  const bigScreenStats = useMemo(() => {
    const runs = experiment?.runs || []
    const bestRun = runs
      .slice()
      .sort((a, b) => presentationScore(b) - presentationScore(a))[0]
    return {
      bestRun,
      hardPassCount: runs.filter((run) => run.metrics_json.hard_constraint_satisfied).length,
      avgRuntime: runs.length ? Math.round(runs.reduce((sum, run) => sum + (Number(run.runtime_ms) || 0), 0) / runs.length) : 0,
      totalItems: runs.reduce((sum, run) => sum + (run.items?.length || 0), 0),
    }
  }, [experiment])

  const repairCoordinates = useMutation({
    mutationFn: async (dryRun: boolean) => {
      const { data } = await api.post("/admin/algorithm-lab/data-quality/repair-coordinates", {
        village_id: activeScenario?.village_id || 1,
        limit: 20,
        dry_run: dryRun,
      }, { timeout: 120000 })
      return data as { checked: number; matched: number; updated: number; dry_run: boolean }
    },
    onSuccess: (data) => {
      toast.success(data.dry_run ? `坐标预检完成，匹配 ${data.matched}/${data.checked}` : `坐标回填完成，更新 ${data.updated} 个资源`)
      qc.invalidateQueries({ queryKey: ["admin", "algorithm-lab", "data-quality"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "坐标回填失败"),
  })

  const structureOpenTimes = useMutation({
    mutationFn: async (dryRun: boolean) => {
      const { data } = await api.post("/admin/algorithm-lab/data-quality/structure-open-times", {
        village_id: activeScenario?.village_id || 1,
        limit: 100,
        dry_run: dryRun,
      })
      return data as { checked: number; matched: number; updated: number; dry_run: boolean }
    },
    onSuccess: (data) => {
      toast.success(data.dry_run ? `开放时间预检完成，匹配 ${data.matched}/${data.checked}` : `开放时间结构化完成，更新 ${data.updated} 个资源`)
      qc.invalidateQueries({ queryKey: ["admin", "algorithm-lab", "data-quality"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "开放时间结构化失败"),
  })

  const runExperiment = useMutation({
    mutationFn: async () => {
      const villageId = activeScenario?.village_id || 1
      const payload = {
        name: `${activeScenario?.name || "默认场景"} 算法对比`,
        scenario_key: activeScenario?.key || `village:${villageId}`,
        random_seed: 42,
        algorithms: selectedAlgorithms,
        use_route_planning: useRoute,
        request: {
          village_id: villageId,
          days: Number(days) || 1,
          people: Number(people) || 2,
          budget: Number(budget) || 600,
          travel_date: travelDate,
          interests: interests.split(/[,，]/).map((x) => x.trim()).filter(Boolean),
          transport: "driving",
          max_items: 5,
        },
      }
      const { data } = await api.post("/admin/algorithm-lab/experiments", payload, { timeout: 120000 })
      return data as Experiment
    },
    onSuccess: (data) => {
      setExperiment(data)
      qc.invalidateQueries({ queryKey: ["admin", "algorithm-lab", "experiments"] })
      toast.success("实验运行完成")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "实验运行失败"),
  })

  const runReplan = useMutation({
    mutationFn: async () => {
      const villageId = activeScenario?.village_id || 1
      const payload = {
        name: `${activeScenario?.name || "默认场景"} 动态重规划`,
        scenario_key: `replan:${activeScenario?.key || `village:${villageId}`}`,
        random_seed: 42,
        use_route_planning: useRoute,
        request: {
          village_id: villageId,
          days: Number(days) || 1,
          people: Number(people) || 2,
          budget: Number(budget) || 600,
          travel_date: travelDate,
          interests: interests.split(/[,，]/).map((x) => x.trim()).filter(Boolean),
          transport: "driving",
          max_items: 5,
        },
      }
      const { data } = await api.post("/admin/algorithm-lab/replan-scenarios", payload, { timeout: 120000 })
      return data as Experiment
    },
    onSuccess: (data) => {
      setExperiment(data)
      qc.invalidateQueries({ queryKey: ["admin", "algorithm-lab", "experiments"] })
      toast.success("动态重规划实验完成")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "重规划实验失败"),
  })

  const runAblation = useMutation({
    mutationFn: async () => {
      const villageId = activeScenario?.village_id || 1
      const payload = {
        name: `${activeScenario?.name || "默认场景"} 消融实验`,
        scenario_key: `ablation:${activeScenario?.key || `village:${villageId}`}`,
        random_seed: 42,
        use_route_planning: useRoute,
        request: {
          village_id: villageId,
          days: Number(days) || 1,
          people: Number(people) || 2,
          budget: Number(budget) || 600,
          travel_date: travelDate,
          interests: interests.split(/[,，]/).map((x) => x.trim()).filter(Boolean),
          transport: "driving",
          max_items: 5,
        },
      }
      const { data } = await api.post("/admin/algorithm-lab/ablation-scenarios", payload, { timeout: 120000 })
      return data as Experiment
    },
    onSuccess: (data) => {
      setExperiment(data)
      qc.invalidateQueries({ queryKey: ["admin", "algorithm-lab", "experiments"] })
      toast.success("消融实验完成")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "消融实验失败"),
  })

  const runDemo = useMutation({
    mutationFn: async () => {
      const villageId = activeScenario?.village_id || 1
      const demoBudget = "800"
      const demoPeople = "2"
      const demoDays = "1"
      const demoDate = travelDate || new Date().toISOString().slice(0, 10)
      setBudget(demoBudget)
      setPeople(demoPeople)
      setDays(demoDays)
      setTravelDate(demoDate)
      setInterests(DEMO_INTERESTS)
      setUseRoute(true)
      setSelectedAlgorithms(DEMO_ALGORITHMS)
      setShowBigScreen(true)
      const payload = {
        name: `${activeScenario?.name || "默认场景"} 参赛演示实验`,
        scenario_key: `demo:${activeScenario?.key || `village:${villageId}`}`,
        random_seed: 2026,
        algorithms: DEMO_ALGORITHMS,
        use_route_planning: true,
        request: {
          village_id: villageId,
          days: Number(demoDays),
          people: Number(demoPeople),
          budget: Number(demoBudget),
          travel_date: demoDate,
          interests: DEMO_INTERESTS.split(/[,，]/).map((x) => x.trim()).filter(Boolean),
          transport: "driving",
          max_items: 5,
        },
      }
      const { data } = await api.post("/admin/algorithm-lab/experiments", payload, { timeout: 120000 })
      return data as Experiment
    },
    onSuccess: (data) => {
      setExperiment(data)
      qc.invalidateQueries({ queryKey: ["admin", "algorithm-lab", "experiments"] })
      toast.success("参赛演示实验完成")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "参赛演示实验失败"),
  })

  async function exportJson() {
    if (!experiment) return
    const { data } = await api.get(`/admin/algorithm-lab/experiments/${experiment.id}/export`)
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `algorithm-experiment-${experiment.id}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function exportCsv() {
    if (!experiment) return
    const { data } = await api.get(`/admin/algorithm-lab/experiments/${experiment.id}/export.csv`, { responseType: "blob" })
    const url = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `algorithm-experiment-${experiment.id}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function loadExperiment(id: number) {
    const { data } = await api.get(`/admin/algorithm-lab/experiments/${id}`)
    setExperiment(data as Experiment)
  }

  function openFullscreenScreen() {
    if (!experiment) return
    window.open(`/admin/algorithm-lab/screen/${experiment.id}`, "_blank", "noopener,noreferrer")
  }

  return (
    <>
      <SiteHeader title="算法研究实验台" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div>
          <h2 className="text-lg font-semibold">核心算法对比实验</h2>
          <p className="text-muted-foreground text-sm">使用同一候选资源集合运行算法，指标来自后端真实计算；没有路线规划数据时不会伪造交通曲线。</p>
        </div>

        <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FlaskConical className="size-4" /> 实验配置
              </CardTitle>
              <CardDescription>候选集来自当前 MySQL 资源和容量状态。</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <Label>测试场景</Label>
                <select
                  className="border-input bg-background h-9 rounded-md border px-3 text-sm"
                  value={activeScenario?.key || ""}
                  onChange={(e) => setSelectedScenario(e.target.value)}
                >
                  {scenarios.map((item) => (
                    <option key={item.key} value={item.key}>{item.name}</option>
                  ))}
                </select>
                {activeScenario && <p className="text-muted-foreground text-xs">{activeScenario.description}</p>}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="grid gap-2">
                  <Label>天数</Label>
                  <Input value={days} onChange={(e) => setDays(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label>人数</Label>
                  <Input value={people} onChange={(e) => setPeople(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label>预算</Label>
                  <Input value={budget} onChange={(e) => setBudget(e.target.value)} />
                </div>
              </div>

              <div className="grid gap-2">
                <Label>出行日期</Label>
                <Input type="date" value={travelDate} onChange={(e) => setTravelDate(e.target.value)} />
                <p className="text-muted-foreground text-xs">填写后，实验算法会把当天活动场次容量作为硬约束。</p>
              </div>

              <div className="grid gap-2">
                <Label>偏好关键词</Label>
                <Input value={interests} onChange={(e) => setInterests(e.target.value)} />
              </div>

              <div className="grid gap-2">
                <Label>对比算法</Label>
                <div className="grid gap-2">
                  {ALGORITHMS.map((algorithm) => (
                    <label key={algorithm.key} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={selectedAlgorithms.includes(algorithm.key)}
                        onChange={(e) => {
                          setSelectedAlgorithms((current) =>
                            e.target.checked ? [...current, algorithm.key] : current.filter((key) => key !== algorithm.key),
                          )
                        }}
                      />
                      {algorithm.label}
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={useRoute} onChange={(e) => setUseRoute(e.target.checked)} />
                调用高德 Web 服务计算真实路段耗时
              </label>

              <Button onClick={() => runExperiment.mutate()} disabled={runExperiment.isPending || selectedAlgorithms.length === 0}>
                <Play className="size-4" />
                {runExperiment.isPending ? "运行中…" : "运行实验"}
              </Button>
              <Button onClick={() => runDemo.mutate()} disabled={runDemo.isPending || !activeScenario?.village_id}>
                <Trophy className="size-4" />
                {runDemo.isPending ? "演示生成中…" : "运行参赛演示"}
              </Button>
              <Button variant="outline" onClick={() => runReplan.mutate()} disabled={runReplan.isPending}>
                <Route className="size-4" />
                {runReplan.isPending ? "重规划中…" : "运行动态重规划"}
              </Button>
              <Button variant="outline" onClick={() => runAblation.mutate()} disabled={runAblation.isPending}>
                <FlaskConical className="size-4" />
                {runAblation.isPending ? "消融中…" : "运行消融实验"}
              </Button>

              <div className="grid gap-2 border-t pt-3">
                <Label>最近实验</Label>
                <div className="grid gap-2">
                  {expPageItems.map((item) => (
                    <div key={item.id} className="hover:bg-muted flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => loadExperiment(item.id)}>
                        <span className="block truncate font-medium">#{item.id} {item.name}</span>
                        <span className="text-muted-foreground block text-xs">{item.scenario_key || "自定义"} · {runStatusLabel(item.status)}</span>
                      </button>
                      <Link to={`/admin/algorithm-lab/experiments/${item.id}`} className="text-primary shrink-0 text-xs hover:underline">
                        查看详情
                      </Link>
                    </div>
                  ))}
                  {!recentExperiments.length && <p className="text-muted-foreground text-xs">暂无历史实验。</p>}
                </div>
                {expTotalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <Button variant="outline" size="sm" disabled={expPage <= 1} onClick={() => setExpPage((p) => p - 1)}>上一页</Button>
                    <span className="text-muted-foreground text-xs tabular-nums">{expPage} / {expTotalPages}</span>
                    <Button variant="outline" size="sm" disabled={expPage >= expTotalPages} onClick={() => setExpPage((p) => p + 1)}>下一页</Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">高德实时 POI 查询</CardTitle>
                <CardDescription>结果直接来自高德 Web 服务，并保留查询时间、POI ID 和坐标。该接口不提供价格、营业状态或接待容量核验。</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4">
                <form
                  className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end"
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (!poiKeyword.trim()) {
                      toast.error("请输入 POI 关键词")
                      return
                    }
                    livePoiSearch.mutate()
                  }}
                >
                  <div className="grid gap-2">
                    <Label htmlFor="live-poi-keyword">关键词</Label>
                    <Input id="live-poi-keyword" maxLength={80} value={poiKeyword} onChange={(event) => setPoiKeyword(event.target.value)} placeholder="例如：青浦古镇、非遗体验" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="live-poi-city">城市或行政区（可选）</Label>
                    <Input id="live-poi-city" maxLength={60} value={poiCity} onChange={(event) => setPoiCity(event.target.value)} placeholder="例如：上海市青浦区" />
                  </div>
                  <Button type="submit" disabled={livePoiSearch.isPending}>
                    <Search className="size-4" /> {livePoiSearch.isPending ? "查询中..." : "实时查询"}
                  </Button>
                </form>
                {livePoiSearch.data && (
                  <div className="grid gap-3 border-t pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2">
                        <Badge variant={livePoiSearch.data.status === "ok" ? "success" : "warning"}>
                          {livePoiSearch.data.status === "ok" ? `高德返回 ${livePoiSearch.data.results.length} 条` : livePoiSearch.data.status === "no_results" ? "未找到 POI" : livePoiSearch.data.status === "unavailable" ? "服务未配置" : "查询未完成"}
                        </Badge>
                        {livePoiSearch.data.infocode && <span className="text-muted-foreground text-xs">错误码 {livePoiSearch.data.infocode}</span>}
                        {livePoiSearch.data.provider_info && <span className="text-muted-foreground text-xs">{livePoiSearch.data.provider_info}</span>}
                      </div>
                      <span className="text-muted-foreground text-xs">查询时间：{new Date(livePoiSearch.data.queried_at).toLocaleString("zh-CN")}</span>
                    </div>
                    {livePoiSearch.data.results.length > 0 && (
                      <div className="grid gap-2 md:grid-cols-2">
                        {livePoiSearch.data.results.map((poi) => {
                          const mapUrl = `https://uri.amap.com/search?keyword=${encodeURIComponent(poi.name)}&city=${encodeURIComponent(poi.city || poiCity)}`
                          return (
                            <div key={poi.poi_id || `${poi.name}-${poi.longitude}-${poi.latitude}`} className="rounded-md border p-3">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="truncate font-medium">{poi.name}</p>
                                  <p className="text-muted-foreground mt-1 text-xs">{[poi.province, poi.city, poi.district, poi.address].filter(Boolean).join(" · ") || "高德未返回地址"}</p>
                                </div>
                                <a href={mapUrl} target="_blank" rel="noreferrer" aria-label={`在高德地图查看${poi.name}`} className="text-primary shrink-0 rounded p-2 hover:bg-muted">
                                  <ExternalLink className="size-4" />
                                </a>
                              </div>
                              <div className="text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                                <span>POI ID：{poi.poi_id || "未返回"}</span>
                                <span>坐标：{poi.longitude}, {poi.latitude}</span>
                                {poi.type && <span>分类：{poi.type}</span>}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">数据质量与约束强度</CardTitle>
                    <CardDescription>用于判断当前候选集是否足够支撑真实路线、容量和时间窗约束。</CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => repairCoordinates.mutate(true)} disabled={repairCoordinates.isPending}>
                      <MapPin className="size-4" /> 坐标预检
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => repairCoordinates.mutate(false)} disabled={repairCoordinates.isPending}>
                      <MapPin className="size-4" /> 回填坐标
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => structureOpenTimes.mutate(false)} disabled={structureOpenTimes.isPending}>
                      结构化时间
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Metric label="资源数" value={dataQuality?.resource_count ?? 0} />
                  <Metric label="坐标覆盖" value={`${Math.round((dataQuality?.coordinate_coverage_ratio ?? 0) * 100)}%`} />
                  <Metric label="核验覆盖" value={`${Math.round((dataQuality?.verified_ratio ?? 0) * 100)}%`} />
                  <Metric label="开放状态" value={`${Math.round((dataQuality?.availability_coverage_ratio ?? 0) * 100)}%`} />
                  <Metric label="容量配置" value={`${Math.round((dataQuality?.capacity_configured_ratio ?? 0) * 100)}%`} />
                  <Metric label="场次配置" value={`${Math.round((dataQuality?.slot_configured_ratio ?? 0) * 100)}%`} />
                  <Metric label="开放时间" value={`${Math.round((dataQuality?.open_time_structured_ratio ?? 0) * 100)}%`} />
                  <Metric label="路线可用" value={`${Math.round((dataQuality?.route_ready_ratio ?? 0) * 100)}%`} />
                  <Metric label="问题资源" value={dataQuality?.issues?.length ?? 0} />
                </div>
                {dataQuality?.issues?.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-muted-foreground border-b text-left">
                        <tr>
                          <th className="py-2 pr-4 font-medium">资源</th>
                          <th className="py-2 pr-4 font-medium">类型</th>
                          <th className="py-2 pr-4 font-medium">问题</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dataQuality.issues.slice(0, 8).map((item) => (
                          <tr key={item.resource_id} className="border-b last:border-b-0">
                            <td className="py-2 pr-4">{item.resource_name}</td>
                            <td className="py-2 pr-4">{resourceTypeLabel(item.resource_type)}</td>
                            <td className="py-2 pr-4">
                              <div className="flex flex-wrap gap-1">
                                {item.issues.map((issue) => (
                                  <Badge key={issue} variant="outline">{dataIssueLabel(issue)}</Badge>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">暂无明显数据质量问题。</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle className="text-base">实验结果</CardTitle>
                  <CardDescription>{experiment ? `实验 #${experiment.id} · ${experiment.dataset_version}` : "运行实验后展示算法对比结果"}</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className="border-input bg-background h-8 max-w-[240px] rounded-md border px-2 text-xs"
                    value={experiment?.id ?? ""}
                    onChange={(e) => {
                      const id = Number(e.target.value)
                      if (id) loadExperiment(id)
                    }}
                    title="选择历史实验回看结果"
                  >
                    <option value="">历史实验…</option>
                    {recentExperiments.map((item) => (
                      <option key={item.id} value={item.id}>
                        #{item.id} {item.name}（{runStatusLabel(item.status)}）
                      </option>
                    ))}
                  </select>
                  <Button variant="outline" size="sm" onClick={() => experiment && loadExperiment(experiment.id)} disabled={!experiment}>
                    <RefreshCw className="size-4" /> 刷新
                  </Button>
                  <Button variant="outline" size="sm" onClick={exportJson} disabled={!experiment}>
                    <Download className="size-4" /> JSON
                  </Button>
                  <Button variant="outline" size="sm" onClick={exportCsv} disabled={!experiment}>
                    <Download className="size-4" /> CSV
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShowBigScreen((value) => !value)} disabled={!experiment}>
                    <Trophy className="size-4" /> 内嵌大屏
                  </Button>
                  <Button variant="outline" size="sm" onClick={openFullscreenScreen} disabled={!experiment}>
                    <MonitorUp className="size-4" /> 全屏大屏
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {!experiment ? (
                  <div className="text-muted-foreground flex h-[220px] items-center justify-center text-sm">暂无实验结果</div>
                ) : (
                  <div className="grid gap-4">
                    {showBigScreen && (
                      <section className="overflow-hidden rounded-lg border bg-slate-950 text-slate-50">
                        <div className="border-b border-white/10 px-5 py-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-xs tracking-[0.18em] text-cyan-200 uppercase">Xiangjian Algorithm Lab</p>
                              <h3 className="mt-1 text-xl font-semibold">算法实验演示大屏</h3>
                              <p className="mt-1 text-sm text-slate-300">展示评分按硬约束优先，其次文化、偏好和长尾覆盖综合计算。</p>
                            </div>
                            <Badge variant={bigScreenStats.hardPassCount === (experiment.runs || []).length ? "success" : "warning"}>
                              硬约束通过 {bigScreenStats.hardPassCount}/{(experiment.runs || []).length}
                            </Badge>
                          </div>
                        </div>

                        <div className="grid gap-4 p-5 xl:grid-cols-[1.5fr_1fr]">
                          <div className="grid gap-4">
                            <div className="grid gap-3 md:grid-cols-4">
                              <div className="rounded-md border border-white/10 bg-white/5 p-4">
                                <p className="text-xs text-slate-300">推荐展示算法</p>
                                <p className="mt-2 truncate text-lg font-semibold">{bigScreenStats.bestRun?.algorithm_name || "-"}</p>
                              </div>
                              <div className="rounded-md border border-white/10 bg-white/5 p-4">
                                <p className="text-xs text-slate-300">最高展示评分</p>
                                <p className="mt-2 text-2xl font-semibold tabular-nums">{bigScreenStats.bestRun ? presentationScore(bigScreenStats.bestRun) : 0}</p>
                              </div>
                              <div className="rounded-md border border-white/10 bg-white/5 p-4">
                                <p className="text-xs text-slate-300">平均运行耗时</p>
                                <p className="mt-2 text-2xl font-semibold tabular-nums">{bigScreenStats.avgRuntime} ms</p>
                              </div>
                              <div className="rounded-md border border-white/10 bg-white/5 p-4">
                                <p className="text-xs text-slate-300">结果点位总数</p>
                                <p className="mt-2 text-2xl font-semibold tabular-nums">{bigScreenStats.totalItems}</p>
                              </div>
                            </div>

                            <div className="h-[320px] rounded-md border border-white/10 bg-white/[0.03] p-3">
                              <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chartData} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.12)" vertical={false} />
                                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#cbd5e1" }} />
                                  <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#cbd5e1" }} />
                                  <Tooltip contentStyle={{ background: "#020617", border: "1px solid rgba(255,255,255,0.16)", color: "#f8fafc" }} />
                                  <Legend />
                                  <Bar dataKey="score" name="展示评分" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                                  <Bar dataKey="culture" name="文化x100" fill="#a78bfa" radius={[4, 4, 0, 0]} />
                                  <Bar dataKey="interest" name="偏好x100" fill="#34d399" radius={[4, 4, 0, 0]} />
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                          </div>

                          <div className="grid gap-3">
                            {(experiment.runs || [])
                              .slice()
                              .sort((a, b) => presentationScore(b) - presentationScore(a))
                              .map((run, index) => (
                                <div key={`screen-${run.id}`} className="rounded-md border border-white/10 bg-white/5 p-4">
                                  <div className="flex items-start justify-between gap-3">
                                    <div>
                                      <p className="text-sm font-medium">{index + 1}. {run.algorithm_name}</p>
                                      <p className="mt-1 text-xs text-slate-300">
                                        预算 {pct(run.metrics_json.budget_used_ratio)}% · 排程违规 {run.metrics_json.schedule_violation_count ?? 0}
                                      </p>
                                    </div>
                                    <span className="text-xl font-semibold tabular-nums">{presentationScore(run)}</span>
                                  </div>
                                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                                    <div className="h-full rounded-full bg-cyan-300" style={{ width: `${Math.max(0, Math.min(100, presentationScore(run)))}%` }} />
                                  </div>
                                </div>
                              ))}
                          </div>
                        </div>
                      </section>
                    )}

                    <Card className="rounded-lg">
                      <CardHeader>
                        <CardTitle className="text-base">算法指标对比</CardTitle>
                        <CardDescription>同一实验内各算法的真实指标，数值来自后端保存的运行结果。</CardDescription>
                      </CardHeader>
                      <CardContent className="grid gap-4">
                        <div className="h-[280px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} />
                              <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                              <Tooltip />
                              <Legend />
                              <Bar dataKey="budget" name="预算占用%" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                              <Bar dataKey="culture" name="文化均值x100" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
                              <Bar dataKey="interest" name="偏好匹配x100" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
                              <Bar dataKey="longTail" name="长尾覆盖%" fill="var(--chart-4)" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="text-muted-foreground border-b text-left">
                              <tr>
                                <th className="py-2 pr-4 font-medium">算法</th>
                                <th className="py-2 pr-4 font-medium">硬约束</th>
                                <th className="py-2 pr-4 font-medium">排程违规</th>
                                <th className="py-2 pr-4 font-medium">运行耗时</th>
                                <th className="py-2 pr-4 font-medium">路线状态</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(experiment.runs || []).map((run) => (
                                <tr key={`summary-${run.id}`} className="border-b last:border-b-0">
                                  <td className="py-2 pr-4">{run.algorithm_name}</td>
                                  <td className="py-2 pr-4">{run.metrics_json.hard_constraint_satisfied ? "满足" : "未满足"}</td>
                                  <td className="py-2 pr-4">{run.metrics_json.schedule_violation_count ?? 0}</td>
                                  <td className="py-2 pr-4">{run.runtime_ms} ms</td>
                                  <td className="py-2 pr-4">{routeStatusLabel(run.metrics_json.route_status)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CardContent>
                    </Card>

                    {(experiment.runs || []).map((run) => (
                      <div key={run.id} className="rounded-lg border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-semibold">{run.algorithm_name}</h3>
                              <Badge variant={run.status === "completed" ? "success" : "destructive"}>{runStatusLabel(run.status)}</Badge>
                            </div>
                            <p className="text-muted-foreground mt-1 text-xs">运行耗时 {run.runtime_ms} ms · {run.items.length} 个点位</p>
                          </div>
                          <Badge variant={run.metrics_json.hard_constraint_satisfied ? "success" : "warning"}>
                            硬约束{run.metrics_json.hard_constraint_satisfied ? "满足" : "未满足"}
                          </Badge>
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                          <Metric label="总费用" value={`¥${run.metrics_json.total_cost ?? 0}`} />
                          <Metric label="预算占用" value={`${Math.round((run.metrics_json.budget_used_ratio ?? 0) * 100)}%`} />
                          <Metric label="文化均值" value={run.metrics_json.culture_score_avg ?? 0} />
                          <Metric label="本地带动" value={run.metrics_json.local_benefit_avg ?? 0} />
                          <Metric label="偏好匹配" value={run.metrics_json.interest_match_avg ?? 0} />
                          <Metric label="长尾覆盖" value={`${Math.round((run.metrics_json.long_tail_ratio ?? 0) * 100)}%`} />
                          <Metric label="坐标覆盖" value={`${Math.round((run.metrics_json.coordinate_coverage_ratio ?? 0) * 100)}%`} />
                          <Metric label="场次命中" value={`${Math.round((run.metrics_json.slot_usage_ratio ?? 0) * 100)}%`} />
                          <Metric label="时间窗覆盖" value={`${Math.round((run.metrics_json.time_window_coverage_ratio ?? 0) * 100)}%`} />
                          <Metric label="排程可行" value={run.metrics_json.schedule_feasible === "not_checked" ? "未校验" : run.metrics_json.schedule_feasible ? "是" : "否"} />
                          <Metric label="排程违规" value={run.metrics_json.schedule_violation_count ?? 0} />
                          <Metric label="主动重排" value={run.metrics_json.schedule_reordered ? "是" : "否"} />
                          <Metric label="交通耗时" value={`${run.metrics_json.route_duration_minutes ?? 0} 分钟`} />
                          <Metric label="路线状态" value={routeStatusLabel(run.metrics_json.route_status)} />
                          {"preserved_resource_ratio" in run.metrics_json && (
                            <Metric label="保留比例" value={`${Math.round((run.metrics_json.preserved_resource_ratio ?? 0) * 100)}%`} />
                          )}
                          {"perturbation_count" in run.metrics_json && (
                            <Metric label="扰动点位" value={run.metrics_json.perturbation_count ?? 0} />
                          )}
                        </div>

                        <div className="mt-4 overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="text-muted-foreground border-b text-left">
                              <tr>
                                <th className="py-2 pr-4 font-medium">顺序</th>
                                <th className="py-2 pr-4 font-medium">点位</th>
                                <th className="py-2 pr-4 font-medium">费用</th>
                                <th className="py-2 pr-4 font-medium">时长</th>
                                <th className="py-2 pr-4 font-medium">时间窗</th>
                                <th className="py-2 pr-4 font-medium">评分</th>
                              </tr>
                            </thead>
                            <tbody>
                              {run.items.map((item, index) => (
                                <tr key={`${run.id}-${index}`} className="border-b last:border-b-0">
                                  <td className="py-2 pr-4">{index + 1}</td>
                                  <td className="py-2 pr-4">{item.place_name}</td>
                                  <td className="py-2 pr-4">¥{item.estimated_cost}</td>
                                  <td className="py-2 pr-4">{item.duration_minutes} 分钟</td>
                                  <td className="py-2 pr-4">
                                    {item.meta_json?.time_window
                                      ? `${item.meta_json.time_window.start}-${item.meta_json.time_window.end}`
                                      : "未指定"}
                                  </td>
                                  <td className="py-2 pr-4">{item.score}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Route className="size-4" /> 指标口径
                </CardTitle>
                <CardDescription>前端只展示后端返回的真实指标定义。</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2 md:grid-cols-2">
                {Object.entries(metricDefs).map(([key, value]) => (
                  <div key={key} className="rounded-md border p-3">
                    <p className="text-xs font-medium">{metricName(key)}</p>
                    <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{value}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </>
  )
}
