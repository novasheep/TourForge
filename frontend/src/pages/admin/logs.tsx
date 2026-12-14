import { useQuery } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { api } from "@/lib/api"
import { AUDIT_ACTION, USER_ROLE, label } from "@/lib/dict"

interface AuditLog {
  id: number
  actor_user_id: number | null
  actor_role: string
  action: string
  target_type: string
  target_id: number | null
  detail_json: Record<string, any>
  created_at: string | null
}

const TARGET_LABEL: Record<string, string> = {
  user: "用户",
  village: "目的地",
  resource: "文旅资源",
  menu: "菜单",
  role: "角色",
  culture_document: "文化文档",
}

function formatTime(value: string | null) {
  if (!value) return "—"
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString("zh-CN", { hour12: false })
}

export default function AdminLogs() {
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin", "audit-logs"],
    queryFn: async () => (await api.get("/admin/audit-logs")).data as AuditLog[],
  })

  const columns: ColumnDef<AuditLog>[] = [
    {
      accessorKey: "created_at",
      header: "时间",
      cell: ({ row }) => <span className="text-muted-foreground whitespace-nowrap text-xs">{formatTime(row.original.created_at)}</span>,
    },
    {
      id: "actor",
      header: "操作者",
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <span className="text-xs">#{row.original.actor_user_id ?? "—"}</span>
          <Badge variant="outline">{label(USER_ROLE, row.original.actor_role, row.original.actor_role || "—")}</Badge>
        </div>
      ),
    },
    {
      accessorKey: "action",
      header: "操作",
      cell: ({ row }) => <span className="font-medium">{label(AUDIT_ACTION, row.original.action, row.original.action)}</span>,
    },
    {
      id: "target",
      header: "对象",
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {TARGET_LABEL[row.original.target_type] || row.original.target_type}
          {row.original.target_id != null ? ` #${row.original.target_id}` : ""}
        </span>
      ),
    },
    {
      id: "detail",
      header: "详情",
      cell: ({ row }) => (
        <span className="text-muted-foreground line-clamp-1 max-w-md text-xs">{JSON.stringify(row.original.detail_json)}</span>
      ),
    },
  ]

  return (
    <>
      <SiteHeader title="操作日志" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div>
          <h2 className="text-lg font-semibold">操作日志</h2>
          <p className="text-muted-foreground text-sm">记录数据修改、删除、核验与权限变更等关键操作（保留最近 100 条）</p>
        </div>
        <DataTable
          columns={columns}
          data={data}
          filterColumn="action"
          filterPlaceholder="按操作筛选…"
          emptyText={isLoading ? "加载中…" : "暂无操作日志"}
        />
      </div>
    </>
  )
}
