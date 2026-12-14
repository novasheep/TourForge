import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { EllipsisVertical } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { AVAILABILITY_STATUS, RESOURCE_TYPE, label } from "@/lib/dict"

interface ResourceRow {
  id: number
  name: string
  resource_type: string
  availability_status: string
  capacity: number
  remaining: number
  availability_note: string
}

const AVAIL_OPTIONS = ["open", "requires_confirmation", "full", "paused", "closed"]

export default function MerchantResources() {
  const qc = useQueryClient()
  const { hasPermission } = useAuth()
  const canManage = hasPermission("merchant:resource:manage")
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<any>(null)

  const { data = [], isLoading } = useQuery({
    queryKey: ["merchant", "resources"],
    queryFn: async () => (await api.get("/merchant/resources")).data as ResourceRow[],
  })

  const save = useMutation({
    mutationFn: async () =>
      api.patch(`/merchant/resources/${form.id}/availability`, {
        status: form.availability_status,
        capacity: Number(form.capacity) || 0,
        remaining: Number(form.remaining) || 0,
        note: form.availability_note || "",
      }),
    onSuccess: () => {
      toast.success("开放状态已更新")
      setOpen(false)
      qc.invalidateQueries({ queryKey: ["merchant", "resources"] })
      qc.invalidateQueries({ queryKey: ["merchant", "overview"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "更新失败"),
  })

  const columns: ColumnDef<ResourceRow>[] = [
    { accessorKey: "name", header: "资源名称", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: "resource_type", header: "类型", cell: ({ row }) => label(RESOURCE_TYPE, row.original.resource_type) },
    {
      accessorKey: "availability_status",
      header: "开放状态",
      cell: ({ row }) => (
        <Badge variant={row.original.availability_status === "open" ? "success" : row.original.availability_status === "closed" || row.original.availability_status === "full" ? "destructive" : "warning"}>
          {label(AVAILABILITY_STATUS, row.original.availability_status)}
        </Badge>
      ),
    },
    {
      id: "capacity",
      header: "容量 / 剩余",
      cell: ({ row }) => (
        <span className="tabular-nums">
          {row.original.capacity} / {row.original.remaining}
        </span>
      ),
    },
    {
      id: "note",
      header: "备注",
      cell: ({ row }) => <span className="text-muted-foreground line-clamp-1">{row.original.availability_note || "—"}</span>,
    },
  ]

  if (canManage) {
    columns.push({
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon">
              <EllipsisVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => {
                setForm({ ...row.original })
                setOpen(true)
              }}
            >
              维护开放状态
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    })
  }

  return (
    <>
      <SiteHeader title="资源维护" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div>
          <h2 className="text-lg font-semibold">资源维护</h2>
          <p className="text-muted-foreground text-sm">维护本商户资源的开放状态、容量与剩余名额；关闭 / 满员的资源不会进入游客行程。</p>
        </div>
        <DataTable columns={columns} data={data} emptyText={isLoading ? "加载中…" : "暂无可维护资源"} />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>维护开放状态 · {form?.name}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="grid gap-3">
              <div className="grid gap-2">
                <Label>开放状态</Label>
                <select
                  className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                  value={form.availability_status}
                  onChange={(e) => setForm({ ...form, availability_status: e.target.value })}
                >
                  {AVAIL_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {label(AVAILABILITY_STATUS, o)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-2">
                  <Label>容量</Label>
                  <Input type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>剩余名额</Label>
                  <Input type="number" value={form.remaining} onChange={(e) => setForm({ ...form, remaining: e.target.value })} />
                </div>
              </div>
              <div className="grid gap-2">
                <Label>备注</Label>
                <Input value={form.availability_note} onChange={(e) => setForm({ ...form, availability_note: e.target.value })} placeholder="如：需提前一天预约" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button disabled={save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
