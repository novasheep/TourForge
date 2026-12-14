import { useEffect, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { KeyRound, UserRound } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { SiteHeader } from "@/components/admin/site-header"
import { ImageUploader } from "@/components/ui/image-uploader"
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
import { useAuth } from "@/lib/auth"
import { USER_ROLE, label } from "@/lib/dict"

export default function AdminProfile() {
  const { auth, updateAuth } = useAuth()
  const [name, setName] = useState(auth?.name || "")
  const [avatarUrl, setAvatarUrl] = useState(auth?.avatarUrl || "")
  const [pwd, setPwd] = useState({ old: "", next: "", confirm: "" })
  const [confirmOpen, setConfirmOpen] = useState(false)

  const roleCode = auth?.role || "admin"
  const roleName = label(USER_ROLE, roleCode, roleCode)

  useEffect(() => {
    setName(auth?.name || "")
    setAvatarUrl(auth?.avatarUrl || "")
  }, [auth?.name, auth?.avatarUrl])

  const saveProfile = useMutation({
    mutationFn: async () => api.patch("/auth/me", { name: name.trim(), avatar_url: avatarUrl }),
    onSuccess: () => {
      updateAuth({ name: name.trim(), avatarUrl })
      toast.success("资料已保存")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const changePassword = useMutation({
    mutationFn: async () => api.post("/auth/me/password", { old_password: pwd.old, new_password: pwd.next }),
    onSuccess: () => {
      toast.success("密码已修改，请使用新密码重新登录")
      setPwd({ old: "", next: "", confirm: "" })
      setConfirmOpen(false)
    },
    onError: (e: any) => {
      toast.error(e?.response?.data?.detail || "修改失败")
      setConfirmOpen(false)
    },
  })

  const canSubmitPwd = pwd.old.length >= 1 && pwd.next.length >= 6 && pwd.next === pwd.confirm
  const pwdMismatch = pwd.confirm.length > 0 && pwd.next !== pwd.confirm

  return (
    <>
      <SiteHeader title="个人主页" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        {/* 头部资料卡 */}
        <div className="bg-card flex flex-wrap items-center gap-4 rounded-xl border p-5">
          <Avatar className="size-16 rounded-xl">
            {avatarUrl && <AvatarImage src={avatarUrl} alt={name} />}
            <AvatarFallback className="rounded-xl text-xl">{(name || auth?.username || "?").slice(0, 1)}</AvatarFallback>
          </Avatar>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold">{name || auth?.username}</h2>
              <Badge variant={roleCode === "admin" ? "default" : "secondary"}>{roleName}</Badge>
            </div>
            <p className="text-muted-foreground mt-1 text-sm">账号：{auth?.username}</p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* 资料维护 */}
          <div className="bg-card flex flex-col gap-4 rounded-xl border p-5">
            <div className="flex items-center gap-2">
              <UserRound className="size-4" />
              <h3 className="font-medium">个人资料</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
              <div className="grid gap-2">
                <Label>头像</Label>
                <ImageUploader value={avatarUrl} onChange={setAvatarUrl} rounded placeholder="上传头像" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="profile-name">昵称</Label>
                <Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="请输入昵称" />
                <p className="text-muted-foreground text-xs">昵称与头像会展示在后台顶部与侧边栏。</p>
              </div>
            </div>
            <div className="flex justify-end">
              <Button disabled={saveProfile.isPending || !name.trim()} onClick={() => saveProfile.mutate()}>
                {saveProfile.isPending ? "保存中…" : "保存资料"}
              </Button>
            </div>
          </div>

          {/* 修改密码 */}
          <div className="bg-card flex flex-col gap-4 rounded-xl border p-5">
            <div className="flex items-center gap-2">
              <KeyRound className="size-4" />
              <h3 className="font-medium">修改密码</h3>
            </div>
            <div className="grid gap-3">
              <div className="grid gap-2">
                <Label htmlFor="old-pwd">原密码</Label>
                <Input id="old-pwd" type="password" value={pwd.old} onChange={(e) => setPwd({ ...pwd, old: e.target.value })} autoComplete="current-password" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="new-pwd">新密码</Label>
                <Input id="new-pwd" type="password" value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} placeholder="至少 6 位" autoComplete="new-password" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="confirm-pwd">确认新密码</Label>
                <Input id="confirm-pwd" type="password" value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} autoComplete="new-password" />
                {pwdMismatch && <p className="text-destructive text-xs">两次输入的新密码不一致</p>}
              </div>
            </div>
            <div className="flex justify-end">
              <Button variant="outline" disabled={!canSubmitPwd} onClick={() => setConfirmOpen(true)}>
                修改密码
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 修改密码二次确认 */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>确认修改密码？</AlertDialogTitle>
            <AlertDialogDescription>修改后需要使用新密码重新登录。请确认两次输入的新密码一致无误。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction disabled={changePassword.isPending} onClick={() => changePassword.mutate()}>
              {changePassword.isPending ? "提交中…" : "确认修改"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
