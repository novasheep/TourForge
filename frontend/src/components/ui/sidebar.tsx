import * as React from "react"
import { PanelLeft } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

interface SidebarContextValue {
  open: boolean
  setOpen: (v: boolean) => void
  toggle: () => void
  isMobile: boolean
  openMobile: boolean
  setOpenMobile: (v: boolean) => void
}

const SidebarContext = React.createContext<SidebarContextValue | null>(null)

export function useSidebar() {
  const ctx = React.useContext(SidebarContext)
  if (!ctx) throw new Error("useSidebar must be used within SidebarProvider")
  return ctx
}

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(true)
  const [openMobile, setOpenMobile] = React.useState(false)
  const [isMobile, setIsMobile] = React.useState(false)

  React.useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768)
    onResize()
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  const value: SidebarContextValue = {
    open,
    setOpen,
    toggle: () => (isMobile ? setOpenMobile((v) => !v) : setOpen((v) => !v)),
    isMobile,
    openMobile,
    setOpenMobile,
  }
  return (
    <SidebarContext.Provider value={value}>
      <div className="flex min-h-svh w-full">{children}</div>
    </SidebarContext.Provider>
  )
}

export function Sidebar({ children, className }: { children: React.ReactNode; className?: string }) {
  const { open, isMobile, openMobile, setOpenMobile } = useSidebar()
  const expanded = isMobile ? openMobile : open
  return (
    <>
      {isMobile && openMobile && (
        <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setOpenMobile(false)} aria-hidden />
      )}
      <aside
        data-state={expanded ? "expanded" : "collapsed"}
        className={cn(
          "bg-sidebar text-sidebar-foreground flex flex-col border-r transition-all duration-200",
          isMobile ? "fixed inset-y-0 left-0 z-50 w-[--sidebar-width]" : "sticky top-0 h-svh",
          expanded ? "w-64" : "w-0 overflow-hidden border-r-0",
          className,
        )}
      >
        <div className="flex h-full w-64 flex-col">{children}</div>
      </aside>
    </>
  )
}

export function SidebarInset({ children, className }: { children: React.ReactNode; className?: string }) {
  return <main className={cn("flex min-h-svh flex-1 flex-col", className)}>{children}</main>
}

export function SidebarTrigger({ className }: { className?: string }) {
  const { toggle } = useSidebar()
  return (
    <Button variant="ghost" size="icon" className={cn("size-7", className)} onClick={toggle} title="切换侧边栏">
      <PanelLeft />
    </Button>
  )
}

export function SidebarHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-2 p-2", className)}>{children}</div>
}

export function SidebarContent({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex min-h-0 flex-1 flex-col gap-2 overflow-auto", className)}>{children}</div>
}

export function SidebarFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mt-auto flex flex-col gap-2 p-2", className)}>{children}</div>
}

export function SidebarGroup({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex w-full min-w-0 flex-col p-2", className)}>{children}</div>
}

export function SidebarGroupLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("text-sidebar-foreground/70 flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium", className)}>
      {children}
    </div>
  )
}

export function SidebarGroupContent({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("w-full text-sm", className)}>{children}</div>
}

export function SidebarMenu({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("flex w-full min-w-0 flex-col gap-1", className)}>{children}</ul>
}

export function SidebarMenuItem({ children, className }: { children: React.ReactNode; className?: string }) {
  return <li className={cn("group/menu-item relative", className)}>{children}</li>
}
