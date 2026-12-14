import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { api } from "@/lib/api"

interface Resource {
  id: number
  name: string
  resource_type: string
  village_id: number
  verification_status: string
  availability_status: string
}

const STATUS_LABEL: Record<string, string> = {
  pending: "待核验",
  source_confirmed: "来源已确认",
  pending_operation: "运营待确认",
  verified: "已核验",
  rejected: "已驳回",
}

export default function AdminReviews() {
  const qc = useQueryClient()
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin", "resources"],
    queryFn: async () => (await api.get("/admin/resources")).data as Resource[],
  })

  const review = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) =>
      api.patch(`/admin/resources/${id}/review`, { verification_status: status }),
    onSuccess: () => {
      toast.success("审核状态已更新")
      qc.invalidateQueries({ queryKey: ["admin", "resources"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "操作失败"),
  })

  const columns: ColumnDef<Resource>[] = [
    { accessorKey: "name", header: "资源名称", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: "resource_type", header: "类型" },
    { accessorKey: "village_id", header: "村落 ID" },
    {
      accessorKey: "verification_status",
      header: "核验状态",
      cell: ({ row }) => (
        <Badge variant={row.original.verification_status === "verified" ? "success" : row.original.verification_status === "rejected" ? "destructive" : "warning"}>
          {STATUS_LABEL[row.original.verification_status] || row.original.verification_status}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "审核",
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => review.mutate({ id: row.original.id, status: "verified" })}>通过</Button>
          <Button variant="ghost" size="sm" onClick={() => review.mutate({ id: row.original.id, status: "source_confirmed" })}>来源确认</Button>
          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => review.mutate({ id: row.original.id, status: "rejected" })}>驳回</Button>
        </div>
      ),
    },
  ]

  return (
    <>
      <SiteHeader title="待办与审核" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <h2 className="text-lg font-semibold">文旅资源审核</h2>
        <DataTable columns={columns} data={data} filterColumn="name" filterPlaceholder="搜索资源…" emptyText={isLoading ? "加载中…" : "暂无资源"} />
      </div>
    </>
  )
}
