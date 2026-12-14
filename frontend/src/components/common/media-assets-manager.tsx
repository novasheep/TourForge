import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Eye, ImageOff, LayoutGrid, List, Loader2, Trash2, Upload, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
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
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

interface Asset {
  id: number
  url: string
  filename: string
  content_type: string
  size_bytes: number
  created_at: string
}

const PAGE_SIZE = 24

function formatSize(bytes: number) {
  if (!bytes) return "—"
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/**
 * 资源管理：浏览/预览/删除自己上传到 MinIO 的图片。
 * 用户端与管理端共用，scope 仅用于上传归类。支持列表 / 网格切换与分页。
 */
export function MediaAssetsManager({ scope = "user" }: { scope?: "user" | "admin" | "merchant" }) {
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [view, setView] = useState<"grid" | "list">("grid")
  const [preview, setPreview] = useState<Asset | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Asset | null>(null)
  const [uploading, setUploading] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ["media-assets", scope, page],
    queryFn: async () => (await api.get("/uploads/assets", { params: { page, page_size: PAGE_SIZE } })).data as { total: number; items: Asset[] },
  })
  const items = data?.items || []
  const total = data?.total || 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const remove = useMutation({
    mutationFn: async (id: number) => api.delete(`/uploads/assets/${id}`),
    onSuccess: () => {
      toast.success("已删除")
      setConfirmDelete(null)
      qc.invalidateQueries({ queryKey: ["media-assets", scope] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "删除失败"),
  })

  async function upload(files: FileList | null) {
    if (!files?.length) return
    setUploading(true)
    try {
      for (const file of Array.from(files)) {
        const form = new FormData()
        form.append("file", file)
        await api.post("/uploads", form, { params: { scope }, headers: { "Content-Type": "multipart/form-data" } })
      }
      toast.success("已上传")
      qc.invalidateQueries({ queryKey: ["media-assets", scope] })
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "上传失败")
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">共 {total} 个资源 · 存于对象存储（MinIO）</p>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border p-0.5">
            <button type="button" aria-label="网格视图" onClick={() => setView("grid")} className={cn("grid size-8 place-items-center rounded-sm", view === "grid" ? "space-soft space-text" : "text-muted-foreground hover:bg-muted")}>
              <LayoutGrid className="size-4" />
            </button>
            <button type="button" aria-label="列表视图" onClick={() => setView("list")} className={cn("grid size-8 place-items-center rounded-sm", view === "list" ? "space-soft space-text" : "text-muted-foreground hover:bg-muted")}>
              <List className="size-4" />
            </button>
          </div>
          <label className="space-btn inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium">
            {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
            上传图片
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = "" }} />
          </label>
        </div>
      </div>

      {isLoading ? (
        <Card><CardContent className="text-muted-foreground py-10 text-center text-sm">加载中…</CardContent></Card>
      ) : items.length === 0 ? (
        <Card className="rounded-2xl">
          <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
            <ImageOff className="text-muted-foreground size-6" />
            <p className="font-medium">还没有上传任何资源</p>
            <p className="text-muted-foreground text-sm">点击「上传图片」，或在编辑内容时上传的图片都会出现在这里。</p>
          </CardContent>
        </Card>
      ) : view === "grid" ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {items.map((a) => (
            <div key={a.id} className="group relative overflow-hidden rounded-xl border">
              <img src={a.url} alt={a.filename} loading="lazy" className="aspect-square w-full object-cover" />
              <div className="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                <button type="button" aria-label="预览" onClick={() => setPreview(a)} className="grid size-8 place-items-center rounded-md bg-white/90 text-foreground hover:bg-white">
                  <Eye className="size-4" />
                </button>
                <button type="button" aria-label="删除" onClick={() => setConfirmDelete(a)} className="grid size-8 place-items-center rounded-md bg-white/90 text-destructive hover:bg-white">
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="divide-y">
              {items.map((a) => (
                <div key={a.id} className="flex items-center gap-3 p-3">
                  <img src={a.url} alt={a.filename} loading="lazy" className="size-12 shrink-0 rounded-lg border object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{a.filename}</p>
                    <p className="text-muted-foreground text-xs">{formatSize(a.size_bytes)} · {(a.created_at || "").slice(0, 10)}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setPreview(a)}><Eye className="size-4" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(a)}><Trash2 className="size-4 text-destructive" /></Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-1.5">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</Button>
          <span className="text-muted-foreground px-2 text-sm">{page} / {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>下一页</Button>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setPreview(null)}>
          <div className="relative max-h-[88vh] max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <img src={preview.url} alt={preview.filename} className="max-h-[80vh] w-auto rounded-xl object-contain" />
            <button type="button" aria-label="关闭预览" onClick={() => setPreview(null)} className="absolute -top-3 -right-3 grid size-8 place-items-center rounded-full bg-white text-foreground shadow">
              <X className="size-4" />
            </button>
            <p className="mt-2 text-center text-sm text-white/90">{preview.filename}</p>
          </div>
        </div>
      )}

      <AlertDialog open={confirmDelete !== null} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>删除这个资源？</AlertDialogTitle>
            <AlertDialogDescription>删除后将从对象存储中移除，已引用该图片的内容可能无法显示，且不可恢复。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90 text-white" disabled={remove.isPending} onClick={() => confirmDelete && remove.mutate(confirmDelete.id)}>
              {remove.isPending ? "删除中…" : "确认删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
