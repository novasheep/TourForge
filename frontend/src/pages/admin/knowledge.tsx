import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { Plus, RefreshCw, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MarkdownEditor } from "@/components/common/markdown-editor"
import { api } from "@/lib/api"
import { KnowledgeAdmission } from "@/components/admin/knowledge-admission"
import { useSiteConfig } from "@/lib/site-config"
import { REVIEW_STATUS } from "@/lib/dict"
import { cn } from "@/lib/utils"

interface Doc {
  id: number
  village_id: number
  village_name?: string
  title: string
  content: string
  source_url: string
  review_status: string
}

interface VillageOption {
  id: number
  name: string
}

export default function AdminKnowledge() {
  const qc = useQueryClient()
  const site = useSiteConfig()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<any>({ id: 0, village_id: 0, title: "", content: "", source_url: "", review_status: "pending" })
  const [aiBusy, setAiBusy] = useState(false)

  const { data = [], isLoading } = useQuery({
    queryKey: ["admin", "culture-docs"],
    queryFn: async () => (await api.get("/admin/culture-documents")).data as Doc[],
  })

  const { data: villages = [] } = useQuery({
    queryKey: ["admin", "village-options"],
    queryFn: async () => (await api.get("/villages/search")).data as VillageOption[],
  })

  const { data: difyStatus } = useQuery({
    queryKey: ["dify-status"],
    queryFn: async () => (await api.get("/integrations/dify/status")).data,
  })

  const save = useMutation({
    mutationFn: async (payload: any) =>
      payload.id ? api.patch(`/admin/culture-documents/${payload.id}`, payload) : api.post("/admin/culture-documents", payload),
    onSuccess: () => {
      toast.success("已保存")
      setOpen(false)
      qc.invalidateQueries({ queryKey: ["admin", "culture-docs"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const approve = useMutation({
    mutationFn: async (id: number) => api.patch(`/admin/culture-documents/${id}`, { review_status: "approved" }),
    onSuccess: () => {
      toast.success("已审核通过")
      qc.invalidateQueries({ queryKey: ["admin", "culture-docs"] })
    },
  })

  async function aiWrite() {
    if (!form.village_id) {
      toast.error("请先选择关联村落")
      return
    }
    setAiBusy(true)
    try {
      const { data: draft } = await api.post<{ title: string; content: string }>("/admin/culture-documents/ai-draft", {
        village_id: form.village_id,
        hint: form.title ? `主题方向：${form.title}` : "",
      })
      setForm((f: any) => ({ ...f, title: draft.title, content: draft.content }))
      toast.success("已用 AI 生成标题与内容草稿")
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "AI 生成失败")
    } finally {
      setAiBusy(false)
    }
  }

  const columns: ColumnDef<Doc>[] = [
    { accessorKey: "title", header: "文档标题", cell: ({ row }) => <span className="font-medium">{row.original.title}</span> },
    { accessorKey: "village_id", header: "关联村落", cell: ({ row }) => row.original.village_name || villages.find((v) => v.id === row.original.village_id)?.name || "—" },
    {
      accessorKey: "review_status",
      header: "审核状态",
      cell: ({ row }) => (
        <Badge variant={row.original.review_status === "approved" || row.original.review_status === "reviewed" ? "success" : "warning"}>
          {REVIEW_STATUS[row.original.review_status] || row.original.review_status || "未知"}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => { setForm({ ...row.original }); setOpen(true) }}>编辑</Button>
          <Button variant="ghost" size="sm" onClick={() => approve.mutate(row.original.id)}>通过</Button>
        </div>
      ),
    },
  ]

  return (
    <>
      <SiteHeader title="文化知识库" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">文化知识库</h2>
            {/*<p className="text-muted-foreground text-sm">
              Dify 集成：{difyStatus?.enabled ? "已启用" : "未配置"} · 知识库 {difyStatus?.knowledge_configured ? "已配置" : "未配置"}
            </p>*/}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={async () => { try { const { data } = await api.post("/admin/knowledge/sync"); toast[data.failed.length ? "error" : "success"](`已提交 ${data.synced.length} 篇，失败 ${data.failed.length} 篇；索引状态以 Dify 为准`) } catch (e: any) { toast.error(e?.response?.data?.detail || "同步失败") } }}>
              <RefreshCw /> 同步到文档知识库
            </Button>
            <Button onClick={() => { setForm({ id: 0, village_id: villages[0]?.id || 0, title: "", content: "", source_url: "", review_status: "pending" }); setOpen(true) }}>
              <Plus /> 新建文档
            </Button>
          </div>
        </div>
        <KnowledgeAdmission />
        <DataTable columns={columns} data={data} filterColumn="title" filterPlaceholder="搜索文档…" emptyText={isLoading ? "加载中…" : "暂无文化文档"} />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "编辑文档" : "新建文化文档"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">关联村落</span>
              <select
                className="border-input h-9 rounded-md border bg-transparent px-3 text-sm"
                value={form.village_id || ""}
                onChange={(e) => setForm((f: any) => ({ ...f, village_id: Number(e.target.value) }))}
              >
                <option value="">请选择村落</option>
                {villages.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5">
              <span className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                文档标题
                {site.ai_knowledge_write_enabled !== false && (
                  <button
                    type="button"
                    onClick={aiWrite}
                    disabled={aiBusy}
                    className="text-primary inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs hover:bg-primary/5 disabled:opacity-60"
                  >
                    <Sparkles className={cn("size-3.5", aiBusy && "animate-spin")} /> {aiBusy ? "生成中…" : "AI 帮我写"}
                  </button>
                )}
              </span>
              <Input placeholder="文档标题" value={form.title} onChange={(e) => setForm((f: any) => ({ ...f, title: e.target.value }))} />
            </label>
            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">来源链接</span>
              <Input placeholder="来源链接" value={form.source_url} onChange={(e) => setForm((f: any) => ({ ...f, source_url: e.target.value }))} />
            </label>
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">文化内容（支持 Markdown）</span>
              <MarkdownEditor value={form.content} onChange={(v) => setForm((f: any) => ({ ...f, content: v }))} height="320px" placeholder="文化内容，支持 Markdown" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button disabled={save.isPending || !form.title.trim() || !form.village_id} onClick={() => save.mutate(form)}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
