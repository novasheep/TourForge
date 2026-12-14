import { useCallback, useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  addEdge,
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import {
  BookOpen,
  Bot,
  CheckCircle2,
  FileCode2,
  Flag,
  GitBranch,
  Play,
  Plus,
  Rocket,
  Save,
  Trash2,
  Workflow,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { SiteHeader } from "@/components/admin/site-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { confirmDialog } from "@/components/common/confirm-dialog"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

interface WorkflowSummary {
  id: number
  slug: string
  name: string
  description: string
  category: string
  status: string
  version: number
  is_system: boolean
  node_count: number
}

interface WorkflowDetail extends WorkflowSummary {
  graph_json: { nodes: Node[]; edges: Edge[] }
}

interface RunResult {
  status: string
  outputs: Record<string, any>
  traces: { node_id: string; node_type: string; title: string; status: string; duration_ms: number; output_preview?: string; error?: string }[]
  total_ms: number
  error?: string | null
}

const NODE_META: Record<string, { label: string; color: string; icon: any; outputs: { field: string; desc: string }[] }> = {
  start: {
    label: "开始",
    color: "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: Play,
    outputs: [
      { field: "query", desc: "用户输入问题" },
      { field: "user_location", desc: "用户当前位置" },
      { field: "itinerary_summary", desc: "已核验行程摘要" },
      { field: "message", desc: "原始消息" },
    ],
  },
  knowledge: {
    label: "知识检索",
    color: "border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    icon: BookOpen,
    outputs: [
      { field: "context", desc: "召回知识正文" },
      { field: "count", desc: "命中条数" },
    ],
  },
  llm: {
    label: "LLM 大模型",
    color: "border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300",
    icon: Bot,
    outputs: [
      { field: "text", desc: "模型生成文本" },
      { field: "reasoning", desc: "思考过程" },
    ],
  },
  condition: {
    label: "条件分支",
    color: "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    icon: GitBranch,
    outputs: [{ field: "result", desc: "条件布尔结果" }],
  },
  template: {
    label: "模板转换",
    color: "border-cyan-500/50 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
    icon: FileCode2,
    outputs: [{ field: "text", desc: "转换后文本" }],
  },
  end: {
    label: "结束",
    color: "border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    icon: Flag,
    outputs: [],
  },
}

function toDisplayTemplate(raw: string, nodes: Node[]): string {
  return (raw || "").replace(/\{\{\s*([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]+)\s*\}\}/g, (_, nid, field) => {
    const n = nodes.find((x) => x.id === nid)
    const label = n ? String((n.data as any)?.label || NODE_META[String(n.type || "")]?.label || nid) : nid
    return `「${label} / ${field}」`
  })
}

function toRawTemplate(display: string, nodes: Node[]): string {
  return (display || "").replace(/「([^「」/]+)\s*\/\s*([a-zA-Z0-9_-]+)」/g, (full, label, field) => {
    const trimmed = String(label).trim()
    const n = nodes.find((x) => {
      const l = String((x.data as any)?.label || NODE_META[String(x.type || "")]?.label || x.id)
      return l === trimmed || x.id === trimmed
    })
    return n ? `{{${n.id}.${field}}}` : full
  })
}

function VariablePicker({
  nodes,
  currentId,
  value,
  onSelect,
}: {
  nodes: Node[]
  currentId: string
  value: string
  onSelect: (token: string) => void
}) {
  const options: { nodeLabel: string; nodeId: string; field: string; desc: string; token: string }[] = []
  nodes.forEach((n) => {
    if (n.id === currentId) return
    const ntype = String(n.type || (n.data as any)?.nodeType || "")
    const meta = NODE_META[ntype]
    if (!meta || !meta.outputs.length) return
    const nodeLabel = String((n.data as any)?.label || meta.label)
    const customInputs = ntype === "start" && Array.isArray((n.data as any)?.inputs) ? ((n.data as any).inputs as string[]) : null
    const fields = customInputs ? customInputs.map((f) => ({ field: f, desc: "输入参数" })) : meta.outputs
    fields.forEach((o) => {
      options.push({
        nodeLabel,
        nodeId: n.id,
        field: o.field,
        desc: o.desc,
        token: `{{${n.id}.${o.field}}}`,
      })
    })
  })

  // Parse currently referenced variables into readable "节点名称 / 字段" badges
  const refs = Array.from(new Set((value || "").match(/\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/g) || []))
  const labelFor = (raw: string) => {
    const inner = raw.replace(/^\{\{\s*|\s*\}\}$/g, "")
    const [nid, field] = inner.split(".")
    const found = options.find((o) => o.nodeId === nid && o.field === field)
    if (found) return `${found.nodeLabel} / ${found.field}`
    const n = nodes.find((x) => x.id === nid)
    return n ? `${(n.data as any)?.label || nid} / ${field || ""}` : inner
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <select
          className="border-input bg-background text-primary h-7 w-full rounded-md border px-2 text-[11px] font-medium"
          value=""
          onChange={(e) => {
            if (e.target.value) onSelect(e.target.value)
          }}
        >
          <option value="">+ 选择并引用上游节点变量…</option>
          {options.map((o) => (
            <option key={o.token} value={o.token}>
              {o.nodeLabel} / {o.field}（{o.desc}）
            </option>
          ))}
        </select>
      </div>
      {refs.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {refs.map((r) => (
            <Badge key={r} variant="secondary" className="h-5 px-1.5 text-[10px] font-normal text-sky-700 dark:text-sky-300">
              {labelFor(r)}
            </Badge>
          ))}
        </div>
      )}
    </div>
  )
}

function StudioNode({ data, type, selected }: NodeProps) {
  const ntype = String(type || (data as any)?.nodeType || "llm")
  const meta = NODE_META[ntype] || NODE_META.llm
  const Icon = meta.icon
  const d = (data || {}) as Record<string, any>
  return (
    <div
      className={cn(
        "bg-card text-card-foreground min-w-[180px] max-w-[230px] rounded-xl border px-3 py-2.5 shadow-sm transition-all",
        selected ? "ring-primary border-primary ring-2" : "border-border hover:border-primary/50",
      )}
    >
      {ntype !== "start" && <Handle type="target" position={Position.Left} className="!bg-primary !size-2.5" />}
      <div className="flex items-center gap-2">
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg border", meta.color)}>
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold">{d.label || meta.label}</div>
          <div className="text-muted-foreground truncate text-[10px]">
            {ntype === "llm" ? `${d.provider || "deepseek"}${d.model ? ` · ${d.model}` : ""}` : meta.label}
          </div>
        </div>
      </div>
      {ntype === "condition" ? (
        <>
          <Handle id="true" type="source" position={Position.Right} style={{ top: "32%" }} className="!bg-emerald-500 !size-2.5" />
          <Handle id="false" type="source" position={Position.Right} style={{ top: "68%" }} className="!bg-rose-500 !size-2.5" />
        </>
      ) : ntype !== "end" ? (
        <Handle type="source" position={Position.Right} className="!bg-primary !size-2.5" />
      ) : null}
    </div>
  )
}

const nodeTypes = {
  start: StudioNode,
  knowledge: StudioNode,
  llm: StudioNode,
  condition: StudioNode,
  template: StudioNode,
  end: StudioNode,
}

export default function AdminWorkflows() {
  const qc = useQueryClient()
  const [activeId, setActiveId] = useState<number | null>(null)
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState("")
  const [newSlug, setNewSlug] = useState("")
  const [newDesc, setNewDesc] = useState("")
  const [runOpen, setRunOpen] = useState(false)
  const [runInputText, setRunInputText] = useState('{\n  "query": "推荐一个适合周末去的古村落"\n}')
  const [runResult, setRunResult] = useState<RunResult | null>(null)

  const { data: list = [] } = useQuery({
    queryKey: ["admin", "workflows"],
    queryFn: async () => (await api.get("/admin/workflows")).data as WorkflowSummary[],
  })

  useEffect(() => {
    if (!activeId && list.length > 0) setActiveId(list[0].id)
  }, [list, activeId])

  const { data: detail } = useQuery({
    queryKey: ["admin", "workflow", activeId],
    enabled: !!activeId,
    queryFn: async () => (await api.get(`/admin/workflows/${activeId}`)).data as WorkflowDetail,
  })

  useEffect(() => {
    if (!detail) return
    setNodes((detail.graph_json?.nodes || []).map((n) => ({ ...n, type: n.type || (n.data as any)?.nodeType || "llm" })))
    setEdges(detail.graph_json?.edges || [])
    setSelectedNodeId(null)
    setRunResult(null)
  }, [detail, setNodes, setEdges])

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges],
  )

  const saveDraft = useMutation({
    mutationFn: async () =>
      (await api.put(`/admin/workflows/${activeId}`, { graph_json: { nodes, edges } })).data as WorkflowDetail,
    onSuccess: () => {
      toast.success("工作流草稿已保存")
      qc.invalidateQueries({ queryKey: ["admin", "workflows"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const publish = useMutation({
    mutationFn: async () => {
      await api.put(`/admin/workflows/${activeId}`, { graph_json: { nodes, edges } })
      return (await api.post(`/admin/workflows/${activeId}/publish`)).data as WorkflowDetail
    },
    onSuccess: (res) => {
      toast.success(`已发布上线 (v${res.version})`)
      qc.invalidateQueries({ queryKey: ["admin", "workflows"] })
      qc.invalidateQueries({ queryKey: ["admin", "workflow", activeId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "发布失败"),
  })

  const createWf = useMutation({
    mutationFn: async () =>
      (await api.post("/admin/workflows", { name: newName, slug: newSlug, description: newDesc })).data as WorkflowDetail,
    onSuccess: (wf) => {
      toast.success("已创建工作流")
      setCreateOpen(false)
      setNewName("")
      setNewSlug("")
      setNewDesc("")
      qc.invalidateQueries({ queryKey: ["admin", "workflows"] })
      setActiveId(wf.id)
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "创建失败"),
  })

  const deleteWf = useMutation({
    mutationFn: async (id: number) => (await api.delete(`/admin/workflows/${id}`)).data,
    onSuccess: () => {
      toast.success("已删除工作流")
      setActiveId(null)
      qc.invalidateQueries({ queryKey: ["admin", "workflows"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "删除失败"),
  })

  const testRun = useMutation({
    mutationFn: async () => {
      let parsed: Record<string, any> = {}
      try {
        parsed = JSON.parse(runInputText || "{}")
      } catch {
        throw new Error("输入 JSON 格式不正确")
      }
      await api.put(`/admin/workflows/${activeId}`, { graph_json: { nodes, edges } })
      return (await api.post(`/admin/workflows/${activeId}/run`, { inputs: parsed, use_published: false }, { timeout: 120000 })).data as RunResult
    },
    onSuccess: (res) => {
      setRunResult(res)
      if (res.status === "succeeded") toast.success(`试运行完成 (${res.total_ms} ms)`)
      else toast.error(res.error || "试运行失败")
    },
    onError: (e: any) => toast.error(e?.message || e?.response?.data?.detail || "试运行失败"),
  })

  function addNode(ntype: string) {
    const id = `${ntype}_${Date.now().toString().slice(-4)}`
    const meta = NODE_META[ntype] || NODE_META.llm
    const defaults: Record<string, any> = { label: meta.label, nodeType: ntype }
    if (ntype === "knowledge") Object.assign(defaults, { query: "{{start.query}}", top_k: 4 })
    if (ntype === "llm") Object.assign(defaults, { provider: "deepseek", model: "", temperature: 0.7, max_tokens: 2048, system_prompt: "", user_prompt: "{{start.query}}" })
    if (ntype === "condition") Object.assign(defaults, { variable: "{{kb_1.context}}", operator: "not_empty", value: "" })
    if (ntype === "template") Object.assign(defaults, { template: "{{llm_1.text}}" })
    if (ntype === "end") Object.assign(defaults, { output_template: "{{llm_1.text}}" })
    const newNode: Node = {
      id,
      type: ntype,
      position: { x: 240 + (nodes.length % 4) * 60, y: 120 + (nodes.length % 3) * 70 },
      data: defaults,
    }
    setNodes((nds) => [...nds, newNode])
    setSelectedNodeId(id)
  }

  function updateSelectedData(patch: Record<string, any>) {
    if (!selectedNodeId) return
    setNodes((nds) => nds.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n)))
  }

  function removeSelectedNode() {
    if (!selectedNodeId) return
    setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId))
    setEdges((eds) => eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId))
    setSelectedNodeId(null)
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null
  const selectedData = (selectedNode?.data || {}) as Record<string, any>
  const selectedType = String(selectedNode?.type || selectedData.nodeType || "")

  return (
    <>
      <SiteHeader title="AI 工作流编排" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Workflow className="text-primary size-5" />
            <div>
              <h2 className="text-base font-semibold">{detail?.name || "AI 工作流画布"}</h2>
              <p className="text-muted-foreground text-xs">{detail?.description || "内置轻量级 DAG 工作流引擎，可视化编排 Prompt、知识检索与大模型节点，无需外部 Dify。"}</p>
            </div>
            {detail && (
              <Badge variant={detail.status === "published" ? "success" : "outline"} className="ml-2">
                {detail.status === "published" ? `已发布 v${detail.version}` : "草稿"}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1 size-3.5" /> 新建工作流
            </Button>
            <Button variant="outline" size="sm" disabled={!activeId} onClick={() => setRunOpen(true)}>
              <Play className="mr-1 size-3.5" /> 试运行
            </Button>
            <Button variant="outline" size="sm" disabled={!activeId || saveDraft.isPending} onClick={() => saveDraft.mutate()}>
              <Save className="mr-1 size-3.5" /> {saveDraft.isPending ? "保存中…" : "保存草稿"}
            </Button>
            <Button size="sm" disabled={!activeId || publish.isPending} onClick={() => publish.mutate()}>
              <Rocket className="mr-1 size-3.5" /> {publish.isPending ? "发布中…" : "发布上线"}
            </Button>
          </div>
        </div>

        {/* Main Studio Grid */}
        <div className="grid min-h-[640px] flex-1 gap-4 lg:grid-cols-[240px_1fr_300px]">
          {/* Left: Workflow list + Node palette */}
          <Card className="flex flex-col gap-4 p-3">
            <div>
              <div className="text-muted-foreground mb-2 text-xs font-medium">工作流列表</div>
              <div className="space-y-1.5">
                {list.map((wf) => (
                  <div
                    key={wf.id}
                    onClick={() => setActiveId(wf.id)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition-colors",
                      activeId === wf.id ? "border-primary/60 bg-primary/5 font-medium" : "hover:bg-muted/60 border-transparent",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{wf.name}</div>
                      <div className="text-muted-foreground truncate text-[10px]">{wf.slug} · v{wf.version}</div>
                    </div>
                    {!wf.is_system && (
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation()
                          const ok = await confirmDialog({ title: `删除工作流「${wf.name}」？`, confirmText: "删除", destructive: true })
                          if (ok) deleteWf.mutate(wf.id)
                        }}
                        className="text-muted-foreground hover:text-destructive ml-1 p-1"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t pt-3">
              <div className="text-muted-foreground mb-2 text-xs font-medium">添加节点到画布</div>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.entries(NODE_META).map(([key, meta]) => {
                  const Icon = meta.icon
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => addNode(key)}
                      className="hover:bg-muted flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors"
                    >
                      <Icon className="size-3.5 shrink-0" />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </Card>

          {/* Center: React Flow Canvas */}
          <Card className="relative overflow-hidden p-0">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, node) => setSelectedNodeId(node.id)}
              onPaneClick={() => setSelectedNodeId(null)}
              fitView
            >
              <Background gap={18} size={1} />
              <Controls />
              <MiniMap zoomable pannable />
            </ReactFlow>
          </Card>

          {/* Right: Node Inspector */}
          <Card className="flex flex-col gap-3 overflow-y-auto p-4">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="text-sm font-medium">{selectedNode ? "节点属性配置" : "画布说明"}</span>
              {selectedNode && selectedType !== "start" && (
                <Button variant="ghost" size="sm" className="text-destructive h-7 px-2 text-xs" onClick={removeSelectedNode}>
                  <Trash2 className="mr-1 size-3" /> 删除节点
                </Button>
              )}
            </div>

            {!selectedNode ? (
              <div className="text-muted-foreground space-y-2 text-xs leading-relaxed">
                <p>点击画布中的任意节点即可编辑其 Prompt、模型参数或变量引用。</p>
                <p>变量引用语法：<code className="bg-muted rounded px-1">{"{{start.query}}"}</code>、<code className="bg-muted rounded px-1">{"{{kb_1.context}}"}</code>、<code className="bg-muted rounded px-1">{"{{llm_1.text}}"}</code>。</p>
                <p>从节点右侧圆点拖拽到另一节点左侧圆点即可建立连线。</p>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label className="text-xs">节点 ID</Label>
                  <Input value={selectedNode.id} disabled className="h-8 font-mono text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">节点名称</Label>
                  <Input
                    value={selectedData.label || ""}
                    onChange={(e) => updateSelectedData({ label: e.target.value })}
                    className="h-8 text-xs"
                  />
                </div>

                {selectedType === "knowledge" && (
                  <>
                    <div className="space-y-1.5">
                      <Label className="text-xs">检索查询变量</Label>
                      <VariablePicker
                        nodes={nodes}
                        currentId={selectedNode.id}
                        value={selectedData.query || ""}
                        onSelect={(tok) => updateSelectedData({ query: tok })}
                      />
                      <Input
                        value={toDisplayTemplate(selectedData.query || "{{start.query}}", nodes)}
                        onChange={(e) => updateSelectedData({ query: toRawTemplate(e.target.value, nodes) })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Top-K 召回条数</Label>
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        value={selectedData.top_k ?? 4}
                        onChange={(e) => updateSelectedData({ top_k: Number(e.target.value) })}
                        className="h-8 text-xs"
                      />
                    </div>
                  </>
                )}

                {selectedType === "llm" && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs">模型通道</Label>
                        <select
                          className="border-input bg-background h-8 w-full rounded-md border px-2 text-xs"
                          value={selectedData.provider || "deepseek"}
                          onChange={(e) => updateSelectedData({ provider: e.target.value })}
                        >
                          <option value="deepseek">DeepSeek / OpenAI</option>
                          <option value="spark">讯飞星火 Spark</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">温度 (Temperature)</Label>
                        <Input
                          type="number"
                          step="0.1"
                          min={0}
                          max={1.5}
                          value={selectedData.temperature ?? 0.7}
                          onChange={(e) => updateSelectedData({ temperature: Number(e.target.value) })}
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">自定义模型名（留空用全局默认）</Label>
                      <Input
                        value={selectedData.model || ""}
                        placeholder="如 deepseek-chat"
                        onChange={(e) => updateSelectedData({ model: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">System Prompt</Label>
                      <textarea
                        rows={4}
                        className="border-input bg-background w-full rounded-md border p-2 text-xs"
                        value={selectedData.system_prompt || ""}
                        onChange={(e) => updateSelectedData({ system_prompt: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">User Prompt（点击下拉框插入上游变量）</Label>
                      <VariablePicker
                        nodes={nodes}
                        currentId={selectedNode.id}
                        value={selectedData.user_prompt || ""}
                        onSelect={(tok) => updateSelectedData({ user_prompt: `${selectedData.user_prompt || ""}${selectedData.user_prompt ? "\n" : ""}${tok}` })}
                      />
                      <textarea
                        rows={5}
                        className="border-input bg-background w-full rounded-md border p-2 text-xs leading-relaxed"
                        value={toDisplayTemplate(selectedData.user_prompt || "", nodes)}
                        onChange={(e) => updateSelectedData({ user_prompt: toRawTemplate(e.target.value, nodes) })}
                      />
                    </div>
                  </>
                )}

                {selectedType === "condition" && (
                  <>
                    <div className="space-y-1.5">
                      <Label className="text-xs">判断变量</Label>
                      <VariablePicker
                        nodes={nodes}
                        currentId={selectedNode.id}
                        value={selectedData.variable || ""}
                        onSelect={(tok) => updateSelectedData({ variable: tok })}
                      />
                      <Input
                        value={toDisplayTemplate(selectedData.variable || "", nodes)}
                        onChange={(e) => updateSelectedData({ variable: toRawTemplate(e.target.value, nodes) })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">条件</Label>
                      <select
                        className="border-input bg-background h-8 w-full rounded-md border px-2 text-xs"
                        value={selectedData.operator || "not_empty"}
                        onChange={(e) => updateSelectedData({ operator: e.target.value })}
                      >
                        <option value="not_empty">非空</option>
                        <option value="contains">包含</option>
                        <option value="equals">等于</option>
                      </select>
                    </div>
                    {selectedData.operator !== "not_empty" && (
                      <div className="space-y-1">
                        <Label className="text-xs">比较值</Label>
                        <Input
                          value={selectedData.value || ""}
                          onChange={(e) => updateSelectedData({ value: e.target.value })}
                          className="h-8 text-xs"
                        />
                      </div>
                    )}
                  </>
                )}

                {selectedType === "template" && (
                  <div className="space-y-1">
                    <Label className="text-xs">模板内容</Label>
                    <textarea
                      rows={5}
                      className="border-input bg-background w-full rounded-md border p-2 font-mono text-xs"
                      value={selectedData.template || ""}
                      onChange={(e) => updateSelectedData({ template: e.target.value })}
                    />
                  </div>
                )}

                {selectedType === "end" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">输出变量</Label>
                    <VariablePicker
                      nodes={nodes}
                      currentId={selectedNode.id}
                      value={selectedData.output_template || ""}
                      onSelect={(tok) => updateSelectedData({ output_template: tok })}
                    />
                    <Input
                      value={toDisplayTemplate(selectedData.output_template || "{{llm_1.text}}", nodes)}
                      onChange={(e) => updateSelectedData({ output_template: toRawTemplate(e.target.value, nodes) })}
                      className="h-8 text-xs"
                    />
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建 AI 工作流</DialogTitle>
            <DialogDescription>创建一个可在画布中自由编排的轻量级工作流。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>名称</Label>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="例如：非遗文化摘要生成" />
            </div>
            <div className="space-y-1">
              <Label>唯一标识 (slug)</Label>
              <Input value={newSlug} onChange={(e) => setNewSlug(e.target.value)} placeholder="例如：heritage-summary" />
            </div>
            <div className="space-y-1">
              <Label>描述</Label>
              <Input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="简述该工作流的用途" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>取消</Button>
            <Button disabled={!newName.trim() || !newSlug.trim() || createWf.isPending} onClick={() => createWf.mutate()}>
              {createWf.isPending ? "创建中…" : "创建"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Test Run Dialog */}
      <Dialog open={runOpen} onOpenChange={setRunOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>试运行：{detail?.name}</DialogTitle>
            <DialogDescription>传入 JSON 输入参数，实时查看每个节点的执行耗时与最终输出。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">输入参数 (JSON)</Label>
              <textarea
                rows={4}
                className="border-input bg-background w-full rounded-md border p-2 font-mono text-xs"
                value={runInputText}
                onChange={(e) => setRunInputText(e.target.value)}
              />
            </div>

            {runResult && (
              <div className="space-y-3 rounded-lg border p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium">
                    {runResult.status === "succeeded" ? (
                      <CheckCircle2 className="size-4 text-emerald-500" />
                    ) : (
                      <XCircle className="size-4 text-rose-500" />
                    )}
                    执行结果：{runResult.status === "succeeded" ? "成功" : "失败"}
                  </span>
                  <span className="text-muted-foreground">总耗时 {runResult.total_ms} ms</span>
                </div>
                <div className="space-y-1">
                  {runResult.traces.map((t, i) => (
                    <div key={i} className="bg-muted/50 flex items-center justify-between rounded px-2.5 py-1.5 text-xs">
                      <span>
                        <Badge variant="outline" className="mr-1.5 text-[10px]">{t.node_type}</Badge>
                        {t.title}
                      </span>
                      <span className="text-muted-foreground">{t.duration_ms} ms</span>
                    </div>
                  ))}
                </div>
                {runResult.outputs?.text && (
                  <div className="space-y-1">
                    <Label className="text-xs">最终输出</Label>
                    <pre className="bg-muted max-h-56 overflow-auto whitespace-pre-wrap rounded-md p-2.5 text-xs">
                      {runResult.outputs.text}
                    </pre>
                  </div>
                )}
                {runResult.error && (
                  <p className="text-destructive text-xs">{runResult.error}</p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRunOpen(false)}>关闭</Button>
            <Button disabled={testRun.isPending} onClick={() => testRun.mutate()}>
              <Play className="mr-1 size-3.5" /> {testRun.isPending ? "执行中…" : "开始运行"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
