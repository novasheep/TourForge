import { useQuery } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { api } from "@/lib/api"

interface Merchant {
  id: number
  village_id: number
  name: string
  merchant_type: string
  status: string
  description: string
}

export default function AdminMerchants() {
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin", "merchants"],
    queryFn: async () => (await api.get("/admin/merchants")).data as Merchant[],
  })

  const columns: ColumnDef<Merchant>[] = [
    { accessorKey: "name", header: "经营主体", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: "merchant_type", header: "类型" },
    { accessorKey: "village_id", header: "所属村落" },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => <Badge variant={row.original.status === "active" ? "success" : "outline"}>{row.original.status || "—"}</Badge>,
    },
    {
      accessorKey: "description",
      header: "说明",
      cell: ({ row }) => <span className="text-muted-foreground line-clamp-1 text-xs">{row.original.description || "—"}</span>,
    },
  ]

  return (
    <>
      <SiteHeader title="经营主体" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <h2 className="text-lg font-semibold">经营主体</h2>
        <DataTable columns={columns} data={data} filterColumn="name" filterPlaceholder="搜索经营主体…" emptyText={isLoading ? "加载中…" : "暂无经营主体"} />
      </div>
    </>
  )
}
