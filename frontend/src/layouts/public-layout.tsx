import { useEffect, useState } from "react"
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom"
import { LayoutGrid, LogOut, Menu, ShieldCheck, Sparkles, UserRound, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ThemeSwitcher } from "@/components/portal/theme-switcher"
import { BrandLogo } from "@/components/brand/logo"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useAuth } from "@/lib/auth"
import { useSiteConfig } from "@/lib/site-config"
import { useThemeClass } from "@/lib/theme"
import { cn } from "@/lib/utils"

import { useI18n } from "@/lib/i18n"
import { Globe } from "lucide-react"

const NAV: { to: string; key: string; end?: boolean }[] = [
  { to: "/", key: "nav.home", end: true },
  { to: "/discover", key: "nav.discover" },
  { to: "/community", key: "nav.community" },
]

/** 公开旅行门户布局：顶部导航（移动端收纳为菜单）+ 内容 + 页脚。 */
export default function PublicLayout() {
  const { t, locale, toggleLocale } = useI18n()
  const { auth, logout } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  // 目的地详情页：导航叠在大图上（透明），滚动后恢复实底
  const overHero = /^\/destinations\/[^/]+$/.test(pathname)

  // 切换路由时关闭移动端菜单
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [pathname])

  const meTo = auth?.token ? "/app/profile" : "/login"
  const isAdmin = !!auth && (auth.roles?.includes("admin") || auth.role === "admin")
  const site = useSiteConfig()
  const themeClass = useThemeClass()
  const transparent = overHero && !scrolled

  return (
    <div className={cn("portal-scroll flex min-h-svh flex-col bg-portal-bg text-portal-ink", themeClass)}>
      <header
        className={cn(
          "sticky top-0 z-40 transition-colors",
          transparent ? "border-b border-transparent" : "border-b border-portal-line/70 bg-portal-bg/85 backdrop-blur-md",
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <Link to="/" className="portal-ring flex items-center gap-2.5 rounded-md">
            <BrandLogo size={32} />
            <span className={cn("text-[17px] font-semibold tracking-tight", transparent && "text-white")}>{site.site_name}</span>
          </Link>

          {/* 桌面导航 */}
          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "portal-ring rounded-md px-3.5 py-2 text-[15px] transition-colors",
                    transparent
                      ? "text-white/85 hover:text-white"
                      : isActive
                        ? "text-portal-ink font-medium"
                        : "text-portal-warmgray hover:text-portal-ink",
                  )
                }
              >
                {t(item.key)}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <Link
              to="/app/ai"
              className={cn(
                "portal-ring hidden items-center gap-1.5 rounded-full px-3.5 py-2 text-[15px] transition-colors sm:inline-flex",
                transparent ? "text-white hover:bg-white/15" : "text-portal-forest hover:bg-portal-forest/8",
              )}
            >
              <Sparkles className="size-4" />
              {t("nav.ai")}
            </Link>
            <ThemeSwitcher light={transparent} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "portal-ring grid size-9 place-items-center rounded-full transition-colors",
                    transparent ? "text-white hover:bg-white/15" : "text-portal-warmgray hover:bg-portal-forest/8 hover:text-portal-ink",
                  )}
                  aria-label="账号菜单"
                >
                  <UserRound className="size-4.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                {auth?.token && <div className="mb-1 flex items-center gap-3 border-b px-3 py-3" aria-label="当前登录用户">
                  <Avatar className="size-10">
                    <AvatarImage src={auth.avatarUrl || undefined} alt={auth.name || auth.username} />
                    <AvatarFallback>{(auth.name || auth.username || "用户").slice(0, 2)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" title={auth.name || auth.username}>{auth.name || auth.username}</p>
                    <p className="text-muted-foreground truncate text-xs" title={auth.username}>@{auth.username}</p>
                    <p className="text-muted-foreground mt-0.5 text-xs">{isAdmin ? "系统管理员" : auth.roles?.includes("merchant") || auth.role === "merchant" ? "经营者" : "普通用户"}</p>
                  </div>
                </div>}
                <DropdownMenuItem asChild>
                  <Link to={auth?.token ? "/app/profile" : "/login"}>
                    <UserRound className="size-4" /> {auth?.token ? (locale === "zh" ? "个人主页" : "Profile") : t("footer.login")}
                  </Link>
                </DropdownMenuItem>
                {auth?.token && (
                  <DropdownMenuItem asChild>
                    <Link to="/app/profile">
                      <LayoutGrid className="size-4" /> {locale === "zh" ? "我的管理" : "Workspace"}
                    </Link>
                  </DropdownMenuItem>
                )}
                {isAdmin && (
                  <DropdownMenuItem asChild>
                    <Link to="/admin">
                      <ShieldCheck className="size-4" /> {t("nav.admin")}
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={toggleLocale}>
                  <Globe className="size-4" /> {locale === "zh" ? "语言：中文（切换 English）" : "Language: English (切换中文)"}
                </DropdownMenuItem>
                {auth?.token && (
                  <DropdownMenuItem
                    className="text-destructive"
                    onClick={() => {
                      logout()
                      navigate("/")
                    }}
                  >
                    <LogOut className="size-4" /> {t("nav.logout")}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <button
              type="button"
              className={cn("portal-ring grid size-9 place-items-center rounded-md md:hidden", transparent ? "text-white" : "text-portal-ink")}
              aria-label={menuOpen ? "关闭菜单" : "打开菜单"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>

        {/* 移动端菜单 */}
        {menuOpen && (
          <nav className="border-t border-portal-line/70 bg-portal-bg px-5 py-3 md:hidden">
            {[...NAV, { to: "/app/ai", key: "nav.ai" }].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className="block rounded-md px-3 py-2.5 text-[15px] text-portal-ink/85 hover:bg-portal-forest/8"
              >
                {t(item.key)}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-16 border-t border-portal-line/70 bg-portal-bg">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between md:px-8">
          <div>
            <div className="flex items-center gap-2.5">
              <BrandLogo size={26} />
              <span className="font-semibold tracking-tight">{site.site_name}</span>
            </div>
            <p className="mt-2 max-w-sm text-sm leading-6 text-portal-warmgray">
              {site.site_subtitle}·发现山川村落里的故事，让 AI 陪你规划下一段旅行。
            </p>
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm text-portal-warmgray">
            <div className="grid gap-2">
              <span className="text-portal-ink/70">{t("footer.explore")}</span>
              <Link to="/discover" className="portal-ring rounded transition-colors hover:text-portal-ink">{t("nav.discover")}</Link>
              <Link to="/community" className="portal-ring rounded transition-colors hover:text-portal-ink">{t("nav.community")}</Link>
            </div>
            <div className="grid gap-2">
              <span className="text-portal-ink/70">{t("footer.services")}</span>
              <Link to="/app/ai" className="portal-ring rounded transition-colors hover:text-portal-ink">{t("footer.ai_plan")}</Link>
              <Link to="/app/trips" className="portal-ring rounded transition-colors hover:text-portal-ink">{t("footer.my_trips")}</Link>
              <Link to="/app/favorites" className="portal-ring rounded transition-colors hover:text-portal-ink">{t("footer.favorites")}</Link>
            </div>
            <div className="grid gap-2">
              <span className="text-portal-ink/70">{t("footer.account")}</span>
              <Link to={meTo} className="portal-ring rounded transition-colors hover:text-portal-ink">{auth?.token ? t("nav.itineraries") : t("footer.login")}</Link>
            </div>
          </div>
        </div>
        <div className="border-t border-portal-line/60 py-5 text-center text-xs text-portal-warmgray">
          © {new Date().getFullYear()} {site.site_name} · {site.site_subtitle}
        </div>
      </footer>
    </div>
  )
}

/** 需要登录才能进入的门户入口统一用这个按钮（未登录跳登录并回跳）。 */
export function PortalAuthLink({ to, children, className }: { to: string; children: React.ReactNode; className?: string }) {
  const { auth } = useAuth()
  return (
    <Button asChild className={className}>
      <Link to={auth?.token ? to : `/login?redirect=${encodeURIComponent(to)}`}>{children}</Link>
    </Button>
  )
}
