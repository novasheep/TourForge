import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { ChevronRight, Home, Heart, LogOut, MapPinned, Palette, SlidersHorizontal, Trash2, UserRound } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { SpaceAppearanceDialog } from "@/components/user/space-appearance-dialog"
import { useAuth } from "@/lib/auth"
import { useI18n } from "@/lib/i18n"
import { Globe } from "lucide-react"
import { cn } from "@/lib/utils"

/** 点击头像时的圆形预览弹窗（其他位置的头像都用这个）。 */
export function AvatarPreview({
  url,
  name,
  open,
  onOpenChange,
}: {
  url: string
  name: string
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm border-0 bg-transparent p-0 shadow-none">
        <DialogTitle className="sr-only">{name}的头像</DialogTitle>
        <div className="flex flex-col items-center gap-3">
          {url ? (
            <img src={url} alt={name} className="size-64 max-h-[60vh] max-w-full rounded-2xl object-cover shadow-2xl" />
          ) : (
            <div className="space-btn grid size-64 place-items-center rounded-2xl text-6xl font-semibold text-white shadow-2xl">
              {(name || "访").slice(0, 1)}
            </div>
          )}
          <span className="rounded-full bg-black/60 px-3 py-1 text-sm text-white">{name}</span>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * 侧栏左下角用户区：点击弹出菜单（个人中心 / 我的收藏 / 我的行程 / 回收站 / 退出），
 * 点击空白区域关闭；点击头像预览。聊天页与用户端布局共用。
 */
export function SidebarUser({ onTrash, onManage, compact = false }: { onTrash?: () => void; onManage?: () => void; compact?: boolean }) {
  const { auth, logout } = useAuth()
  const { locale, toggleLocale } = useI18n()
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const loggedIn = !!auth?.token
  const name = auth?.name || auth?.username || "未登录访客"
  const avatarUrl = auth?.avatarUrl || ""
  const roleLabel: Record<string, string> = { user: "普通用户", merchant: "经营者", admin: "系统管理员" }
  const role = roleLabel[auth?.role || ""] || ""

  // 点击外部关闭菜单（aside 有 transform，fixed 遮罩会被裁切，故用 document 监听）
  useEffect(() => {
    if (!open) return
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDocClick)
    return () => document.removeEventListener("mousedown", onDocClick)
  }, [open])

  return (
    <div ref={rootRef} className="relative border-t p-3">
      <div className={cn("flex items-center gap-1", compact && "flex-col")}>
        <button
          onClick={() => setOpen((v) => !v)}
          className="hover:bg-muted flex min-w-0 flex-1 items-center gap-3 rounded-md p-2 text-left"
        >
          <Avatar className="shrink-0">
            <AvatarImage src={avatarUrl} alt={name} />
            <AvatarFallback>{(name || "访").slice(0, 1)}</AvatarFallback>
          </Avatar>
          {!compact && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="text-muted-foreground truncate text-xs">{loggedIn ? role || auth?.username : "登录后可保存行程与会话"}</p>
            </div>
          )}
        </button>
      </div>

      {open && (
        <div
          className={cn(
            "bg-card absolute z-50 w-56 rounded-lg border p-1.5 shadow-lg",
            compact ? "bottom-2 left-14" : "bottom-16 left-3 right-3",
          )}
        >
          <button
            onClick={() => {
              setOpen(false)
              setPreview(true)
            }}
            className="hover:bg-muted flex w-full items-center gap-3 rounded px-2 py-2 text-left"
          >
            <Avatar>
              <AvatarImage src={avatarUrl} alt={name} />
              <AvatarFallback>{(name || "访").slice(0, 1)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{name}</p>
              <p className="text-muted-foreground truncate text-xs">{loggedIn ? role || auth?.username : "未登录访客"}</p>
            </div>
          </button>
          <div className="my-1 border-t" />
          <Link to="/" onClick={() => setOpen(false)} className="hover:bg-muted flex items-center gap-2 rounded px-3 py-2 text-sm"><Home className="size-4" /> 返回首页</Link>
          <Link to="/app/profile" onClick={() => setOpen(false)} className="hover:bg-muted flex items-center gap-2 rounded px-3 py-2 text-sm">
            <UserRound className="size-4" /> 个人中心
          </Link>
          <Link to="/app/favorites" onClick={() => setOpen(false)} className="hover:bg-muted flex items-center gap-2 rounded px-3 py-2 text-sm">
            <Heart className="size-4" /> 我的收藏
          </Link>
          <Link to="/app/trips" onClick={() => setOpen(false)} className="hover:bg-muted flex items-center gap-2 rounded px-3 py-2 text-sm">
            <MapPinned className="size-4" /> 我的行程
          </Link>
          {onTrash && (
            <button onClick={() => { setOpen(false); onTrash() }} className="hover:bg-muted flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm">
              <Trash2 className="size-4" /> 回收站
            </button>
          )}
          {onManage && (
            <button onClick={() => { setOpen(false); onManage() }} className="hover:bg-muted flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm">
              <SlidersHorizontal className="size-4" /> 会话管理
            </button>
          )}
          <div className="my-1 border-t" />
          {/* 外观主题：点击打开 DIY 配置弹窗 */}
          <button
            onClick={() => {
              setOpen(false)
              setAppearanceOpen(true)
            }}
            className="hover:bg-muted flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm"
          >
            <Palette className="size-4" /> 外观主题
            <ChevronRight className="text-muted-foreground ml-auto size-4" />
          </button>
          <button
            onClick={() => {
              toggleLocale()
              setOpen(false)
            }}
            className="hover:bg-muted flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm"
          >
            <Globe className="size-4" /> {locale === "zh" ? "语言：中文（切换 English）" : "Language: English (切换中文)"}
          </button>
          <div className="my-1 border-t" />
          {loggedIn ? (
            <button
              onClick={() => {
                logout()
                location.href = "/login"
              }}
              className="hover:bg-muted flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-[#a6423a]"
            >
              <LogOut className="size-4" /> 退出登录
            </button>
          ) : (
            <Link to="/login" onClick={() => setOpen(false)} className="hover:bg-muted flex items-center gap-2 rounded px-3 py-2 text-sm">
              <LogOut className="size-4" /> 登录 / 注册
            </Link>
          )}
        </div>
      )}

      <AvatarPreview url={avatarUrl} name={name} open={preview} onOpenChange={setPreview} />
      <SpaceAppearanceDialog open={appearanceOpen} onOpenChange={setAppearanceOpen} />
    </div>
  )
}
