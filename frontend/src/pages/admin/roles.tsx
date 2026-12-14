import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { EllipsisVertical, Plus } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SiteHeader } from "@/components/admin/site-header"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"

interface Role {
  id: number
  code: string
  name: string
  description: string
  status: string
  menu_ids: number[]
  permission_ids: number[]
  user_count: number
}
interface MenuNode { id: number; parent_id: number | null; name: string }
interface Perm { id: number; code: string; name: string; module: string }

export default function AdminRoles() {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<any>({ id: 0, code: "", name: "", description: "" })
  const [grantRole, setGrantRole] = useState<Role | null>(null)
  const [menuIds, setMenuIds] = useState<number[]>([])
  const [permIds, setPermIds] = useState<number[]>([])

  const { data: roles = [] } = useQuery({ queryKey: ["admin", "roles"], queryFn: async () => (await api.get("/admin/roles")).data as Role[] })
  const { data: menus = [] } = useQuery({ queryKey: ["admin", "menus"], queryFn: async () => (await api.get("/admin/menus")).data as MenuNode[] })
  const { data: perms = [] } = useQuery({ queryKey: ["admin", "permissions"], queryFn: async () => (await api.get("/admin/permissions")).data as Perm[] })

  const save = useMutation({
    mutationFn: async (p: any) => (p.id ? api.patch(`/admin/roles/${p.id}`, p) : api.post("/admin/roles", p)),
    onSuccess: () => { toast.success("已保存"); setOpen(false); qc.invalidateQueries({ queryKey: ["admin", "roles"] }) },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })
  const grant = useMutation({
    mutationFn: async () => api.put(`/admin/roles/${grantRole!.id}/grants`, { menu_ids: menuIds, permission_ids: permIds }),
    onSuccess: () => { toast.success("权限已保存"); setGrantRole(null); qc.invalidateQueries({ queryKey: ["admin", "roles"] }) },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  function openGrant(role: Role) {
    setGrantRole(role)
    setMenuIds(role.menu_ids || [])
    setPermIds(role.permission_ids || [])
  }

  return (
    <>
      <SiteHeader title="角色管理" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">角色与权限</h2>
          <Button onClick={() => { setForm({ id: 0, code: "", name: "", description: "" }); setOpen(true) }}><Plus /> 新建角色</Button>
        </div>
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3 text-left font-medium">角色名称</th>
                <th className="p-3 text-left font-medium">编码</th>
                <th className="p-3 text-left font-medium">说明</th>
                <th className="p-3 text-left font-medium">用户数</th>
                <th className="p-3 text-left font-medium">状态</th>
                <th className="p-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.id} className="hover:bg-muted/50 border-t">
                  <td className="p-3 font-medium">{r.name}</td>
                  <td className="text-muted-foreground p-3">{r.code}</td>
                  <td className="text-muted-foreground p-3">{r.description || "—"}</td>
                  <td className="p-3">{r.user_count}</td>
                  <td className="p-3"><Badge variant={r.status === "active" ? "success" : "outline"}>{r.status === "active" ? "启用" : "停用"}</Badge></td>
                  <td className="p-3 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><EllipsisVertical className="size-4" /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openGrant(r)}>分配权限</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { setForm(r); setOpen(true) }}>编辑</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form.id ? "编辑角色" : "新建角色"}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <Input placeholder="角色编码（英文，如 editor）" value={form.code} disabled={!!form.id} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            <Input placeholder="角色名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input placeholder="说明" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button disabled={save.isPending || (!form.id && !form.code) || !form.name} onClick={() => save.mutate(form)}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!grantRole} onOpenChange={(v) => !v && setGrantRole(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>分配权限 · {grantRole?.name}</DialogTitle></DialogHeader>
          <div className="grid max-h-[60vh] gap-4 overflow-auto md:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-medium">菜单权限</p>
              <div className="grid gap-1">
                {menus.filter((m) => !m.parent_id).map((root) => (
                  <div key={root.id} className="grid gap-1">
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input type="checkbox" checked={menuIds.includes(root.id)} onChange={(e) => setMenuIds((s) => e.target.checked ? [...s, root.id] : s.filter((x) => x !== root.id))} />
                      {root.name}
                    </label>
                    <div className="ml-6 grid gap-1">
                      {menus.filter((m) => m.parent_id === root.id).map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={menuIds.includes(c.id)} onChange={(e) => setMenuIds((s) => e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id))} />
                          {c.name}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">操作权限</p>
              <div className="grid gap-1">
                {perms.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={permIds.includes(p.id)} onChange={(e) => setPermIds((s) => e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id))} />
                    <span>{p.name}</span>
                    <span className="text-muted-foreground text-xs">{p.code}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGrantRole(null)}>取消</Button>
            <Button disabled={grant.isPending} onClick={() => grant.mutate()}>保存权限</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
