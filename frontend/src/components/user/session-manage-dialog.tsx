import { useEffect, useState } from "react"
import { ArrowLeft, Loader2, MapPin, Brain, MessagesSquare, Eraser, Pencil, Sparkles, Check, X } from "lucide-react"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { clearMemory, fetchMemory, fetchPreferences, generateMemory, saveMemory, updatePreferences, type TravelProfile, type UserMemory, type UserPreferences } from "@/lib/user-api"
import { cn } from "@/lib/utils"

/** 单个开关行。 */
function ToggleRow({
  icon,
  title,
  desc,
  checked,
  disabled,
  onChange,
}: {
  icon: React.ReactNode
  title: string
  desc: string
  checked: boolean
  disabled?: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border p-3.5">
      <span className="space-soft mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-muted-foreground mt-0.5 text-xs leading-5">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50",
          checked ? "bg-[var(--space-accent)]" : "bg-muted-foreground/30",
        )}
      >
        <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </button>
    </div>
  )
}

const EMPTY_PROFILE: TravelProfile = { preferences: [], budget_preference: "", transport: "", spot_preferences: [], pace: "" }

function toText(list?: string[]) {
  return (list || []).join("、")
}
function fromText(text: string) {
  return text.split(/[、,，]/).map((x) => x.trim()).filter(Boolean)
}

