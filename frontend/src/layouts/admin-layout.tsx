import { Outlet } from "react-router-dom"
import { AppSidebar } from "@/components/admin/app-sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { useAdminThemeClass } from "@/lib/admin-theme"
import { cn } from "@/lib/utils"

export default function AdminLayout() {
  const adminClass = useAdminThemeClass()
  return (
    <div className={cn("min-h-svh bg-background text-foreground", adminClass)}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
    </div>
  )
}
