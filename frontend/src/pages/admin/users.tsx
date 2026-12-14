import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { EllipsisVertical, Plus } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { MERCHANT_TYPE, USER_ROLE, USER_STATUS, label } from "@/lib/dict"
import { confirmDialog } from "@/components/common/confirm-dialog"

interface User {
  id: number
  username: string
  name: string
  role: string
  roles: string[]
  status: string
  merchant_id?: number | null
  merchant_ids?: number[]
  created_at?: string
}

interface Merchant {
  id: number
  name: string
  village_id: number
  merchant_type: string
  status: string
}

const ROLE_FILTERS = [
  { value: "", label: "全部用户" },
  { value: "user", label: "普通用户" },
  { value: "merchant", label: "经营者" },
  { value: "admin", label: "系统管理员" },
]

const emptyForm = {
  id: 0,
  username: "",
  password: "",
  name: "",
  role: "user",
  status: "active",
  merchant_id: "" as number | "",
}

function roleBadgeVariant(role: string) {
  if (role === "admin") return "default" as const
  if (role === "merchant") return "secondary" as const
  return "outline" as const
}

export default function AdminUsers() {
  const qc = useQueryClient()
  const { hasPermission } = useAuth()
  const canManage = hasPermission("system:user:manage")
  const [roleFilter, setRoleFilter] = useState("")
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<any>(emptyForm)
  const [pwdUser, setPwdUser] = useState<User | null>(null)
  const [newPassword, setNewPassword] = useState("")
  const [merchantUser, setMerchantUser] = useState<User | null>(null)
  const [selectedMerchants, setSelectedMerchants] = useState<number[]>([])

  const { data = [], isLoading } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => (await api.get("/admin/users")).data as User[],
  })
  const { data: merchants = [] } = useQuery({
    queryKey: ["admin", "merchants"],
    queryFn: async () => (await api.get("/admin/merchants")).data as Merchant[],
  })

  const merchantNames = useMemo(() => {
    const map = new Map(merchants.map((m) => [m.id, m.name]))
    return (ids?: number[]) => (ids && ids.length ? ids.map((id) => map.get(id) || `#${id}`) : [])
  }, [merchants])

  const save = useMutation({
    mutationFn: async (p: any) => {
      if (p.id) {
        await api.patch(`/admin/users/${p.id}`, { name: p.name, role: p.role, status: p.status })
      } else {
        await api.post("/admin/users", {
          username: p.username.trim(),
          password: p.password,
          name: p.name.trim() || p.username.trim(),
          role: p.role,
          status: p.status,
          merchant_id: p.role === "merchant" && p.merchant_id !== "" ? Number(p.merchant_id) : null,
        })
      }
    },
    onSuccess: () => {
      toast.success("已保存")
      setOpen(false)
      qc.invalidateQueries({ queryKey: ["admin", "users"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) =>
      api.patch(`/admin/users/${id}`, { status }),
    onSuccess: () => {
      toast.success("状态已更新")
      qc.invalidateQueries({ queryKey: ["admin", "users"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "更新失败"),
  })

  const resetPwd = useMutation({
    mutationFn: async () => api.post(`/admin/users/${pwdUser!.id}/password`, { password: newPassword }),
    onSuccess: () => {
      toast.success("密码已重置")
      setPwdUser(null)
      setNewPassword("")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "重置失败"),
  })

  const assignMerchant = useMutation({
    mutationFn: async ({ id, merchantIds }: { id: number; merchantIds: number[] }) =>
      api.put(`/admin/users/${id}/merchant-member`, { merchant_ids: merchantIds }),
    onSuccess: () => {
      toast.success("商户关联已更新")
      setMerchantUser(null)
      qc.invalidateQueries({ queryKey: ["admin", "users"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "更新失败"),
  })

  function openMerchantDialog(u: User) {
    setMerchantUser(u)
    setSelectedMerchants(u.merchant_ids || [])
  }

  function toggleMerchant(id: number) {
    setSelectedMerchants((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  }

  const filtered = useMemo(
    () => (roleFilter ? data.filter((u) => u.role === roleFilter) : data),
    [data, roleFilter],
  )

  const columns: ColumnDef<User>[] = [
    {
      accessorKey: "name",
      header: "昵称",
      cell: ({ row }) => <span className="font-medium">{row.original.name || "—"}</span>,
    },
    { accessorKey: "username", header: "账号" },
    {
      id: "role",
      header: "角色",
      cell: ({ row }) => (
        <Badge variant={roleBadgeVariant(row.original.role)}>{label(USER_ROLE, row.original.role, row.original.role)}</Badge>
      ),
    },
    {
      id: "merchant",
      header: "关联商户",
      cell: ({ row }) => {
        const names = merchantNames(row.original.merchant_ids)
        if (!names.length) return <span className="text-muted-foreground">未关联</span>
        return (
          <div className="flex flex-wrap gap-1">
            {names.map((n) => (
              <Badge key={n} variant="outline">{n}</Badge>
            ))}
          </div>
        )
      },
    },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => (
        <Badge variant={row.original.status === "active" ? "success" : "outline"}>
          {label(USER_STATUS, row.original.status)}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => {
        const u = row.original
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <EllipsisVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => {
                  setForm({ ...emptyForm, ...u })
                  setOpen(true)
                }}
              >
                编辑资料 / 角色
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={async () => {
                  if (u.status === "active") {
                    if (await confirmDialog({ title: `停用账号「${u.username}」？`, destructive: true })) setStatus.mutate({ id: u.id, status: "disabled" })
                  } else {
                    setStatus.mutate({ id: u.id, status: "active" })
                  }
                }}
              >
                {u.status === "active" ? "停用账号" : "启用账号"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setPwdUser(u)
                  setNewPassword("")
                }}
              >
                重置密码
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {merchants.length > 0 && (
                <DropdownMenuItem onClick={() => openMerchantDialog(u)}>
                  关联经营商户
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )
      },
    },
  ]

  return (
    <>
      <SiteHeader title="用户管理" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">用户管理</h2>
            <p className="text-muted-foreground text-sm">管理游客、经营者与平台管理员账号</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              className="border-input h-9 rounded-md border bg-transparent px-3 text-sm"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              {ROLE_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <Button
              disabled={!canManage}
              onClick={() => {
                setForm(emptyForm)
                setOpen(true)
              }}
            >
              <Plus /> 新建用户
            </Button>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={filtered}
          filterColumn="username"
          filterPlaceholder="搜索账号…"
          emptyText={isLoading ? "加载中…" : "暂无用户"}
        />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id ? "编辑用户" : "新建用户"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <Input
              placeholder="登录账号"
              value={form.username}
              disabled={!!form.id}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
            {!form.id && (
              <Input
                placeholder="初始密码（至少 6 位）"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            )}
            <Input placeholder="昵称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <select
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="user">普通游客</option>
                <option value="merchant">经营者</option>
                <option value="admin">平台管理员</option>
              </select>
              <select
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="active">启用</option>
                <option value="disabled">停用</option>
              </select>
            </div>
            {form.role === "merchant" && !form.id && (
              <select
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                value={form.merchant_id}
                onChange={(e) =>
                  setForm({ ...form, merchant_id: e.target.value === "" ? "" : Number(e.target.value) })
                }
              >
                <option value="">暂不关联商户</option>
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}
            {form.role === "merchant" && !!form.id && (
              <p className="text-muted-foreground text-xs">商户关联支持多选，请在列表操作中使用「关联经营商户」。</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button
              disabled={
                save.isPending ||
                (!form.id && (form.username.trim().length < 3 || form.password.length < 6)) ||
                (form.id && !form.name.trim())
              }
              onClick={() => save.mutate(form)}
            >
              {save.isPending ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!pwdUser} onOpenChange={(v) => !v && setPwdUser(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>重置密码 · {pwdUser?.username}</DialogTitle>
          </DialogHeader>
          <Input
            type="password"
            placeholder="新密码（至少 6 位）"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwdUser(null)}>
              取消
            </Button>
            <Button disabled={resetPwd.isPending || newPassword.length < 6} onClick={() => resetPwd.mutate()}>
              确认重置
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!merchantUser} onOpenChange={(v) => !v && setMerchantUser(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>关联经营商户 · {merchantUser?.username}</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">一个经营者可同时关联多个商户，勾选后保存。</p>
          <div className="grid max-h-[50vh] gap-1 overflow-auto">
            {merchants.length === 0 ? (
              <p className="text-muted-foreground text-sm">暂无可关联商户</p>
            ) : (
              merchants.map((m) => (
                <label key={m.id} className="hover:bg-muted/60 flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={selectedMerchants.includes(m.id)}
                    onChange={() => toggleMerchant(m.id)}
                  />
                  <span className="font-medium">{m.name}</span>
                  <span className="text-muted-foreground ml-auto text-xs">{label(MERCHANT_TYPE, m.merchant_type, m.merchant_type)}</span>
                </label>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMerchantUser(null)}>
              取消
            </Button>
            <Button
              disabled={assignMerchant.isPending}
              onClick={() => assignMerchant.mutate({ id: merchantUser!.id, merchantIds: selectedMerchants })}
            >
              {assignMerchant.isPending ? "保存中…" : "保存关联"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
