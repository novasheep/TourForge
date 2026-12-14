import { useMemo, useState } from "react"
import { useParams, Link } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { ArrowLeft, EllipsisVertical, Image as ImageIcon, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { useSiteConfig } from "@/lib/site-config"
import { cn } from "@/lib/utils"
import { MERCHANT_STATUS, MERCHANT_TYPE, RESOURCE_TYPE, VERIFY_STATUS, label } from "@/lib/dict"
import { confirmDialog } from "@/components/common/confirm-dialog"

interface Village {
  id: number
  name: string
  province: string
  city: string
  district: string
  town: string
  description: string
  cover_image_url: string
  village_type: string
  center_lng: number
  center_lat: number
  amap_poi_id: string
}

interface ResourceRow {
  id: number
  name: string
  resource_type: string
  description: string
  cover_image_url: string
  verification_status: string
  is_active: boolean
  merchant_id: number | null
  merchant_ids: number[]
  merchant_names: string[]
  duration_minutes: number
  estimated_cost: number
  longitude: number
  latitude: number
  amap_poi_id: string
}

interface MerchantRow {
  id: number
  name: string
  merchant_type: string
  status: string
  description: string
}

interface Detail {
  village: Village
  resources: ResourceRow[]
  merchants: MerchantRow[]
}

function regionText(v: Village) {
  return Array.from(new Set([v.province, v.city, v.district, v.town].filter(Boolean))).join(" · ") || "—"
}

function verifyVariant(s: string) {
  if (s === "verified") return "success" as const
  if (s === "rejected") return "destructive" as const
  return "warning" as const
}

export default function AdminVillageDetail() {
  const { id } = useParams()
  const villageId = Number(id)
  const qc = useQueryClient()
  const siteConfig = useSiteConfig()

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "village-detail", villageId],
    queryFn: async () => (await api.get(`/admin/villages/${villageId}/detail`)).data as Detail,
    enabled: !!villageId,
  })

  const genStops = useMutation({
    mutationFn: async (vid: number) =>
      (await api.post(`/admin/villages/${vid}/generate-descriptions`, {}, { timeout: 300000 })).data as { updated: number },
    onSuccess: (res) => {
      toast.success(`已为 ${res.updated} 个景点生成文案`)
      qc.invalidateQueries({ queryKey: ["admin", "village-detail", villageId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "生成失败"),
  })

  const genIntro = useMutation({
    mutationFn: async (vid: number) =>
      (await api.post(`/admin/villages/${vid}/generate-intro`, {}, { timeout: 180000 })).data as { description: string },
    onSuccess: () => {
      toast.success("已生成村落介绍")
      qc.invalidateQueries({ queryKey: ["admin", "village-detail", villageId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "生成失败"),
  })

  const review = useMutation({
    mutationFn: async ({ rid, status }: { rid: number; status: string }) =>
      api.patch(`/admin/resources/${rid}/review`, { verification_status: status }),
    onSuccess: () => {
      toast.success("核验状态已更新")
      qc.invalidateQueries({ queryKey: ["admin", "village-detail", villageId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "更新失败"),
  })

  const batchReview = useMutation({
    mutationFn: async ({ ids, status }: { ids: number[]; status: string }) => {
      for (const rid of ids) await api.patch(`/admin/resources/${rid}/review`, { verification_status: status })
    },
    onSuccess: (_d, vars) => {
      toast.success(`已核验 ${vars.ids.length} 个资源`)
      qc.invalidateQueries({ queryKey: ["admin", "village-detail", villageId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "批量核验失败"),
  })

  const resourceColumns: ColumnDef<ResourceRow>[] = useMemo(
    () => [
      { accessorKey: "name", header: "资源名称", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
      { accessorKey: "resource_type", header: "类型", cell: ({ row }) => label(RESOURCE_TYPE, row.original.resource_type) },
      { id: "merchant", header: "经营商户", cell: ({ row }) => (row.original.merchant_names || []).join("、") || "未关联" },
      {
        accessorKey: "verification_status",
        header: "核验状态",
        cell: ({ row }) => (
          <Badge variant={verifyVariant(row.original.verification_status)}>
            {label(VERIFY_STATUS, row.original.verification_status)}
          </Badge>
        ),
      },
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
                <Link to={`/admin/resources/${row.original.id}`}>查看详情</Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => review.mutate({ rid: row.original.id, status: "verified" })}>
                核验通过
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => review.mutate({ rid: row.original.id, status: "source_confirmed" })}>
                来源确认
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive"
                onClick={async () => {
                  if (await confirmDialog({ title: `驳回资源「${row.original.name}」？`, destructive: true })) review.mutate({ rid: row.original.id, status: "rejected" })
                }}
              >
                驳回
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    [review],
  )

  const merchantColumns: ColumnDef<MerchantRow>[] = [
    { accessorKey: "name", header: "商户名称", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: "merchant_type", header: "类型", cell: ({ row }) => label(MERCHANT_TYPE, row.original.merchant_type) },
    {
      accessorKey: "status",
      header: "经营状态",
      cell: ({ row }) => (
        <Badge variant={row.original.status === "active" ? "success" : "outline"}>
          {label(MERCHANT_STATUS, row.original.status)}
        </Badge>
      ),
    },
    { accessorKey: "description", header: "简介", cell: ({ row }) => <span className="text-muted-foreground line-clamp-1">{row.original.description || "—"}</span> },
  ]

  if (isLoading) {
    return (
      <>
        <SiteHeader title="目的地详情" />
        <div className="text-muted-foreground p-10 text-center text-sm">加载中…</div>
      </>
    )
  }
  if (!data) {
    return (
      <>
        <SiteHeader title="目的地详情" />
        <div className="text-muted-foreground p-10 text-center text-sm">未找到该村落或景区</div>
      </>
    )
  }

  const v = data.village
  const pendingResources = data.resources.filter((r) => r.verification_status !== "verified")

  return (
    <>
      <SiteHeader title={v.name} />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/admin/resources">
              <ArrowLeft /> 返回文旅资源管理
            </Link>
          </Button>
        </div>

        {/* 头部信息 */}
        <div className="bg-card overflow-hidden rounded-xl border">
          <div className="bg-muted relative aspect-[21/6] w-full overflow-hidden">
            {v.cover_image_url ? (
              <img src={v.cover_image_url} alt={v.name} className="h-full w-full object-cover" />
            ) : (
              <div className="text-primary/40 flex h-full items-center justify-center text-5xl font-bold">
                {v.name.slice(0, 1)}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-semibold">{v.name}</h2>
                <Badge variant="outline">{v.village_type === "scenic" ? "景区" : "村落"}</Badge>
              </div>
              <p className="text-muted-foreground mt-1 text-sm">{regionText(v)}</p>
              {v.description && <p className="text-muted-foreground mt-2 max-w-3xl text-sm">{v.description}</p>}
            </div>
            <div className="flex flex-col items-end gap-2">
              {siteConfig.ai_village_detail_buttons_enabled !== false && (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={genStops.isPending}
                    onClick={async () => {
                      if (await confirmDialog({ title: "生成本村景点文案", description: `将用 Spark Lite 为「${v.name}」下所有景点生成/扩写介绍文案（参考已有内容）。` })) genStops.mutate(v.id)
                    }}
                  >
                    <Sparkles className={cn("size-4", genStops.isPending && "animate-spin")} />
                    {genStops.isPending ? "生成中…" : "生成本村景点文案"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={genIntro.isPending}
                    onClick={async () => {
                      if (await confirmDialog({ title: "生成本村介绍", description: `将用 Spark Lite 根据「${v.name}」已有简介与景点重新生成村落介绍并写入数据库。` })) genIntro.mutate(v.id)
                    }}
                  >
                    <Sparkles className={cn("size-4", genIntro.isPending && "animate-spin")} />
                    {genIntro.isPending ? "生成中…" : "生成本村介绍"}
                  </Button>
                </div>
              )}
              <div className="text-muted-foreground flex gap-6 text-sm">
              <div>
                <div className="text-foreground text-lg font-semibold">{data.resources.length}</div>
                文旅资源
              </div>
              <div>
                <div className="text-foreground text-lg font-semibold">{data.merchants.length}</div>
                经营商户
              </div>
              <div>
                <div className="text-lg font-semibold text-amber-600">{pendingResources.length}</div>
                待处理核验
              </div>
              </div>
            </div>
          </div>
        </div>

        <Tabs defaultValue="info">
          <TabsList>
            <TabsTrigger value="info">基本资料</TabsTrigger>
            <TabsTrigger value="resources">文旅资源</TabsTrigger>
            <TabsTrigger value="merchants">经营商户</TabsTrigger>
            <TabsTrigger value="review">资源核验</TabsTrigger>
            <TabsTrigger value="images">图片资料</TabsTrigger>
          </TabsList>

          <TabsContent value="info" className="mt-4">
            <div className="bg-card grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
              <Field label="名称" value={v.name} />
              <Field label="类型" value={v.village_type === "scenic" ? "景区" : "村落"} />
              <Field label="省份" value={v.province} />
              <Field label="城市" value={v.city} />
              <Field label="区县" value={v.district} />
              <Field label="乡镇" value={v.town} />
              <Field label="中心坐标" value={v.center_lng && v.center_lat ? `${v.center_lng}, ${v.center_lat}` : "—"} />
              {v.amap_poi_id && (
                <div className="flex flex-col gap-1 text-sm">
                  <span className="text-muted-foreground">高德 POI 核对</span>
                  <a className="text-primary underline-offset-4 hover:underline" href={`https://www.amap.com/place/${encodeURIComponent(v.amap_poi_id)}`} target="_blank" rel="noreferrer">打开高德候选点（待人工核实）</a>
                </div>
              )}
              <div className="sm:col-span-2">
                <Field label="简介" value={v.description} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="resources" className="mt-4">
            <DataTable columns={resourceColumns} data={data.resources} emptyText="暂无文旅资源" />
          </TabsContent>

          <TabsContent value="merchants" className="mt-4">
            <DataTable columns={merchantColumns} data={data.merchants} emptyText="暂无经营商户" />
          </TabsContent>

          <TabsContent value="review" className="mt-4">
            <ReviewBatch
              rows={pendingResources}
              onReview={(ids, status) => batchReview.mutate({ ids, status })}
              pending={batchReview.isPending}
            />
          </TabsContent>

          <TabsContent value="images" className="mt-4">
            <div className="bg-card rounded-xl border p-4">
              {v.cover_image_url || data.resources.some((r) => r.cover_image_url) ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {v.cover_image_url && (
                    <ImageCard src={v.cover_image_url} alt={v.name} label={`${v.name}封面`} />
                  )}
                  {data.resources
                    .filter((r) => r.cover_image_url)
                    .map((r) => (
                      <ImageCard key={r.id} src={r.cover_image_url} alt={r.name} label={`${r.name}封面`} />
                    ))}
                </div>
              ) : (
                <div className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-sm">
                  <ImageIcon className="size-6" />
                  暂无图片资料，可在文旅资源管理页编辑目的地或资源封面
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </>
  )
}

function Field({ label: name, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-muted-foreground text-xs">{name}</div>
      <div className="mt-0.5 text-sm">{value || "—"}</div>
    </div>
  )
}

function ImageCard({ src, alt, label }: { src: string; alt: string; label: string }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <img src={src} alt={alt} className="aspect-[4/3] w-full object-cover" />
      <p className="text-muted-foreground p-2 text-xs">{label}</p>
    </div>
  )
}

/** 资源核验：支持全选 / 单选后批量核验。 */
function ReviewBatch({
  rows,
  onReview,
  pending,
}: {
  rows: ResourceRow[]
  onReview: (ids: number[], status: string) => void
  pending: boolean
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const allChecked = rows.length > 0 && selected.size === rows.length

  function toggle(id: number) {
    setSelected((prev: Set<number>) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)))
  }

  const ids = [...selected]
  async function apply(status: string, label: string) {
    if (!ids.length) return
    if (await confirmDialog({ title: "批量核验", description: `确认将选中的 ${ids.length} 个资源标记为「${label}」？` })) {
      onReview(ids, status)
      setSelected(new Set())
    }
  }

  if (rows.length === 0) {
    return <div className="text-muted-foreground py-10 text-center text-sm">该目的地暂无待核验资源</div>
  }

  return (
    <div className="bg-card rounded-xl border">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <span className="text-muted-foreground mr-auto text-sm">已选 {selected.size} / {rows.length}</span>
        <Button variant="outline" size="sm" disabled={!selected.size || pending} onClick={() => apply("verified", "核验通过")}>核验通过</Button>
        <Button variant="outline" size="sm" disabled={!selected.size || pending} onClick={() => apply("source_confirmed", "来源确认")}>来源确认</Button>
        <Button variant="outline" size="sm" className="text-destructive" disabled={!selected.size || pending} onClick={() => apply("rejected", "驳回")}>驳回</Button>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-left">
            <th className="w-10 p-3">
              <input type="checkbox" className="size-4" checked={allChecked} onChange={toggleAll} aria-label="全选" />
            </th>
            <th className="p-3">资源名称</th>
            <th className="p-3">类型</th>
            <th className="p-3">核验状态</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-muted/40 border-b last:border-b-0">
              <td className="p-3">
                <input type="checkbox" className="size-4" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`选择 ${r.name}`} />
              </td>
              <td className="p-3 font-medium">{r.name}</td>
              <td className="p-3">{label(RESOURCE_TYPE, r.resource_type)}</td>
              <td className="p-3"><Badge variant={verifyVariant(r.verification_status)}>{label(VERIFY_STATUS, r.verification_status)}</Badge></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

