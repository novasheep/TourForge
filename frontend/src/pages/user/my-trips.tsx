import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { LayoutGrid, List, Loader2, MapPinned, Search, Send, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { TripCard } from "@/components/user/trip-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { createAmapMap, deleteItinerary, fetchMyItineraries, type Itinerary } from "@/lib/user-api"
import { confirmDialog } from "@/components/common/confirm-dialog"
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
import { cn } from "@/lib/utils"

const PAGE_SIZE = 6

export default function MyTripsPage() {
  const [items, setItems] = useState<Itinerary[]>([])
  const [loading, setLoading] = useState(true)
  const [keyword, setKeyword] = useState("")
  const [page, setPage] = useState(1)
  const [view, setView] = useState<"list" | "grid">(() => (localStorage.getItem("xj_trips_view") === "grid" ? "grid" : "list"))
  const [mapUrls, setMapUrls] = useState<Record<number, string>>({})
  const [mapLoadingId, setMapLoadingId] = useState<number | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Itinerary | null>(null)
  const [deleting, setDeleting] = useState(false)

  async function removeTrip(it: Itinerary) {
    setDeleting(true)
    try {
      await deleteItinerary(it.id)
      setItems((prev) => prev.filter((x) => x.id !== it.id))
      setConfirmDelete(null)
      toast.success("已删除行程")
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "删除失败")
    } finally {
      setDeleting(false)
    }
  }

  useEffect(() => {
    fetchMyItineraries()
      .then((rows) => {
        setItems(rows)
        setMapUrls(Object.fromEntries(rows.filter((r) => r.map_url).map((r) => [r.id, r.map_url as string])))
      })
      .finally(() => setLoading(false))
  }, [])

  const filtered = useMemo(() => {
    const kw = keyword.trim()
    if (!kw) return items
    return items.filter((it) => {
      const dest = String((it.request_json as any)?.destination || "")
      return it.title.includes(kw) || dest.includes(kw)
    })
  }, [items, keyword])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  useEffect(() => {
    if (page > totalPages) setPage(1)
  }, [page, totalPages])
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  function switchView(next: "list" | "grid") {
    setView(next)
    localStorage.setItem("xj_trips_view", next)
  }

  async function generateMap(it: Itinerary) {
    const hasMap = !!(it.map_url || mapUrls[it.id])
    {
      const ok = await confirmDialog({
        title: hasMap ? "重新生成地图" : "确认行程并生成地图",
        description: hasMap ? "重新生成会替换该行程现有的专属地图链接，确认继续？" : "请确认行程点位及顺序，确认后将生成正式专属地图。",
      })
      if (!ok) return
    }
    setMapLoadingId(it.id)
    try {
      const res = await createAmapMap(it.id)
      setMapUrls((prev) => ({ ...prev, [it.id]: res.map_url }))
      toast.success("专属地图已生成")
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "地图生成失败，请稍后重试")
    } finally {
      setMapLoadingId(null)
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">我的行程</h1>
          <p className="text-muted-foreground mt-1 text-sm">共 {filtered.length} 条行程</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link to="/app/shares">
              <Send className="size-4" /> 我的分享
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/app/trips/trash">
              <Trash2 className="size-4" /> 回收站
            </Link>
          </Button>
          <div className="flex items-center rounded-md border p-0.5">
            <button
              type="button"
              aria-label="列表视图"
              onClick={() => switchView("list")}
              className={cn("grid size-8 place-items-center rounded-sm", view === "list" ? "space-soft space-text" : "text-muted-foreground hover:bg-muted")}
            >
              <List className="size-4" />
            </button>
            <button
              type="button"
              aria-label="网格视图"
              onClick={() => switchView("grid")}
              className={cn("grid size-8 place-items-center rounded-sm", view === "grid" ? "space-soft space-text" : "text-muted-foreground hover:bg-muted")}
            >
              <LayoutGrid className="size-4" />
            </button>
          </div>
          <Button asChild className="space-btn">
            <a href="/app/ai">继续规划</a>
          </Button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          className="space-input pl-9"
          placeholder="搜索行程标题或目的地…"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value)
            setPage(1)
          }}
        />
      </div>

      {loading ? (
        <Card>
          <CardContent className="text-muted-foreground flex items-center gap-2 py-10 text-sm">
            <Loader2 className="size-4 animate-spin" /> 正在加载行程…
          </CardContent>
        </Card>
      ) : pageItems.length > 0 ? (
        <div className={cn(view === "grid" ? "grid gap-5 md:grid-cols-2" : "grid gap-5")}>
          {pageItems.map((item) => (
            <TripCard
              key={item.id}
              itinerary={item}
              mapUrl={mapUrls[item.id]}
              mapLoading={mapLoadingId === item.id}
              compact={view === "grid"}
              onGenerateMap={() => generateMap(item)}
              onDelete={() => setConfirmDelete(item)}
            />
          ))}
        </div>
      ) : (
        <Card className="rounded-2xl">
          <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
            <MapPinned className="text-muted-foreground size-6" />
            <p className="font-medium">{keyword.trim() ? "没有匹配的行程" : "暂无行程"}</p>
            <p className="text-muted-foreground max-w-sm text-sm">
              {keyword.trim() ? "换个关键词试试，或清空搜索。" : "先在 AI 旅伴里生成一份攻略，系统会把结构化行程保存到这里。"}
            </p>
            {!keyword.trim() && (
              <Button asChild className="space-btn mt-2">
                <a href="/app/ai">去生成行程</a>
              </Button>
            )}
          </CardContent>
        </Card>
      )}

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
              className={cn(
                "grid size-8 place-items-center rounded-md text-sm",
                n === page ? "space-btn font-medium" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {n}
            </button>
          ))}
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            下一页
          </Button>
        </div>
      )}

      <AlertDialog open={confirmDelete !== null} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>删除这条行程？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后不可恢复，该行程的结构化点位与地图链接也会一并移除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-white"
              disabled={deleting}
              onClick={() => confirmDelete && removeTrip(confirmDelete)}
            >
              {deleting ? "删除中…" : "确认删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
