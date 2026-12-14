import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { INQUIRY_STATUS, label } from "@/lib/dict"

interface Inquiry {
  id: number
  visitor_name: string
  contact: string
  preferred_time: string
  people_count: number
  message: string
  status: string
  created_at?: string
}

const STATUS_OPTIONS = ["submitted", "contacted", "confirmed", "closed"]

function statusVariant(s: string) {
  if (s === "confirmed") return "success" as const
  if (s === "closed") return "outline" as const
  if (s === "contacted") return "secondary" as const
  return "warning" as const
}

export default function MerchantInquiries() {
  const qc = useQueryClient()
  const { data = [], isLoading } = useQuery({
    queryKey: ["merchant", "inquiries"],
    queryFn: async () => (await api.get("/inquiries")).data as Inquiry[],
  })

  const update = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => api.patch(`/inquiries/${id}`, { status }),
    onSuccess: () => {
      toast.success("咨询状态已更新")
      qc.invalidateQueries({ queryKey: ["merchant", "inquiries"] })
      qc.invalidateQueries({ queryKey: ["merchant", "overview"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "更新失败"),
  })

  const columns: ColumnDef<Inquiry>[] = [
    { accessorKey: "visitor_name", header: "游客", cell: ({ row }) => <span className="font-medium">{row.original.visitor_name || "匿名游客"}</span> },
    { accessorKey: "contact", header: "联系方式", cell: ({ row }) => row.original.contact || "—" },
    { accessorKey: "preferred_time", header: "期望时间", cell: ({ row }) => row.original.preferred_time || "—" },
    { accessorKey: "people_count", header: "人数", cell: ({ row }) => `${row.original.people_count} 人` },
    { accessorKey: "message", header: "备注", cell: ({ row }) => <span className="text-muted-foreground line-clamp-1">{row.original.message || "—"}</span> },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => <Badge variant={statusVariant(row.original.status)}>{label(INQUIRY_STATUS, row.original.status)}</Badge>,
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm">
              流转状态
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {STATUS_OPTIONS.map((s) => (
              <DropdownMenuItem key={s} disabled={s === row.original.status} onClick={() => update.mutate({ id: row.original.id, status: s })}>
                标记为{label(INQUIRY_STATUS, s)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ]

  return (
    <>
      <SiteHeader title="咨询记录" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div>
          <h2 className="text-lg font-semibold">咨询记录</h2>
          <p className="text-muted-foreground text-sm">查看并流转本商户的游客体验咨询。</p>
        </div>
        <DataTable columns={columns} data={data} emptyText={isLoading ? "加载中…" : "暂无咨询记录"} />
      </div>
    </>
  )
}
