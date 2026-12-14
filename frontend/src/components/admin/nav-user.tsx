import { useNavigate } from "react-router-dom"
import { ChevronsUpDown, Globe, Home, LogOut, UserRound } from "lucide-react"
import { useI18n } from "@/lib/i18n"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useAuth } from "@/lib/auth"
import { USER_ROLE, label } from "@/lib/dict"

export function NavUser() {
  const { auth, logout } = useAuth()
  const { locale, toggleLocale } = useI18n()
  const navigate = useNavigate()
  const name = auth?.name || auth?.username || "未登录"
  const roleName = label(USER_ROLE, auth?.role || "admin", auth?.role || "系统管理员")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="hover:bg-sidebar-accent flex w-full items-center gap-2 rounded-md p-2 text-left text-sm">
          <Avatar className="size-8 rounded-lg">
            {auth?.avatarUrl && <AvatarImage src={auth.avatarUrl} alt={name} />}
            <AvatarFallback className="rounded-lg">{name.slice(0, 1)}</AvatarFallback>
          </Avatar>
          <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-medium">{name}</span>
            <span className="text-muted-foreground truncate text-xs">{roleName}</span>
          </div>
          <ChevronsUpDown className="text-muted-foreground ml-auto size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel>
          <div className="flex flex-col gap-0.5">
            <span>{name}</span>
            <span className="text-muted-foreground text-xs">{auth?.username}</span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate("/admin/profile")}>
          <UserRound className="size-4" /> 个人主页
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate("/")}>
          <Home className="size-4" /> 返回用户端
        </DropdownMenuItem>
        <DropdownMenuItem onClick={toggleLocale}>
          <Globe className="size-4" /> {locale === "zh" ? "语言：中文（切换 English）" : "Language: English (切换中文)"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            logout()
            navigate("/login")
          }}
        >
          <LogOut className="size-4" /> 退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
