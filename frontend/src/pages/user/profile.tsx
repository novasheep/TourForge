import { useEffect, useState } from "react"
import { useQuery, useMutation } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import { CalendarDays, Heart, KeyRound, MapPinned, Pencil, Sparkles, Star, ArrowUpRight } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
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
import { AvatarUploader } from "@/components/user/avatar-uploader"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { fetchFavorites, fetchMyItineraries, fetchPinnedItineraries, fetchSessions } from "@/lib/user-api"
import { cn } from "@/lib/utils"

const ROLE_LABEL: Record<string, string> = { user: "普通用户", merchant: "经营者", admin: "系统管理员" }

export default function UserProfilePage() {
  const { auth, updateAuth } = useAuth()
  const [editOpen, setEditOpen] = useState(false)
  const [pwdOpen, setPwdOpen] = useState(false)

  const { data: trips = [] } = useQuery({ queryKey: ["user", "my-trips"], queryFn: () => fetchMyItineraries() })
  const { data: favorites = [] } = useQuery({ queryKey: ["user", "favorites"], queryFn: fetchFavorites })
  const { data: sessions = [] } = useQuery({ queryKey: ["user", "sessions-count"], queryFn: fetchSessions })
  const { data: pinned = [] } = useQuery({ queryKey: ["user", "pinned"], queryFn: fetchPinnedItineraries })

  const displayName = auth?.name || auth?.username || "旅行者"

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 md:p-8">
      <Card className="rounded-2xl">
        <CardContent className="relative flex flex-col items-center gap-4 py-8 text-center">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="hover:bg-muted absolute top-4 right-4 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm"
          >
            <Pencil className="size-3.5" /> 编辑资料
          </button>
          <div className="size-24">
            {auth?.avatarUrl ? (
              <img src={auth.avatarUrl} alt={displayName} className="size-24 rounded-full object-cover" />
            ) : (
              <div className="bg-muted text-muted-foreground grid size-24 place-items-center rounded-full text-3xl font-semibold">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div>
            <h1 className="text-2xl font-semibold">{displayName}</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              @{auth?.username} · {ROLE_LABEL[auth?.role || ""] || "普通用户"}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat icon={MapPinned} value={trips.length} label="旅行行程" to="/app/trips" />
        <Stat icon={Heart} value={favorites.length} label="我的收藏" to="/app/favorites" />
        <Stat icon={Sparkles} value={sessions.length} label="AI 会话" to="/app/ai" />
        <Stat icon={CalendarDays} value={trips.filter((t: any) => t.map_url).length} label="已生成地图" to="/app/trips" />
      </div>

      {pinned.length > 0 && (
        <Card className="rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Star className="space-text size-4 fill-current" /> 我的置顶攻略
            </CardTitle>
            <CardDescription>你随时可能用到的攻略，置顶在这里方便快速查看。</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {pinned.map((it) => (
              <Link
                key={it.id}
                to={`/app/itineraries/${it.id}`}
                className="portal-ring hover:bg-muted/50 flex items-center gap-3 rounded-xl border p-3"
              >
                <div className="space-soft space-text grid size-10 shrink-0 place-items-center rounded-lg">
                  <MapPinned className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium">{it.title}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {it.items?.length || 0} 个点位 · {[(it.request_json as any)?.destination].filter(Boolean)[0] || "乡村目的地"}
                  </p>
                </div>
                <ArrowUpRight className="text-portal-sage ml-auto size-4 shrink-0" />
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="rounded-2xl">
        <CardContent className="flex items-center justify-between gap-4 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-medium">
              <KeyRound className="size-4" /> 账号安全
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">定期修改密码有助于账号安全。</p>
          </div>
          <Button variant="outline" onClick={() => setPwdOpen(true)}>
            修改密码
          </Button>
        </CardContent>
      </Card>

      <EditProfileSheet open={editOpen} onOpenChange={setEditOpen} onSaved={(name, url) => updateAuth({ name, avatarUrl: url })} />
      <ChangePasswordSheet open={pwdOpen} onOpenChange={setPwdOpen} />
    </div>
  )
}

/** 编辑资料抽屉（图6/7 风格）：头像上传 + 昵称，保存同步数据库与管理端。 */
function EditProfileSheet({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onSaved: (name: string, avatarUrl: string) => void
}) {
  const { auth } = useAuth()
  const [name, setName] = useState("")
  const [avatarUrl, setAvatarUrl] = useState("")

  useEffect(() => {
    if (open) {
      setName(auth?.name || "")
      setAvatarUrl(auth?.avatarUrl || "")
    }
  }, [open, auth?.name, auth?.avatarUrl])

  const save = useMutation({
    mutationFn: async () => api.patch("/auth/me", { name: name.trim(), avatar_url: avatarUrl }),
    onSuccess: (res) => {
      onSaved(res.data.name, res.data.avatar_url)
      toast.success("资料已保存")
      onOpenChange(false)
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>编辑个人资料</SheetTitle>
          <SheetDescription>头像会同步到你的账号，展示在所有页面。</SheetDescription>
        </SheetHeader>
        <div className="grid gap-5">
          <div className="grid gap-2">
            <Label>头像</Label>
            <AvatarUploader value={avatarUrl} name={name || auth?.username || "访"} onChange={setAvatarUrl} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-name">昵称</Label>
            <Input className="space-input" id="edit-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="请输入昵称" />
          </div>
          <p className="text-muted-foreground text-xs">账号：{auth?.username}</p>
        </div>
        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button className="space-btn" disabled={save.isPending || !name.trim()} onClick={() => save.mutate()}>
            {save.isPending ? "保存中…" : "保存"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

/** 修改密码抽屉，带二次确认。 */
function ChangePasswordSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [pwd, setPwd] = useState({ old: "", next: "", confirm: "" })
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (open) setPwd({ old: "", next: "", confirm: "" })
  }, [open])

  const change = useMutation({
    mutationFn: async () => api.post("/auth/me/password", { old_password: pwd.old, new_password: pwd.next }),
    onSuccess: () => {
      toast.success("密码已修改")
      setConfirmOpen(false)
      onOpenChange(false)
    },
    onError: (e: any) => {
      toast.error(e?.response?.data?.detail || "修改失败")
      setConfirmOpen(false)
    },
  })

  const canSubmit = pwd.old.length > 0 && pwd.next.length >= 6 && pwd.next === pwd.confirm

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>修改密码</SheetTitle>
            <SheetDescription>修改后需要使用新密码重新登录。</SheetDescription>
          </SheetHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="old-pwd">原密码</Label>
              <Input className="space-input" id="old-pwd" type="password" value={pwd.old} onChange={(e) => setPwd({ ...pwd, old: e.target.value })} autoComplete="current-password" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="new-pwd">新密码</Label>
              <Input className="space-input" id="new-pwd" type="password" placeholder="至少 6 位" value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} autoComplete="new-password" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="confirm-pwd">确认新密码</Label>
              <Input className="space-input" id="confirm-pwd" type="password" value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} autoComplete="new-password" />
              {pwd.confirm && pwd.next !== pwd.confirm && <p className="text-destructive text-xs">两次输入的新密码不一致</p>}
            </div>
          </div>
          <SheetFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button disabled={!canSubmit} onClick={() => setConfirmOpen(true)}>
              修改密码
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>确认修改密码？</AlertDialogTitle>
            <AlertDialogDescription>修改后需要使用新密码重新登录，请确认两次输入的新密码一致无误。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction disabled={change.isPending} onClick={() => change.mutate()}>
              {change.isPending ? "提交中…" : "确认修改"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function Stat({ icon: Icon, value, label, to }: { icon: any; value: number; label: string; to?: string }) {
  const body = (
    <Card className={cn("rounded-2xl transition-colors", to && "hover:border-[var(--space-accent)]/50 hover:bg-[var(--space-accent-soft)]/40 cursor-pointer")}>
      <CardContent className="flex flex-col items-center gap-1 py-5">
        <Icon className="space-text size-5" />
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        <p className="text-muted-foreground text-xs">{label}</p>
      </CardContent>
    </Card>
  )
  return to ? <Link to={to}>{body}</Link> : body
}
