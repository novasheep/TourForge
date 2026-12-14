import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { confirmDialog } from "@/components/common/confirm-dialog"

type Candidates = { villages: { id: number; name: string }[]; posts: { id: number; title: string; knowledge_consent: boolean }[] }

export function KnowledgeAdmission() {
  const qc = useQueryClient()
  const [mode, setMode] = useState("manual")
  const [kind, setKind] = useState("village")
  const [sourceId, setSourceId] = useState(0)
  const [villageId, setVillageId] = useState(0)
  const [suggestion, setSuggestion] = useState("")
  const [busy, setBusy] = useState(false)
  const { data } = useQuery({ queryKey: ["admin", "knowledge-candidates"], queryFn: async () => (await api.get<Candidates>("/admin/knowledge/candidates")).data })
  const options = kind === "village" ? data?.villages.map(v => ({ id: v.id, name: v.name, disabled: false })) : data?.posts.map(p => ({ id: p.id, name: `${p.title}${p.knowledge_consent ? "" : "（未授权）"}`, disabled: !p.knowledge_consent }))
  const payload = { source_type: kind, source_id: sourceId, village_id: kind === "village" ? sourceId : villageId }
  const { data: preview } = useQuery({ queryKey: ["admin", "knowledge-preview", kind, sourceId, payload.village_id], enabled: !!sourceId && !!payload.village_id, retry: false, queryFn: async () => (await api.post<{title: string; content: string; source_url: string}>("/admin/knowledge/preview", payload)).data })
  async function execute(action: "suggest" | "admit") {
    if (action === "admit" && !await confirmDialog({ title: "确认加入知识参考", description: "请先核对内容、来源及目的地。确认后作为旅行参考，不替代用户需求或实时核验；Dify 同步需另行执行。" })) return
    setBusy(true)
    try {
      const { data } = await api.post(`/admin/knowledge/${action}`, { ...payload, confirm: action === "admit" }, { timeout: 120000 })
      if (action === "suggest") setSuggestion(data.suggestion)
      else { toast.success("已由人工确认加入参考库"); qc.invalidateQueries({ queryKey: ["admin", "culture-docs"] }) }
    } catch (e: any) { toast.error(e?.response?.data?.detail || "操作失败") }
    finally { setBusy(false) }
  }
  return <section className="rounded-xl border p-4">
    <h3 className="font-semibold">参考内容入库</h3>
    {/*<p className="mt-1 text-sm text-muted-foreground">默认人工筛选。AI 仅提供质量建议，入库始终需要管理员确认；社区内容须作者单独授权。</p>*/}
    <div className="mt-3 flex flex-wrap gap-2">
      <select disabled={busy} aria-label="筛选方式" className="rounded-md border p-2 text-sm" value={mode} onChange={e => { setMode(e.target.value); setSuggestion("") }}><option value="manual">人工筛选</option><option value="agent">AI 辅助评估</option></select>
      <select disabled={busy} aria-label="参考来源类型" className="rounded-md border p-2 text-sm" value={kind} onChange={e => { setKind(e.target.value); setSourceId(0); setSuggestion("") }}><option value="village">收录村落资料</option><option value="community">社区优质攻略</option></select>
      <select disabled={busy} aria-label="选择参考内容" className="min-w-0 max-w-full rounded-md border p-2 text-sm" value={sourceId} onChange={e => { setSourceId(Number(e.target.value)); setSuggestion("") }}><option value={0}>请选择内容</option>{options?.map(o => <option key={o.id} value={o.id} disabled={o.disabled}>{o.name}</option>)}</select>
      {kind === "community" && <select disabled={busy} aria-label="关联目的地" className="rounded-md border p-2 text-sm" value={villageId} onChange={e => { setVillageId(Number(e.target.value)); setSuggestion("") }}><option value={0}>选择关联村落</option>{data?.villages.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}
      {mode === "agent" && <Button variant="outline" disabled={busy || !sourceId || !payload.village_id} onClick={() => execute("suggest")}>{busy ? "评估中…" : "获取 AI 建议"}</Button>}
      <Button disabled={busy || !sourceId || !payload.village_id} onClick={() => execute("admit")}>人工确认入库</Button>
    </div>
    {preview && <details className="mt-3 rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">核对原文与来源：{preview.title}</summary><p className="mt-2 break-all text-xs text-muted-foreground">{preview.source_url}</p><div className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap text-sm leading-7">{preview.content}</div></details>}
    {suggestion && <div className="mt-3 whitespace-pre-wrap rounded-lg bg-muted p-4 text-sm leading-7">{suggestion}<p className="mt-2 font-medium">以上仅为建议，尚未入库。</p></div>}
  </section>
}
