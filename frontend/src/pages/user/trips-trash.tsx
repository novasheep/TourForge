import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowLeft, Loader2, RotateCcw, Search, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { clearTrashItineraries, fetchTrashItineraries, purgeItinerary, restoreItinerary, type Itinerary } from "@/lib/user-api"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 10

function destinationOf(it: Itinerary) {
  return String(it.request_json?.destination || it.title || "未命名目的地")
}

/** 行程回收站：可搜索、分页、多选、恢复、彻底删除、一键清空（90 天后自动清除）。 */
export default function TripsTrashPage() {
  const [items, setItems] = useState<Itinerary[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [keyword, setKeyword] = useState("")
  const [submitted, setSubmitted] = useState("")
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<{ type: "purge" | "clear"; ids: number[] } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchTrashItineraries({ page, page_size: PAGE_SIZE, keyword: submitted })
      setItems(res.items || [])
      setTotal(res.total || 0)
      setSelected(new Set())
    } catch {
      toast.error("回收站加载失败")
    } finally {
      setLoading(false)
    }
  }, [page, submitted])

  useEffect(() => {
    load()
  }, [load])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const allChecked = items.length > 0 && items.every((it) => selected.has(it.id))
  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(items.map((it) => it.id)))
  }
  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function doRestore(ids: number[]) {
    setBusy(true)
    try {
      await Promise.all(ids.map((id) => restoreItinerary(id)))
      toast.success(`已恢复 ${ids.length} 条行程`)
      await load()
    } catch {
      toast.error("恢复失败")
    } finally {
      setBusy(false)
    }
  }

  async function doPurge() {
    if (!confirm) return
    setBusy(true)
    try {
      if (confirm.type === "clear") {
        const res = await clearTrashItineraries()
        toast.success(`已清空回收站（${res.cleared} 条）`)
      } else {
        await Promise.all(confirm.ids.map((id) => purgeItinerary(id)))
        toast.success(`已彻底删除 ${confirm.ids.length} 条`)
      }
      setConfirm(null)
      setPage(1)
      await load()
    } catch {
      toast.error("操作失败")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/app/trips" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm">
            <ArrowLeft className="size-4" /> 返回我的行程
          </Link>
          <h1 className="mt-2 text-2xl font-semibold">行程回收站</h1>
          <p className="text-muted-foreground mt-1 text-sm">删除的行程会先放到这里，可恢复或彻底删除；超过 90 天将自动清除。</p>
        </div>
        {total > 0 && (
          <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setConfirm({ type: "clear", ids: [] })} disabled={busy}>
            <Trash2 className="size-4" /> 一键清空
          </Button>
        )}
      </div>

      <form
        className="relative max-w-sm"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setSubmitted(keyword)
        }}
      >
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input className="space-input pl-9" placeholder="搜索回收站中的行程…（回车搜索）" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
      </form>

      {loading ? (
        <Card>
          <CardContent className="text-muted-foreground flex items-center gap-2 py-10 text-sm">
            <Loader2 className="size-4 animate-spin" /> 正在加载…
          </CardContent>
        </Card>
      ) : total === 0 ? (
        <Card className="rounded-2xl">
          <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
            <Trash2 className="text-muted-foreground size-6" />
            <p className="font-medium">回收站是空的</p>
            <p className="text-muted-foreground text-sm">删除的行程会出现在这里。</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4" checked={allChecked} onChange={toggleAll} />
              全选
            </label>
            <span className="text-muted-foreground text-xs">已选 {selected.size} 项 · 共 {total} 条</span>
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" disabled={selected.size === 0 || busy} onClick={() => doRestore([...selected])}>
                <RotateCcw className="size-3.5" /> 恢复
              </Button>
              <Button size="sm" variant="outline" className="text-destructive" disabled={selected.size === 0 || busy} onClick={() => setConfirm({ type: "purge", ids: [...selected] })}>
                <Trash2 className="size-3.5" /> 彻底删除
              </Button>
            </div>
          </div>

          <ul className="grid gap-2">
            {items.map((it) => (
              <li key={it.id} className={cn("flex items-center gap-3 rounded-xl border bg-card px-3.5 py-3", selected.has(it.id) && "border-[var(--space-accent)]/50")}>
                <input type="checkbox" className="size-4 shrink-0" checked={selected.has(it.id)} onChange={() => toggle(it.id)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{it.title}</p>
                  <p className="text-muted-foreground mt-0.5 text-xs">{destinationOf(it)} · {it.items.length} 个点位</p>
                </div>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => doRestore([it.id])}>
                  <RotateCcw className="size-3.5" /> 恢复
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => setConfirm({ type: "purge", ids: [it.id] })}>
                  <Trash2 className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-1.5 pt-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                上一页
              </Button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  className={cn("grid size-8 place-items-center rounded-md text-sm", n === page ? "space-btn font-medium" : "text-muted-foreground hover:bg-muted")}
                >
                  {n}
                </button>
              ))}
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                下一页
              </Button>
            </div>
          )}
        </>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.type === "clear" ? "清空回收站？" : "彻底删除？"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.type === "clear" ? "回收站内所有行程将被永久删除，无法恢复。" : "该行程将被永久删除，无法恢复。"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90 text-white" disabled={busy} onClick={doPurge}>
              {busy ? "处理中…" : "确认删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