/** 会话管理内容（弹窗与独立面板共用）。 */
export function SessionManageContent() {
  const [prefs, setPrefs] = useState<UserPreferences | null>(null)
  const [saving, setSaving] = useState(false)
  const [memory, setMemory] = useState<UserMemory | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<TravelProfile>(EMPTY_PROFILE)
  const [busy, setBusy] = useState(false)

  const loadMemory = () => fetchMemory().then(setMemory).catch(() => {})

  useEffect(() => {
    fetchPreferences().then(setPrefs).catch(() => toast.error("加载会话设置失败"))
    loadMemory()
  }, [])

  async function patch(field: "location_enabled" | "session_memory_enabled" | "long_memory_enabled", value: boolean) {
    if (!prefs) return
    setPrefs({ ...prefs, [field]: value })
    setSaving(true)
    try {
      setPrefs(await updatePreferences({ [field]: value }))
    } catch {
      setPrefs({ ...prefs, [field]: !value })
      toast.error("保存失败")
    } finally {
      setSaving(false)
    }
  }

  async function doClear() {
    try {
      await clearMemory()
      setMemory({ enabled: memory?.enabled ?? false, profile: {}, updated_at: null })
      toast.success("已清除画像")
    } catch {
      toast.error("清除失败")
    }
  }

  function startEdit() {
    setDraft({ ...EMPTY_PROFILE, ...(memory?.profile || {}) })
    setEditing(true)
  }

  async function doSave() {
    setBusy(true)
    try {
      const res = await saveMemory(draft)
      setMemory({ enabled: memory?.enabled ?? false, profile: res.profile, updated_at: res.updated_at })
      setEditing(false)
      toast.success("画像已保存")
    } catch {
      toast.error("保存失败")
    } finally {
      setBusy(false)
    }
  }

  async function doGenerate() {
    setBusy(true)
    try {
      const res = await generateMemory()
      setMemory({ enabled: memory?.enabled ?? false, profile: res.profile, updated_at: res.updated_at })
      toast.success(`已根据 ${res.source_count} 条历史需求生成画像`)
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "画像生成失败")
    } finally {
      setBusy(false)
    }
  }

  const profile = memory?.profile || {}
  const hasProfile = !!(profile.preferences?.length || profile.spot_preferences?.length || profile.budget_preference || profile.transport || profile.pace)

  if (!prefs) {
    return (
      <div className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
        <Loader2 className="size-4 animate-spin" /> 加载中…
      </div>
    )
  }

  return (
    <div className="grid gap-3">
      <ToggleRow
        icon={<MapPin className="size-4" />}
        title="位置授权"
        desc="开启后，发送需求时会一并附上你的当前位置（网页定位或图片拍摄地），让攻略更贴合出发地与交通安排；默认关闭，关闭时不获取、不发送任何位置。"
        checked={prefs.location_enabled}
        disabled={saving}
        onChange={(v) => patch("location_enabled", v)}
      />
      <ToggleRow
        icon={<MessagesSquare className="size-4" />}
        title="会话记忆"
        desc="开启后，AI 会结合本会话中你之前提出的需求生成/修改攻略，实现多轮对话连续；关闭后不再引用本会话的历史消息。"
        checked={prefs.session_memory_enabled}
        disabled={saving}
        onChange={(v) => patch("session_memory_enabled", v)}
      />
      <ToggleRow
        icon={<Brain className="size-4" />}
        title="长期记忆"
        desc="开启后，AI 会从你的历史需求中提取旅游偏好、预算、出行方式、行程节奏等，形成专属画像，让每次攻略更个性化；可随时查看、编辑或清除。"
        checked={prefs.long_memory_enabled}
        disabled={saving}
        onChange={(v) => patch("long_memory_enabled", v)}
      />

      {/* 画像查看 / 编辑 / 清除 */}
      <div className="rounded-xl border p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">我的旅行画像</p>
          <div className="flex flex-wrap gap-2">
            {!editing && (
              <Button size="sm" variant="outline" disabled={busy} onClick={doGenerate}>
                <Sparkles className="size-3.5" /> 生成画像
              </Button>
            )}
            {!editing ? (
              <Button size="sm" variant="outline" onClick={startEdit}>
                <Pencil className="size-3.5" /> 编辑
              </Button>
            ) : (
              <>
                <Button size="sm" className="space-btn" disabled={busy} onClick={doSave}>
                  <Check className="size-3.5" /> 保存
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  <X className="size-3.5" /> 取消
                </Button>
              </>
            )}
            {!editing && (
              <Button size="sm" variant="outline" className="text-destructive" disabled={!hasProfile || busy} onClick={doClear}>
                <Eraser className="size-3.5" /> 清除
              </Button>
            )}
          </div>
        </div>

        {editing ? (
          <div className="mt-3 grid gap-2.5">
            <label className="grid gap-1">
              <span className="text-muted-foreground text-xs">旅行偏好（顿号分隔）</span>
              <Input value={toText(draft.preferences)} onChange={(e) => setDraft({ ...draft, preferences: fromText(e.target.value) })} placeholder="如：非遗文化、自然风光" />
            </label>
            <label className="grid gap-1">
              <span className="text-muted-foreground text-xs">景点喜好（顿号分隔）</span>
              <Input value={toText(draft.spot_preferences)} onChange={(e) => setDraft({ ...draft, spot_preferences: fromText(e.target.value) })} placeholder="如：古村落、博物馆" />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="grid gap-1">
                <span className="text-muted-foreground text-xs">出行方式</span>
                <Input value={draft.transport} onChange={(e) => setDraft({ ...draft, transport: e.target.value })} placeholder="如：自驾" />
              </label>
              <label className="grid gap-1">
                <span className="text-muted-foreground text-xs">预算偏好</span>
                <Input value={draft.budget_preference} onChange={(e) => setDraft({ ...draft, budget_preference: e.target.value })} placeholder="如：中等偏紧" />
              </label>
            </div>
            <label className="grid gap-1">
              <span className="text-muted-foreground text-xs">行程节奏</span>
              <Input value={draft.pace} onChange={(e) => setDraft({ ...draft, pace: e.target.value })} placeholder="如：轻松慢游" />
            </label>
          </div>
        ) : (
          <div className="text-muted-foreground mt-2.5 text-xs leading-6">
            {!hasProfile ? (
              <p>暂无画像。开启「长期记忆」并多聊几次旅行需求后，可点右上「生成画像」；也可以点「编辑」手动填写。</p>
            ) : (
              <ul className="grid gap-1">
                {!!profile.preferences?.length && <li>偏好：{profile.preferences.join("、")}</li>}
                {!!profile.spot_preferences?.length && <li>景点喜好：{profile.spot_preferences.join("、")}</li>}
                {profile.transport && <li>出行方式：{profile.transport}</li>}
                {profile.budget_preference && <li>预算偏好：{profile.budget_preference}</li>}
                {profile.pace && <li>行程节奏：{profile.pace}</li>}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** 弹窗形态。 */
export function SessionManageDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[86vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>会话管理</DialogTitle>
        </DialogHeader>
        {open && <SessionManageContent />}
      </DialogContent>
    </Dialog>
  )
}

/** 独立面板形态（嵌在 AI 旅伴页主区、保留会话侧边栏）。 */
export function SessionManagePanel({ onBack }: { onBack: () => void }) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-4 md:p-6">
      <div>
        <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm">
          <ArrowLeft className="size-4" /> 返回会话
        </button>
        <h1 className="mt-2 text-xl font-semibold">会话管理</h1>
        <p className="text-muted-foreground mt-1 text-sm">位置授权、会话记忆与长期记忆设置，以及你的专属旅行画像。</p>
      </div>
      <SessionManageContent />
    </div>
  )
}
