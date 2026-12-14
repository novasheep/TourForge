import { Link, NavLink, Outlet } from "react-router-dom"
import { Heart, ImageIcon, MapPinned, MessageSquare, Send, ShieldCheck, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SidebarUser } from "@/components/user/sidebar-user"
import { BrandLogo } from "@/components/brand/logo"
import { useAuth } from "@/lib/auth"
import { useSiteConfig } from "@/lib/site-config"
import { useSpaceRoot } from "@/lib/space-theme"
import { cn } from "@/lib/utils"

const navItems = [
  { to: "/app/profile", label: "个人中心", icon: UserRound },
  { to: "/app/favorites", label: "我的收藏", icon: Heart },
  { to: "/app/trips", label: "我的行程", icon: MapPinned },
  { to: "/app/shares", label: "我的分享", icon: Send },
  { to: "/app/comments", label: "我的评论", icon: MessageSquare },
  { to: "/app/assets", label: "资源管理", icon: ImageIcon },
]

export default function UserLayout() {
  const { className: themeClass, style: themeStyle } = useSpaceRoot()
  const { auth } = useAuth()
  const site = useSiteConfig()
  const isAdmin = !!auth && (auth.roles?.includes("admin") || auth.role === "admin")
  return (
    <div className={cn("bg-portal-bg text-foreground flex h-svh overflow-hidden", themeClass)} style={themeStyle}>
      <aside className="bg-background/95 hidden h-full w-64 shrink-0 flex-col border-r md:flex">
        <div className="flex h-16 shrink-0 items-center gap-3 px-4">
          <BrandLogo size={32} />
          <div className="min-w-0">
            <Link to="/" className="block truncate font-semibold">
              {site.site_name}
            </Link>
            <p className="text-muted-foreground truncate text-xs">{site.site_subtitle}</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-3">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                  isActive ? "space-soft space-text font-medium" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )
              }
            >
              <item.icon className="size-4" />
              {item.label}
            </NavLink>
          ))}
          {isAdmin && (
            <NavLink
              to="/admin"
              className="text-muted-foreground hover:bg-muted hover:text-foreground mt-1 flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors"
            >
              <ShieldCheck className="size-4" />
              管理端
            </NavLink>
          )}
        </nav>
        <SidebarUser />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="bg-background/90 sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b px-3 md:hidden">
          {navItems.map((item) => (
            <Button key={item.to} asChild variant="ghost" size="sm" className="px-2">
              <NavLink to={item.to}>
                <item.icon className="size-4" />
                <span className="sr-only">{item.label}</span>
              </NavLink>
            </Button>
          ))}
        </div>
        <Outlet />
        <footer className="text-muted-foreground mt-auto border-t px-4 py-4 text-center text-xs">
          想继续探索？<Link to="/discover" className="space-text hover:underline">前往发现乡野</Link>
        </footer>
      </main>
    </div>
  )
}

