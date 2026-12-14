import { useQuery } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { api } from "@/lib/api"
import { REVIEW_STATUS } from "@/lib/dict"

interface Doc {
  id: number
  title: string
  village_id: number
  village_name?: string
  review_status: string
  source_url: string
  created_at: string
}

export default function AdminLibrary() {
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin", "culture-docs"],
    queryFn: async () => (await api.get("/admin/culture-documents")).data as Doc[],
  })

  const { data: villages = [] } = useQuery({
    queryKey: ["admin", "village-options"],
    queryFn: async () => (await api.get("/villages/search")).data as { id: number; name: string }[],
  })

  const columns: ColumnDef<Doc>[] = [
    { accessorKey: "title", header: "文档标题", cell: ({ row }) => <span className="font-medium">{row.original.title}</span> },
    {
      accessorKey: "village_id",
      header: "关联村落",
      cell: ({ row }) => row.original.village_name || villages.find((v) => v.id === row.original.village_id)?.name || "—",
    },
    {
      accessorKey: "review_status",
      header: "审核状态",
      cell: ({ row }) => <Badge variant={row.original.review_status === "approved" || row.original.review_status === "reviewed" ? "success" : "warning"}>{REVIEW_STATUS[row.original.review_status] || row.original.review_status || "未知"}</Badge>,
    },
    { accessorKey: "created_at", header: "创建时间", cell: ({ row }) => (row.original.created_at || "").slice(0, 10) },
  ]

  return (
    <>
      <SiteHeader title="内容资源库" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <h2 className="text-lg font-semibold">内容资源库</h2>
        <p className="text-muted-foreground text-sm">平台全部文化文档与资料（增删改在「文化知识库」中维护）。</p>
        <DataTable columns={columns} data={data} filterColumn="title" filterPlaceholder="搜索标题…" emptyText={isLoading ? "加载中…" : "暂无内容"} />
      </div>
    </>
  )
}

