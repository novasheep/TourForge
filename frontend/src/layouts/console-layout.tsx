import { Outlet } from "react-router-dom"
import { AppSidebar } from "@/components/admin/app-sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"

export default function ConsoleLayout() {
  return (
    <SidebarProvider>
      <AppSidebar basePath="/merchant" brandSub="经营工作台" />
      <SidebarInset>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}
