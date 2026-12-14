import { useEffect, useRef, useState } from "react"
import { ImagePlus, Loader2, X } from "lucide-react"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { publishCommunityPost } from "@/lib/community"
import { fetchSessionMessages, uploadImage, type Itinerary } from "@/lib/user-api"

/** 没有大模型正文时，用结构化行程拼一段可读的攻略（保证永远有内容可发）。 */
function buildContentFromItinerary(it: Itinerary): string {
  const dest = String((it.request_json as any)?.destination || it.title)
  const days = it.items.length ? Math.max(...it.items.map((i) => i.day || 1)) : 1
  const lines = [`# ${it.title}`, "", `${dest} · ${days} 天 · ${it.items.length} 个点位`, ""]
  const byDay = new Map<number, typeof it.items>()
  for (const item of it.items) {
    const d = item.day || 1
    if (!byDay.has(d)) byDay.set(d, [])
    byDay.get(d)!.push(item)
  }
  for (const [day, items] of [...byDay.entries()].sort((a, b) => a[0] - b[0])) {
    lines.push(`## Day ${day}`, "")
    for (const item of items.slice().sort((a, b) => a.order_no - b.order_no)) {
      const time = item.arrival_time ? `${item.arrival_time} ` : ""
      const reason = item.reason ? ` —— ${item.reason}` : ""
      lines.push(`- ${time}${item.place_name}${reason}`)
    }
    lines.push("")
  }
  return lines.join("\n")
}

/**
 * 分享行程到旅行社区：预填大模型攻略正文，确认后以已发布状态提交。
 * 附带 itinerary_id，社区详情页即可展示关联行程与专属地图。
 */
export function ShareToCommunityModal({
  itinerary,
  open,
  onOpenChange,
}: {
  itinerary: Itinerary
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const [knowledgeConsent, setKnowledgeConsent] = useState(false)
  const [title, setTitle] = useState("")
  const [content, setContent] = useState("")
  const [cover, setCover] = useState("")
  const [uploading, setUploading] = useState(false)
  const [loadingGuide, setLoadingGuide] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setKnowledgeConsent(false)
    setTitle(itinerary.title)
    // 行程详情里上传过的封面直接带过来，避免社区卡片没图
    setCover(String((itinerary.request_json as any)?.cover_image_url || ""))
    setError("")
    setContent(buildContentFromItinerary(itinerary))
    const sessionId = (itinerary.request_json as any)?.session_id
    if (!sessionId) return
    // 优先用大模型生成的攻略正文（更完整、更有描述）
    setLoadingGuide(true)
    fetchSessionMessages(Number(sessionId))
      .then((rows) => {
        const last = [...rows].reverse().find((m) => m.role === "assistant" && m.content?.trim())
        if (last?.content) setContent(last.content)
      })
      .catch(() => {})
      .finally(() => setLoadingGuide(false))
  }, [open, itinerary])

  async function submit() {
    const t = title.trim()
    const c = content.trim()
    if (!t) {
      setError("请填写攻略标题")
      return
    }
    if (c.length < 20) {
      setError("攻略内容太短")
      return
    }
    setSharing(true)
    setError("")
    try {
      const post = await publishCommunityPost({
        knowledge_consent: knowledgeConsent,
        title: t,
        content: c,
        excerpt: c.replace(/[#*>`\-\n]/g, " ").trim().slice(0, 120),
        cover_image_url: cover.trim(),
        destination: String((itinerary.request_json as any)?.destination || itinerary.title).slice(0, 120),
        days: itinerary.items.length ? Math.max(...itinerary.items.map((i) => i.day || 1)) : 1,
        itinerary_id: itinerary.id,
        status: "published",
      })
      onOpenChange(false)
      toast.success("已分享到旅行社区", {
        action: { label: "去看看", onClick: () => (location.href = `/community/${post.id}`) },
      })
    } catch (e: any) {
      setError(e?.response?.data?.detail || "分享失败，请稍后重试")
    } finally {
      setSharing(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !sharing && onOpenChange(false)}>
      <DialogContent className="max-h-[88vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>分享到旅行社区</DialogTitle>
        </DialogHeader>
        <p className="text-sm leading-6 text-muted-foreground">
          把这条行程<strong className="text-foreground">公开发布</strong>到社区，其他旅行者可以浏览、点赞、收藏，
          并查看它的地图路线；你可以随时编辑或撤回。
        </p>
        <label className="grid gap-1">
          <span className="text-xs font-medium text-muted-foreground">标题</span>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="给这条行程起个标题" maxLength={60} />
        </label>
        <label className="grid gap-1">
          <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            攻略正文 {loadingGuide && <Loader2 className="size-3 animate-spin" />}
          </span>
          <textarea
            className="min-h-[11rem] w-full resize-y rounded-md border border-input bg-background p-2.5 text-sm leading-6"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="攻略正文（支持 Markdown）"
          />
        </label>
        <div className="grid gap-1">
          <span className="text-xs font-medium text-muted-foreground">配图（可选）</span>
          {cover ? (
            <div className="relative overflow-hidden rounded-lg border">
              <img src={cover} alt="封面预览" className="aspect-[16/9] w-full object-cover" />
              <button
                type="button"
                aria-label="移除配图"
                onClick={() => setCover("")}
                className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-black/55 text-white hover:bg-black/70"
              >
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="text-muted-foreground hover:border-[var(--space-accent)] hover:text-foreground flex h-24 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed"
            >
              {uploading ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
              <span className="text-xs">{uploading ? "上传中…" : "点击上传封面图（不传则用目的地生成封面）"}</span>
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (!file) return
              setUploading(true)
              try {
                setCover(await uploadImage(file))
              } catch (err: any) {
                toast.error(err?.response?.data?.detail || "图片上传失败")
              } finally {
                setUploading(false)
              }
            }}
          />
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={knowledgeConsent} onChange={e => setKnowledgeConsent(e.target.checked)} className="mt-1" /><span>另行授权将本攻略作为 AI 知识参考（须人工审核，可在“我的分享”撤回授权）</span></label>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sharing}>
            取消
          </Button>
          <Button className="space-btn" onClick={submit} disabled={sharing || !title.trim() || uploading}>
            {sharing ? "发布中…" : "确认发布"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
