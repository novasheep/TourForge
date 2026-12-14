import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Eye, Heart, MessageSquare, Pencil, Send, Star, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { SmartImage } from "@/components/portal/smart-image"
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
import { deleteCommunityPost, fetchMyCommunityPosts, updateCommunityPost, type CommunityPost } from "@/lib/community"
import { cn } from "@/lib/utils"

const STATUS_META: Record<string, { label: string; cls: string }> = {
  published: { label: "已发布", cls: "bg-[var(--space-accent-soft)] space-text" },
  draft: { label: "草稿", cls: "bg-muted text-muted-foreground" },
  withdrawn: { label: "已撤回", cls: "bg-amber-100 text-amber-700" },
}

/** 我的分享：管理已发布到社区的行程攻略（编辑 / 撤回 / 重新发布 / 删除）。 */
export default function MySharesPage() {
  const [items, setItems] = useState<CommunityPost[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<CommunityPost | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    fetchMyCommunityPosts()
      .then(setItems)
      .catch(() => toast.error("加载失败，请稍后重试"))
      .finally(() => setLoading(false))
  }, [])

  const stats = useMemo(() => {
    const published = items.filter((p) => p.status === "published")
    return {
      total: items.length,
      published: published.length,
      likes: published.reduce((sum, p) => sum + (p.like_count || 0), 0),
      collects: published.reduce((sum, p) => sum + (p.collect_count || 0), 0),
    }
  }, [items])

  async function setStatus(post: CommunityPost, status: "published" | "withdrawn") {
    setBusyId(post.id)
    try {
      const updated = await updateCommunityPost(post.id, { status })
      setItems((prev) => prev.map((p) => (p.id === post.id ? { ...p, status: updated.status || status } : p)))
      toast.success(status === "published" ? "已重新发布" : "已撤回，仅自己可见")
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "操作失败")
    } finally {
      setBusyId(null)
    }
  }

  async function remove(post: CommunityPost) {
    setDeleting(true)
    try {
      await deleteCommunityPost(post.id)
      setItems((prev) => prev.filter((p) => p.id !== post.id))
      setConfirmDelete(null)
      toast.success("已删除分享")
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "删除失败")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">我的分享</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            共 {stats.total} 条 · 已发布 {stats.published} 条 · 获赞 {stats.likes} · 收藏 {stats.collects}
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/community">
            <Eye className="size-4" /> 去社区看看
          </Link>
        </Button>
      </div>

      {loading ? (
        <Card>
          <CardContent className="text-muted-foreground py-10 text-center text-sm">正在加载分享…</CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card className="rounded-2xl">
          <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
            <Send className="text-muted-foreground size-6" />
            <p className="font-medium">还没有分享到社区的攻略</p>
            <p className="text-muted-foreground max-w-sm text-sm">
              打开任意一条行程，点击「分享到社区」即可发布，之后在这里统一管理。
            </p>
            <Button asChild className="space-btn mt-2">
              <Link to="/app/trips">去我的行程</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {items.map((post) => {
            const meta = STATUS_META[post.status || "draft"] || STATUS_META.draft
            return (
              <Card key={post.id} className="overflow-hidden rounded-2xl">
                <div className="flex flex-col gap-4 p-4 sm:flex-row">
                  <Link to={`/community/${post.id}`} className="shrink-0">
                    {post.cover_image_url && (
                      <SmartImage src={post.cover_image_url} alt={post.title} className="h-32 w-full rounded-xl sm:h-24 sm:w-40" />
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", meta.cls)}>{meta.label}</span>
                          {post.destination && <span className="text-muted-foreground truncate text-xs">{post.destination}</span>}
                        </div>
                        <Link to={`/community/${post.id}`} className="mt-1.5 block truncate font-semibold hover:underline">
                          {post.title}
                        </Link>
                      </div>
                    </div>
                    <p className="text-muted-foreground mt-1.5 line-clamp-2 text-sm">{post.excerpt}</p>
                    <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      <span className="flex items-center gap-1">
                        <Heart className="size-3.5" /> {post.like_count || 0}
                      </span>
                      <span className="flex items-center gap-1">
                        <Star className="size-3.5" /> {post.collect_count || 0}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageSquare className="size-3.5" /> {post.comment_count || 0}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" disabled={busyId === post.id} onClick={async () => {
                        setBusyId(post.id)
                        try {
                          const updated = await updateCommunityPost(post.id, { knowledge_consent: !post.knowledge_consent })
                          setItems(prev => prev.map(p => p.id === post.id ? { ...p, knowledge_consent: updated.knowledge_consent } : p))
                          toast.success(updated.knowledge_consent ? "已授权，仍须管理员审核" : "已撤回知识授权，停止用于后续检索")
                        } catch (error: any) { toast.error(error?.response?.data?.detail || "操作失败") }
                        finally { setBusyId(null) }
                      }}>{post.knowledge_consent ? "撤回知识授权" : "授权知识参考"}</Button>
                      {post.itinerary_id && (
                        <Button variant="outline" size="sm" asChild>
                          <Link to={`/app/itineraries/${post.itinerary_id}?edit=1`}>
                            <Pencil className="size-3.5" /> 编辑行程
                          </Link>
                        </Button>
                      )}
                      {post.status === "published" ? (
                        <Button variant="outline" size="sm" disabled={busyId === post.id} onClick={() => setStatus(post, "withdrawn")}>
                          {busyId === post.id ? "处理中…" : "撤回"}
                        </Button>
                      ) : (
                        <Button size="sm" className="space-btn" disabled={busyId === post.id} onClick={() => setStatus(post, "published")}>
                          <Send className="size-3.5" /> {busyId === post.id ? "处理中…" : "重新发布"}
                        </Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => setConfirmDelete(post)}>
                        <Trash2 className="size-3.5" /> 删除
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <AlertDialog open={confirmDelete !== null} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>删除这条分享？</AlertDialogTitle>
            <AlertDialogDescription>删除后该攻略、评论与点赞都会一并移除，且不可恢复。关联的行程不受影响。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-white"
              disabled={deleting}
              onClick={() => confirmDelete && remove(confirmDelete)}
            >
              {deleting ? "删除中…" : "确认删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
