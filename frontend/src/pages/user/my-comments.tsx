import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, MessageSquare, Trash2 } from "lucide-react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { confirmDialog } from "@/components/common/confirm-dialog"
import { batchDeleteComments, deleteCommunityComment, fetchMyComments, type MyComment } from "@/lib/community"
import { cn } from "@/lib/utils"

/** 我的评论：管理自己在社区发表的评论，支持跳转原帖、单条/批量删除。 */
export default function MyCommentsPage() {
  const qc = useQueryClient()
  const [selected, setSelected] = useState<Set<number>>(new Set())

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["user", "my-comments"],
    queryFn: fetchMyComments,
  })

  const remove = useMutation({
    mutationFn: (c: MyComment) => deleteCommunityComment(c.post_id, c.id),
    onSuccess: () => {
      toast.success("已删除评论")
      qc.invalidateQueries({ queryKey: ["user", "my-comments"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "删除失败"),
  })

  const batchRemove = useMutation({
    mutationFn: (ids: number[]) => batchDeleteComments(ids),
    onSuccess: (res) => {
      toast.success(`已删除 ${res.deleted} 条评论`)
      setSelected(new Set())
      qc.invalidateQueries({ queryKey: ["user", "my-comments"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "批量删除失败"),
  })

  const allChecked = items.length > 0 && items.every((c) => selected.has(c.id))
  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(items.map((c) => c.id)))
  }
  async function removeSelected() {
    const ids = [...selected]
    if (!ids.length) return
    if (await confirmDialog({ title: "删除评论", description: `确认删除选中的 ${ids.length} 条评论？删除后不可恢复。`, destructive: true })) {
      batchRemove.mutate(ids)
    }
  }
  /** 单条删除评论：先确认。 */
  async function removeOne(c: MyComment) {
    if (await confirmDialog({ title: "删除评论", description: "确认删除这条评论？删除后不可恢复。", destructive: true })) {
      remove.mutate(c)
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">我的评论</h1>
          <p className="text-muted-foreground mt-1 text-sm">共 {items.length} 条评论 · 可跳转原帖或删除</p>
        </div>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <label className="text-muted-foreground flex items-center gap-1.5 text-sm">
              <input type="checkbox" className="size-4" checked={allChecked} onChange={toggleAll} />
              全选
            </label>
          )}
          {selected.size > 0 && (
            <Button variant="outline" size="sm" className="text-destructive" disabled={batchRemove.isPending} onClick={removeSelected}>
              <Trash2 className="size-4" /> 删除（{selected.size}）
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <Card><CardContent className="text-muted-foreground flex items-center gap-2 py-10 text-sm"><Loader2 className="size-4 animate-spin" /> 正在加载评论…</CardContent></Card>
      ) : items.length === 0 ? (
        <Card className="rounded-2xl">
          <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
            <MessageSquare className="text-muted-foreground size-6" />
            <p className="font-medium">还没有发表过评论</p>
            <p className="text-muted-foreground text-sm">浏览旅行社区时，可以对感兴趣的攻略发表评论。</p>
            <Button asChild className="space-btn mt-2">
              <Link to="/community">去旅行社区</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {items.map((c) => (
            <Card key={c.id} className={cn("rounded-xl transition-colors", selected.has(c.id) && "ring-primary ring-1")}>
              <CardContent className="flex items-start gap-3 p-4">
                <input type="checkbox" className="mt-1 size-4 shrink-0" checked={selected.has(c.id)} onChange={() => toggle(c.id)} aria-label="选择评论" />
                <div className="min-w-0 flex-1">
                  <p className="text-foreground text-sm leading-6 whitespace-pre-wrap">{c.content}</p>
                  <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span>{(c.created_at || "").slice(0, 16).replace("T", " ")}</span>
                    {c.post_title && (
                      <Link to={`/community/${c.post_id}`} className="text-primary truncate hover:underline">
                        原帖：{c.post_title}
                      </Link>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-destructive size-8 shrink-0"
                  aria-label="删除评论"
                  onClick={() => removeOne(c)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
