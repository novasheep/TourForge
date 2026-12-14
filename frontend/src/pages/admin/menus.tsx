import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronRight, EllipsisVertical, Plus } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SiteHeader } from "@/components/admin/site-header"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { MENU_TYPE, label } from "@/lib/dict"
import { confirmDialog } from "@/components/common/confirm-dialog"

interface MenuNode {
  id: number
  parent_id: number | null
  name: string
  menu_type: string
  icon: string
  path: string
  permission_code: string
  order_no: number
  visible: boolean
  status: string
}

const empty = { id: 0, parent_id: null as number | null, name: "", menu_type: "page", icon: "", path: "", permission_code: "", order_no: 0, visible: true, status: "active" }

export default function AdminMenus() {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<any>(empty)
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set())

  const { data = [], isLoading } = useQuery({
    queryKey: ["admin", "menus"],
    queryFn: async () => (await api.get("/admin/menus")).data as MenuNode[],
  })

  const save = useMutation({
    mutationFn: async (p: any) =>
      p.id ? api.patch(`/admin/menus/${p.id}`, p) : api.post("/admin/menus", p),
    onSuccess: () => {
      toast.success("已保存")
      setOpen(false)
      qc.invalidateQueries({ queryKey: ["admin", "menus"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })
  const remove = useMutation({
    mutationFn: async (id: number) => api.delete(`/admin/menus/${id}`),
    onSuccess: () => {
      toast.success("已删除")
      qc.invalidateQueries({ queryKey: ["admin", "menus"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "删除失败"),
  })

  const roots = data.filter((m) => !m.parent_id)
  const childrenOf = (id: number) => data.filter((m) => m.parent_id === id)

  function Row({ m, depth }: { m: MenuNode; depth: number }) {
    const kids = childrenOf(m.id)
    const hasKids = kids.length > 0
    const isCollapsed = collapsed.has(m.id)
    return (
      <>
        <div className="hover:bg-muted/50 flex items-center gap-2 border-b px-4 py-2.5" style={{ paddingLeft: 16 + depth * 24 }}>
          {hasKids ? (
            <button onClick={() => setCollapsed((s) => { const n = new Set(s); n.has(m.id) ? n.delete(m.id) : n.add(m.id); return n })}>
              <ChevronRight className={`size-4 transition-transform ${!isCollapsed ? "rotate-90" : ""}`} />
            </button>
          ) : (
            <span className="w-4" />
          )}
          <span className="font-medium">{m.name}</span>
          <Badge variant="outline">{label(MENU_TYPE, m.menu_type)}</Badge>
          <span className="text-muted-foreground text-xs">{m.path}</span>
          {!m.visible && <Badge variant="secondary">隐藏</Badge>}
          {m.status !== "active" && <Badge variant="destructive">停用</Badge>}
          <div className="ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><EllipsisVertical className="size-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => { setForm({ ...empty, ...m }); setOpen(true) }}>编辑</DropdownMenuItem>
                <DropdownMenuItem onClick={() => { setForm({ ...empty, parent_id: m.id }); setOpen(true) }}>添加子菜单</DropdownMenuItem>
                <DropdownMenuItem className="text-destructive" onClick={async () => { if (await confirmDialog({ title: `删除菜单「${m.name}」？`, destructive: true })) remove.mutate(m.id) }}>删除</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {hasKids && !isCollapsed && kids.map((k) => <Row key={k.id} m={k} depth={depth + 1} />)}
      </>
    )
  }

  return (
    <>
      <SiteHeader title="菜单管理" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">菜单管理</h2>
            <p className="text-muted-foreground text-sm">目录 / 页面菜单 / 按钮权限，可控制显示与启用</p>
          </div>
          <Button onClick={() => { setForm(empty); setOpen(true) }}><Plus /> 新建菜单</Button>
        </div>
        <div className="overflow-hidden rounded-lg border">
          {isLoading ? (
            <div className="text-muted-foreground p-6 text-center text-sm">加载中…</div>
          ) : (
            roots.map((m) => <Row key={m.id} m={m} depth={0} />)
          )}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form.id ? "编辑菜单" : "新建菜单"}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <Input placeholder="菜单名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <select className="border-input h-9 rounded-md border px-2 text-sm" value={form.menu_type} onChange={(e) => setForm({ ...form, menu_type: e.target.value })}>
                <option value="dir">目录</option>
                <option value="page">页面菜单</option>
                <option value="button">按钮权限</option>
              </select>
              <Input type="number" placeholder="排序" value={form.order_no} onChange={(e) => setForm({ ...form, order_no: Number(e.target.value) })} />
            </div>
            <Input placeholder="路由地址，如 /admin/resources" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} />
            <Input placeholder="图标名（lucide），如 LayoutDashboard" value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} />
            <Input placeholder="权限码，如 resource:manage" value={form.permission_code} onChange={(e) => setForm({ ...form, permission_code: e.target.value })} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.visible} onChange={(e) => setForm({ ...form, visible: e.target.checked })} /> 菜单可见
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.status === "active"} onChange={(e) => setForm({ ...form, status: e.target.checked ? "active" : "disabled" })} /> 启用
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button disabled={save.isPending || !form.name.trim()} onClick={() => save.mutate(form)}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
