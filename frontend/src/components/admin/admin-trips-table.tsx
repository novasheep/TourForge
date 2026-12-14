import { useQuery } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/admin/data-table"
import { api } from "@/lib/api"

interface Row {
  id: number
  title: string
  destination: string
  days: number
  status: string
  mapReady: boolean
  created_at: string
}

const columns: ColumnDef<Row>[] = [
  {
    accessorKey: "title",
    header: "行程标题",
    cell: ({ row }) => <span className="line-clamp-1 font-medium">{row.original.title}</span>,
  },
  { accessorKey: "destination", header: "目的地", cell: ({ row }) => row.original.destination || "—" },
  { accessorKey: "days", header: "天数", cell: ({ row }) => `${row.original.days} 天` },
  {
    accessorKey: "status",
    header: "状态",
    cell: ({ row }) => (
      <Badge variant={row.original.status === "draft" ? "secondary" : "success"}>
        {row.original.status === "draft" ? "草稿" : "已保存"}
      </Badge>
    ),
  },
  {
    accessorKey: "mapReady",
    header: "专属地图",
    cell: ({ row }) => (
      <Badge variant={row.original.mapReady ? "success" : "outline"}>
        {row.original.mapReady ? "已生成" : "未生成"}
      </Badge>
    ),
  },
  { accessorKey: "created_at", header: "创建时间", cell: ({ row }) => (row.original.created_at || "").slice(0, 10) },
]

export function AdminTripsTable() {
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "trips"],
    queryFn: async () => {
      const { data } = await api.get("/admin/itineraries")
      return (data as any[]).map((it) => {
        const items = it.items || []
        const days = items.length ? Math.max(...items.map((i: any) => i.day || 1)) : 1
        return {
          id: it.id,
          title: it.title,
          destination: it.request_json?.destination || "",
          days,
          status: it.status,
          mapReady: !!it.map_url,
          created_at: it.created_at || "",
        } as Row
      })
    },
  })

  if (isLoading) return <div className="text-muted-foreground px-4 text-sm lg:px-6">正在加载行程数据…</div>

  return (
    <div className="@container/main">
      <DataTable
        columns={columns}
        data={data || []}
        filterColumn="title"
        filterPlaceholder="搜索行程标题…"
        emptyText="暂无行程记录"
      />
    </div>
  )
}
