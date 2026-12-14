import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { EllipsisVertical, Plus } from "lucide-react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { ImageUploader } from "@/components/ui/image-uploader"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { confirmDialog } from "@/components/common/confirm-dialog"

interface Village {
  id: number
  name: string
  province: string
  city: string
  district: string
  town: string
  description: string
  center_lng: number
  center_lat: number
  cover_image_url: string
  village_type: string
}

const empty = {
  id: 0, name: "", province: "", city: "", district: "", town: "",
  description: "", center_lng: 0, center_lat: 0, cover_image_url: "",
  village_type: "village",
}

export default function AdminVillages() {
  const qc = useQueryClient()
  const { hasPermission } = useAuth()
  const canManage = hasPermission("village:manage")
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<any>(empty)

  const { data = [], isLoading } = useQuery({
    queryKey: ["admin", "villages"],
    queryFn: async () => (await api.get("/admin/villages")).data as Village[],
  })

  const save = useMutation({
    mutationFn: async (payload: any) => {
      const { id, region_display, ...body } = payload
      if (id) await api.patch(`/admin/villages/${id}`, body)
      else await api.post("/admin/villages", body)
    },
    onSuccess: () => {
      toast.success("已保存")
      setOpen(false)
      qc.invalidateQueries({ queryKey: ["admin", "villages"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const remove = useMutation({
    mutationFn: async (id: number) => api.delete(`/admin/villages/${id}`),
    onSuccess: () => {
      toast.success("已删除")
      qc.invalidateQueries({ queryKey: ["admin", "villages"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "删除失败"),
  })

  const columns: ColumnDef<Village>[] = [
    {
      accessorKey: "name",
      header: "名称",
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    },
    {
      accessorKey: "type",
      header: "类型",
      cell: ({ row }) => <Badge variant="outline">{row.original.village_type === "scenic" ? "景区" : "村落"}</Badge>,
    },
    {
      accessorKey: "region",
      header: "所属地区",
      cell: ({ row }) =>
        [row.original.province, row.original.city, row.original.district]
          .filter(Boolean)
          .filter((v, i, a) => a.indexOf(v) === i)
          .join(" · ") || "—",
    },
    { accessorKey: "description", header: "简介", cell: ({ row }) => <span className="text-muted-foreground line-clamp-1">{row.original.description || "—"}</span> },
    {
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
            <DropdownMenuItem asChild>
              <Link to={`/admin/villages/${row.original.id}`}>查看详情</Link>
            </DropdownMenuItem>
            {canManage && (
              <DropdownMenuItem
                onClick={() => {
                  setForm({ ...empty, ...row.original })
                  setOpen(true)
                }}
              >
                编辑
              </DropdownMenuItem>
            )}
            {canManage && (
              <DropdownMenuItem
                className="text-destructive"
                onClick={async () => {
                  if (await confirmDialog({ title: `删除村落「${row.original.name}」？`, destructive: true })) remove.mutate(row.original.id)
                }}
              >
                删除
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ]

  return (
    <>
      <SiteHeader title="村落与景区" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">村落与景区</h2>
            <p className="text-muted-foreground text-sm">以村落、景区为核心的目的地管理</p>
          </div>
          <Button
            disabled={!canManage}
            onClick={() => {
              setForm(empty)
              setOpen(true)
            }}
          >
            <Plus /> 新建
          </Button>
        </div>
        <DataTable columns={columns} data={data} filterColumn="name" filterPlaceholder="搜索村落…" emptyText={isLoading ? "加载中…" : "暂无村落"} />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "编辑村落" : "新建村落"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <Input placeholder="名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <select
              className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
              value={form.village_type}
              onChange={(e) => setForm({ ...form, village_type: e.target.value })}
            >
              <option value="village">村落</option>
              <option value="scenic">景区</option>
            </select>
            <div className="grid grid-cols-3 gap-2">
              <Input placeholder="省份" value={form.province} onChange={(e) => setForm({ ...form, province: e.target.value })} />
              <Input placeholder="城市" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              <Input placeholder="区县" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
            </div>
            <Input placeholder="乡镇" value={form.town} onChange={(e) => setForm({ ...form, town: e.target.value })} />
            <textarea
              className="border-input rounded-md border p-2 text-sm"
              rows={3}
              placeholder="村落简介"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <div className="grid gap-2">
              <span className="text-sm font-medium">封面图片</span>
              <ImageUploader value={form.cover_image_url} onChange={(url) => setForm({ ...form, cover_image_url: url })} placeholder="上传封面图片" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button disabled={save.isPending || !form.name.trim()} onClick={() => save.mutate(form)}>
              {save.isPending ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
