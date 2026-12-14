import { useQuery } from "@tanstack/react-query"
import { NavLink, useLocation } from "react-router-dom"
import {
  BookOpen,
  Bot,
  ChartArea,
  Circle,
  FileText,
  Image as ImageIcon,
  Landmark,
  LayoutDashboard,
  ListChecks,
  ListTree,
  Map,
  MessagesSquare,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  Users,
  Workflow,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { NavUser } from "@/components/admin/nav-user"
import { BrandLogo } from "@/components/brand/logo"
import { useSiteConfig } from "@/lib/site-config"
import { api } from "@/lib/api"

interface MenuNode {
  id: number
  parent_id: number | null
  name: string
  icon: string
  path: string
  menu_type: string
  order_no: number
}

const ICON_BY_NAME: Record<string, LucideIcon> = {
  LayoutDashboard,
  ChartArea,
  Map,
  FileText,
  ListChecks,
  ListTree,
  Users,
  ShieldCheck,
  BookOpen,
  Bot,
  Image: ImageIcon,
  Settings,
  Landmark,
  ScrollText,
  Store,
  MessagesSquare,
  Workflow,
}

function iconFor(item: MenuNode): LucideIcon {
  return ICON_BY_NAME[item.icon] || Circle
}

function MenuLink({ item, active }: { item: MenuNode; active: boolean }) {
  const Icon = iconFor(item)
  return (
    <NavLink
      to={item.path}
      className={cn(
        "peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-none transition-colors",
        "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        active && "bg-sidebar-accent text-sidebar-accent-foreground font-medium",
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="truncate">{item.name}</span>
    </NavLink>
  )
}

export function AppSidebar({ basePath = "/admin", brandSub = "" }: { basePath?: string; brandSub?: string }) {
  const { pathname } = useLocation()
  const site = useSiteConfig()
  const { data = [] } = useQuery({
    queryKey: ["my-menus"],
    queryFn: async () => (await api.get("/admin/menus/my")).data as MenuNode[],
  })

  // 只保留当前工作台（后台 / 经营者）下的菜单
  const scoped = data.filter((m) => m.menu_type === "dir" || (m.path && m.path.startsWith(basePath)))
  const pages = scoped.filter((m) => m.menu_type === "page" && m.path)
  const groups = scoped.filter((m) => m.menu_type === "dir")
  const grouped = groups
    .map((g) => ({ group: g, items: pages.filter((p) => p.parent_id === g.id) }))
    .filter((entry) => entry.items.length > 0)
  const orphans = pages.filter((p) => !groups.some((g) => g.id === p.parent_id))

  return (
    <Sidebar>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <NavLink to={basePath} className="flex items-center gap-2 p-2">
              <BrandLogo size={32} />
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{site.site_name}</span>
                {brandSub && <span className="text-muted-foreground truncate text-xs">{brandSub}</span>}
              </div>
            </NavLink>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {grouped.map(({ group, items }) => (
          <SidebarGroup key={group.id}>
            <SidebarGroupLabel>{group.name}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.map((item) => (
                  <SidebarMenuItem key={item.id}>
                    <MenuLink item={item} active={pathname === item.path} />
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}

        {orphans.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>其他</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {orphans.map((item) => (
                  <SidebarMenuItem key={item.id}>
                    <MenuLink item={item} active={pathname === item.path} />
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  )
}
