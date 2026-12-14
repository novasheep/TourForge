import { useCallback, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { EllipsisVertical, LayoutGrid, Pencil, Plus, Rows3, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { DataTable } from "@/components/admin/data-table"
import { SiteHeader } from "@/components/admin/site-header"
import { ImageUploader } from "@/components/ui/image-uploader"
import { MultiImageUploader } from "@/components/ui/multi-image-uploader"
import { MarkdownEditor } from "@/components/common/markdown-editor"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { useSiteConfig } from "@/lib/site-config"
import { cn } from "@/lib/utils"
import { RESOURCE_TYPE, VERIFY_STATUS, VILLAGE_TYPE, label } from "@/lib/dict"
import { confirmDialog } from "@/components/common/confirm-dialog"
import { RegionFilter, ALL_REGIONS, matchesRegion, type RegionSelection } from "@/components/common/region-filter"
import { ResourceProvinceMap } from "@/components/admin/resource-province-map"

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
  sort_order: number
}

interface ResourceRow {
  id: number
  name: string
  resource_type: string
  village_id: number
  village_name: string
  merchant_id: number | null
  merchant_ids: number[]
  merchant_names: string[]
  verification_status: string
  description: string
  cover_image_url: string
  estimated_cost: number
  duration_minutes: number
  is_active: boolean
}

interface Merchant {
  id: number
  name: string
  village_id: number
}

const EMPTY_VILLAGE = {
  id: 0, name: "", province: "", city: "", district: "", town: "",
  description: "", cover_image_url: "", village_type: "village", sort_order: 0,
}
const EMPTY_RESOURCE = {
  id: 0, name: "", resource_type: "culture", village_id: "" as number | "",
  merchant_ids: [] as number[], description: "", cover_image_url: "", images: [] as string[],
  estimated_cost: 0, duration_minutes: 45, verification_status: "pending",
}

function regionText(v: Village) {
  return Array.from(new Set([v.province, v.city, v.district].filter(Boolean))).join(" · ") || "—"
}

function verifyVariant(s: string) {
  if (s === "verified") return "success" as const
  if (s === "rejected") return "destructive" as const
  return "warning" as const
}

export default function AdminResources() {
  const qc = useQueryClient()
  const site = useSiteConfig()
  const { hasPermission } = useAuth()
  const canManage = hasPermission("resource:manage")
  const canManageVillage = hasPermission("village:manage")
  const [view, setView] = useState<"card" | "table" | "map">("card")
  const [region, setRegion] = useState<RegionSelection>(ALL_REGIONS)
  const [filterOpen, setFilterOpen] = useState(false)
  const [tab, setTab] = useState<"dest" | "resource">("dest")
  const selectProvince = useCallback((province: string) => { setRegion({ province, city: "", district: "" }); setTab("dest") }, [])
  const [keyword, setKeyword] = useState("")
  const [vForm, setVForm] = useState<any>(null)
  const [rForm, setRForm] = useState<any>(null)

  const aiIntro = useMutation({
    mutationFn: async (villageId: number) =>
      (await api.post(`/admin/villages/${villageId}/generate-intro`, {}, { timeout: 180000 })).data as { description: string },
    onSuccess: (res) => {
      setVForm((f: any) => (f ? { ...f, description: res.description } : f))
      toast.success("已生成村落介绍")
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "生成失败"),
  })

  const { data: villages = [], isLoading: vLoading } = useQuery({
    queryKey: ["admin", "villages"],
    queryFn: async () => (await api.get("/admin/villages")).data as Village[],
  })
  const { data: resources = [], isLoading: rLoading } = useQuery({
    queryKey: ["admin", "resources-detail"],
    queryFn: async () => (await api.get("/admin/resources-detail")).data as ResourceRow[],
  })
  const { data: merchants = [] } = useQuery({
    queryKey: ["admin", "merchants"],
    queryFn: async () => (await api.get("/admin/merchants")).data as Merchant[],
  })

  const refreshResources = () => {
    qc.invalidateQueries({ queryKey: ["admin", "resources-detail"] })
    qc.invalidateQueries({ queryKey: ["admin", "villages"] })
  }

  const review = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) =>
      api.patch(`/admin/resources/${id}/review`, { verification_status: status }),
    onSuccess: (response, { id }) => {
      toast.success("核验状态已更新")
      qc.setQueryData<ResourceRow[]>(["admin", "resources-detail"], (rows) => rows?.map((r) => r.id === id ? { ...r, verification_status: response.data.verification_status } : r))
      qc.invalidateQueries({ queryKey: ["admin", "resources"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "更新失败"),
  })

  const saveVillage = useMutation({
    mutationFn: async (p: any) => {
      const body = { ...p, center_lng: p.center_lng || 0, center_lat: p.center_lat || 0 }
      delete body.id
      if (p.id) await api.patch(`/admin/villages/${p.id}`, body)
      else await api.post("/admin/villages", body)
    },
    onSuccess: () => {
      toast.success("已保存")
      setVForm(null)
      qc.invalidateQueries({ queryKey: ["admin", "villages"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const removeVillage = useMutation({
    mutationFn: async (id: number) => api.delete(`/admin/villages/${id}`),
    onSuccess: () => {
      toast.success("已删除")
      qc.invalidateQueries({ queryKey: ["admin", "villages"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "删除失败"),
  })

  const saveResource = useMutation({
    mutationFn: async (p: any) => {
      const body = {
        name: p.name, resource_type: p.resource_type, village_id: Number(p.village_id),
        merchant_ids: (p.merchant_ids || []).map((x: any) => Number(x)).filter((x: number) => !Number.isNaN(x)),
        description: p.description, cover_image_url: p.cover_image_url || "",
        images: p.images || [],
        estimated_cost: Number(p.estimated_cost) || 0,
        duration_minutes: Number(p.duration_minutes) || 45, verification_status: p.verification_status,
      }
      if (p.id) await api.patch(`/admin/resources/${p.id}`, body)
      else await api.post("/admin/resources", body)
    },
    onSuccess: () => {
      toast.success("已保存")
      setRForm(null)
      refreshResources()
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const removeResource = useMutation({
    mutationFn: async (id: number) => api.delete(`/admin/resources/${id}`),
    onSuccess: () => {
      toast.success("已删除")
      refreshResources()
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "删除失败"),
  })

  const filteredVillages = useMemo(
    () => villages.filter((v) => matchesRegion(v, region) && (!keyword || v.name.includes(keyword) || regionText(v).includes(keyword))),
    [villages, keyword, region],
  )
  const filteredResources = useMemo(
    () => resources.filter((r) => {
      const village = villages.find((v) => v.id === r.village_id)
      return (village ? matchesRegion(village, region) : !region.province) && (!keyword || r.name.includes(keyword) || (r.village_name || "").includes(keyword))
    }).sort((a, b) => a.id - b.id),
    [resources, villages, keyword, region],
  )

  const villageColumns: ColumnDef<Village>[] = [
    { accessorKey: "name", header: "名称", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: "sort_order", header: "排序序号", cell: ({ row }) => row.original.sort_order ?? 0 },
    { id: "type", header: "类型", cell: ({ row }) => <Badge variant="outline">{label(VILLAGE_TYPE, row.original.village_type)}</Badge> },
    { id: "region", header: "所属地区", cell: ({ row }) => regionText(row.original) },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon"><EllipsisVertical className="size-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild><Link to={`/admin/villages/${row.original.id}`}>查看详情</Link></DropdownMenuItem>
            {canManageVillage && (
              <DropdownMenuItem onClick={() => setVForm({ ...EMPTY_VILLAGE, ...row.original })}>
                <Pencil className="size-4" /> 编辑
              </DropdownMenuItem>
            )}
            {canManageVillage && (
              <DropdownMenuItem className="text-destructive" onClick={async () => { if (await confirmDialog({ title: `删除「${row.original.name}」？`, destructive: true })) removeVillage.mutate(row.original.id) }}>
                <Trash2 className="size-4" /> 删除
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ]

  const resourceColumns: ColumnDef<ResourceRow>[] = [
    { accessorKey: "name", header: "资源名称", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: "resource_type", header: "资源类型", cell: ({ row }) => label(RESOURCE_TYPE, row.original.resource_type) },
    { accessorKey: "village_name", header: "所属村落/景区" },
    {
      id: "merchant",
      header: "经营商户",
      cell: ({ row }) => {
        const names = row.original.merchant_names || []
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
      accessorKey: "verification_status",
      header: "核验状态",
      cell: ({ row }) => <Badge variant={verifyVariant(row.original.verification_status)}>{label(VERIFY_STATUS, row.original.verification_status)}</Badge>,
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon"><EllipsisVertical className="size-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              asChild
            >
              <Link to={`/admin/resources/${row.original.id}`}>查看详情</Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                setRForm({
                  id: row.original.id, name: row.original.name, resource_type: row.original.resource_type,
                  village_id: row.original.village_id, merchant_ids: row.original.merchant_ids || [],
                  description: row.original.description, cover_image_url: row.original.cover_image_url || "",
                  estimated_cost: row.original.estimated_cost,
                  duration_minutes: row.original.duration_minutes, verification_status: row.original.verification_status,
                })
              }
            >
              <Pencil className="size-4" /> 编辑
            </DropdownMenuItem>
            {canManage && <DropdownMenuItem onClick={() => review.mutate({ id: row.original.id, status: "verified" })}>核验通过</DropdownMenuItem>}
            {canManage && <DropdownMenuItem onClick={() => review.mutate({ id: row.original.id, status: "source_confirmed" })}>来源确认</DropdownMenuItem>}
            {canManage && <DropdownMenuItem className="text-destructive" onClick={() => review.mutate({ id: row.original.id, status: "rejected" })}>驳回</DropdownMenuItem>}
            <DropdownMenuItem className="text-destructive" onClick={async () => { if (await confirmDialog({ title: `删除资源「${row.original.name}」？`, destructive: true })) removeResource.mutate(row.original.id) }}>
              <Trash2 className="size-4" /> 删除
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ]

  const isDest = tab === "dest"
  const canCreate = isDest ? canManageVillage : canManage

  return (
    <>
      <SiteHeader title="文旅资源管理" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">文旅资源管理</h2>
            <p className="text-muted-foreground text-sm">统一管理村落、景区与其在地文旅资源</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="bg-muted flex rounded-md p-1">
              <button className={`rounded px-3 py-1 text-sm ${view === "card" ? "bg-background shadow-sm" : "text-muted-foreground"}`} onClick={() => setView("card")}>
                <LayoutGrid className="mr-1 inline size-4" />卡片
              </button>
              <button className={`rounded px-3 py-1 text-sm ${view === "table" ? "bg-background shadow-sm" : "text-muted-foreground"}`} onClick={() => setView("table")}>
                <Rows3 className="mr-1 inline size-4" />表格
              </button>
              <button className={`rounded px-3 py-1 text-sm ${view === "map" ? "bg-background shadow-sm" : "text-muted-foreground"}`} onClick={() => { setView("map"); setTab("dest") }}>全国地图</button>
            </div>
            {canCreate && (
              <Button onClick={() => (isDest ? setVForm(EMPTY_VILLAGE) : setRForm({ ...EMPTY_RESOURCE, village_id: villages[0]?.id ?? "" }))}>
                <Plus /> 新建{isDest ? "村落/景区" : "资源"}
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-muted flex rounded-md p-1">
            <button className={`rounded px-3 py-1 text-sm ${isDest ? "bg-background shadow-sm" : "text-muted-foreground"}`} onClick={() => setTab("dest")}>
              村落与景区
            </button>
            <button className={`rounded px-3 py-1 text-sm ${!isDest ? "bg-background shadow-sm" : "text-muted-foreground"}`} onClick={() => setTab("resource")}>
              全部文旅资源
            </button>
          </div>
          <Input className="max-w-xs" placeholder="搜索村落、景区、资源…" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
          <Button variant={filterOpen || region.province ? "default" : "outline"} size="icon" aria-label="地区筛选" aria-expanded={filterOpen} aria-controls="admin-region-filter" onClick={() => setFilterOpen((v) => !v)}><SlidersHorizontal /></Button>
        </div>

        {filterOpen && <div id="admin-region-filter"><RegionFilter value={region} onChange={setRegion} rows={villages} /></div>}
        {view === "map" && <ResourceProvinceMap villages={villages} province={region.province} onSelect={selectProvince} />}
        {isDest ? (
          view !== "table" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {vLoading ? (
                <div className="text-muted-foreground col-span-full py-10 text-center text-sm">加载中…</div>
              ) : filteredVillages.length === 0 ? (
                <div className="text-muted-foreground col-span-full py-10 text-center text-sm">暂无村落或景区</div>
              ) : (
                filteredVillages.map((v) => (
                  <div key={v.id} className="bg-card group relative overflow-hidden rounded-xl border transition-colors hover:border-primary/40">
                    <Link to={`/admin/villages/${v.id}`}>
                      <div className="bg-muted aspect-[16/9] overflow-hidden">
                        {v.cover_image_url ? (
                          <img src={v.cover_image_url} alt={v.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="text-primary/40 flex h-full items-center justify-center text-3xl font-bold">{v.name.slice(0, 1)}</div>
                        )}
                      </div>
                    </Link>
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Link to={`/admin/villages/${v.id}`} className="truncate text-base font-semibold hover:underline">{v.name}</Link>
                        <Badge variant="outline">{label(VILLAGE_TYPE, v.village_type)}</Badge>
                      </div>
                      <p className="text-muted-foreground mt-1 text-sm">{regionText(v)}</p>
                    </div>
                    {canManageVillage && (
                      <div className="absolute right-2 top-2">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="secondary" size="icon" className="size-8"><EllipsisVertical className="size-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild><Link to={`/admin/villages/${v.id}`}>查看详情</Link></DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setVForm({ ...EMPTY_VILLAGE, ...v })}><Pencil className="size-4" /> 编辑</DropdownMenuItem>
                            <DropdownMenuItem className="text-destructive" onClick={async () => { if (await confirmDialog({ title: `删除「${v.name}」？`, destructive: true })) removeVillage.mutate(v.id) }}><Trash2 className="size-4" /> 删除</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : (
            <DataTable key={`villages-${region.province}-${region.city}-${region.district}-${keyword}`} columns={villageColumns} data={filteredVillages} preservePageOnUpdate emptyText={vLoading ? "加载中…" : "暂无村落或景区"} />
          )
        ) : view !== "table" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rLoading ? (
              <div className="text-muted-foreground col-span-full py-10 text-center text-sm">加载中…</div>
            ) : filteredResources.length === 0 ? (
              <div className="text-muted-foreground col-span-full py-10 text-center text-sm">暂无文旅资源</div>
            ) : (
              filteredResources.map((r) => (
                <div key={r.id} className="bg-card overflow-hidden rounded-xl border">
                  <Link to={`/admin/resources/${r.id}`} className="block bg-muted aspect-[16/9] overflow-hidden">
                    {r.cover_image_url ? (
                      <img src={r.cover_image_url} alt={r.name} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="text-primary/40 flex h-full items-center justify-center text-3xl font-bold">{r.name.slice(0, 1)}</div>
                    )}
                  </Link>
                  <div className="flex min-h-56 flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Link to={`/admin/resources/${r.id}`} className="font-semibold leading-tight hover:underline">{r.name}</Link>
                      <Badge variant="outline">{label(RESOURCE_TYPE, r.resource_type)}</Badge>
                    </div>
                    <p className="text-muted-foreground line-clamp-2 min-h-[2.5rem] text-sm">{r.description || "暂无简介"}</p>
                    <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span>{r.village_name}</span>
                      <span>{(r.merchant_names || []).join("、") || "未关联商户"}</span>
                    </div>
                    <div className="mt-auto flex items-center justify-end">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon"><EllipsisVertical className="size-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild><Link to={`/admin/resources/${r.id}`}>查看详情</Link></DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              setRForm({
                                id: r.id, name: r.name, resource_type: r.resource_type, village_id: r.village_id,
                                merchant_ids: r.merchant_ids || [], description: r.description, cover_image_url: r.cover_image_url || "",
                                estimated_cost: r.estimated_cost, duration_minutes: r.duration_minutes,
                                verification_status: r.verification_status,
                              })
                            }
                          >
                            <Pencil className="size-4" /> 编辑
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-destructive" onClick={async () => { if (await confirmDialog({ title: `删除资源「${r.name}」？`, destructive: true })) removeResource.mutate(r.id) }}><Trash2 className="size-4" /> 删除</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <DataTable key={`resources-${region.province}-${region.city}-${region.district}-${keyword}`} columns={resourceColumns} data={filteredResources} preservePageOnUpdate emptyText={rLoading ? "加载中…" : "暂无文旅资源"} />
        )}
      </div>

      {/* 村落/景区 编辑 */}
      <Dialog open={!!vForm} onOpenChange={(v) => !v && setVForm(null)}>
        <DialogContent className="max-h-[88vh] w-[94vw] max-w-[94vw] overflow-auto sm:w-[72vw] sm:max-w-[72vw]">
          <DialogHeader>
            <DialogTitle>{vForm?.id ? "编辑村落/景区" : "新建村落/景区"}</DialogTitle>
          </DialogHeader>
          {vForm && (
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                <Input className="sm:col-span-3" placeholder="名称" value={vForm.name} onChange={(e) => setVForm({ ...vForm, name: e.target.value })} />
                <select className="border-input h-9 rounded-md border bg-transparent px-2 text-sm sm:col-span-3" value={vForm.village_type} onChange={(e) => setVForm({ ...vForm, village_type: e.target.value })}>
                  <option value="village">村落</option>
                  <option value="scenic">景区</option>
                </select>
                <Input className="sm:col-span-2" placeholder="省份" value={vForm.province} onChange={(e) => setVForm({ ...vForm, province: e.target.value })} />
                <Input className="sm:col-span-2" placeholder="城市" value={vForm.city} onChange={(e) => setVForm({ ...vForm, city: e.target.value })} />
                <Input className="sm:col-span-1" placeholder="区县" value={vForm.district} onChange={(e) => setVForm({ ...vForm, district: e.target.value })} />
                <Input className="sm:col-span-1" placeholder="乡镇" value={vForm.town} onChange={(e) => setVForm({ ...vForm, town: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <span className="flex items-center justify-between text-sm font-medium">
                  简介（支持 Markdown）
                  {site.ai_village_detail_buttons_enabled !== false && vForm.id ? (
                    <button
                      type="button"
                      disabled={aiIntro.isPending}
                      onClick={async () => {
                        if (await confirmDialog({ title: "生成村落介绍", description: "将用 Spark Lite 根据该村落已有简介与景点重新生成介绍，并写入数据库，确认继续？" })) aiIntro.mutate(vForm.id)
                      }}
                      className="text-primary inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs hover:bg-primary/5 disabled:opacity-60"
                    >
                      <Sparkles className={cn("size-3.5", aiIntro.isPending && "animate-spin")} /> {aiIntro.isPending ? "生成中…" : "AI 生成村落介绍"}
                    </button>
                  ) : null}
                </span>
                <MarkdownEditor value={vForm.description} onChange={(v) => setVForm({ ...vForm, description: v })} height="240px" placeholder="村落简介，支持 Markdown" />
              </div>
              <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
                <div className="grid gap-2 content-start">
                  <Label>封面图片</Label>
                  <ImageUploader value={vForm.cover_image_url} onChange={(url) => setVForm((prev: any) => ({ ...prev, cover_image_url: url }))} />
                </div>
                <div className="grid gap-3 content-start">
                  <MultiImageUploader
                    value={vForm.images || []}
                    onChange={(urls) => setVForm((prev: any) => ({ ...prev, images: urls }))}
                  />
                </div>
              </div>
              <div className="grid gap-2 border-t pt-3">
                <Label htmlFor="village-sort-order">排序序号</Label>
                <Input id="village-sort-order" className="max-w-xs" type="number" min={0} step={1} value={vForm.sort_order ?? 0} onChange={(e) => setVForm({ ...vForm, sort_order: Math.max(0, Number.parseInt(e.target.value, 10) || 0) })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setVForm(null)}>取消</Button>
            <Button disabled={saveVillage.isPending || !vForm?.name?.trim()} onClick={() => saveVillage.mutate(vForm)}>
              {saveVillage.isPending ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 资源 编辑 */}
      <Dialog open={!!rForm} onOpenChange={(v) => !v && setRForm(null)}>
        <DialogContent className="max-h-[88vh] w-[94vw] max-w-[94vw] overflow-auto sm:w-[62vw] sm:max-w-[62vw]">
          <DialogHeader>
            <DialogTitle>{rForm?.id ? "编辑文旅资源" : "新建文旅资源"}</DialogTitle>
          </DialogHeader>
          {rForm && (
            <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
              {/* 左列 */}
              <div className="grid gap-3 content-start">
                <Input placeholder="资源名称" value={rForm.name} onChange={(e) => setRForm({ ...rForm, name: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  <select className="border-input h-9 rounded-md border bg-transparent px-2 text-sm" value={rForm.resource_type} onChange={(e) => setRForm({ ...rForm, resource_type: e.target.value })}>
                    {Object.entries(RESOURCE_TYPE).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <select
                    className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
                    value={rForm.verification_status}
                    onChange={(e) => setRForm({ ...rForm, verification_status: e.target.value })}
                  >
                    {Object.entries(VERIFY_STATUS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label>所属村落 / 景区</Label>
                  <select className="border-input h-9 rounded-md border bg-transparent px-2 text-sm" value={rForm.village_id} onChange={(e) => setRForm({ ...rForm, village_id: e.target.value })}>
                    <option value="">请选择</option>
                    {villages.map((v) => (
                      <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label>经营商户（可多选）</Label>
                  <div className="grid max-h-40 gap-1 overflow-auto rounded-md border p-2">
                    {merchants.filter((m) => !rForm.village_id || m.village_id === Number(rForm.village_id)).length === 0 ? (
                      <span className="text-muted-foreground text-xs">该村落/景区下暂无可关联商户</span>
                    ) : (
                      merchants
                        .filter((m) => !rForm.village_id || m.village_id === Number(rForm.village_id))
                        .map((m) => {
                          const checked = (rForm.merchant_ids || []).includes(m.id)
                          return (
                            <label key={m.id} className="hover:bg-muted/60 flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm">
                              <input
                                type="checkbox"
                                className="size-4"
                                checked={checked}
                                onChange={() =>
                                  setRForm({
                                    ...rForm,
                                    merchant_ids: checked
                                      ? (rForm.merchant_ids || []).filter((x: number) => x !== m.id)
                                      : [...(rForm.merchant_ids || []), m.id],
                                  })
                                }
                              />
                              <span>{m.name}</span>
                            </label>
                          )
                        })
                    )}
                  </div>
                </div>
              </div>

              {/* 右列 */}
              <div className="grid gap-3 content-start">
                <div className="grid gap-2">
                  <Label>资源封面图片</Label>
                  <ImageUploader value={rForm.cover_image_url} onChange={(url) => setRForm((prev: any) => ({ ...prev, cover_image_url: url }))} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-2">
                    <Label>参考价格（元）</Label>
                    <Input type="number" value={rForm.estimated_cost} onChange={(e) => setRForm({ ...rForm, estimated_cost: e.target.value })} />
                  </div>
                  <div className="grid gap-2">
                    <Label>建议时长（分钟）</Label>
                    <Input type="number" value={rForm.duration_minutes} onChange={(e) => setRForm({ ...rForm, duration_minutes: e.target.value })} />
                  </div>
                </div>
                <MultiImageUploader
                  value={rForm.images || []}
                  onChange={(urls) => setRForm({ ...rForm, images: urls })}
                />
              </div>

              {/* 简介：占满整行 */}
              <div className="grid gap-2 sm:col-span-2">
                <Label>简介</Label>
                <textarea className="border-input min-h-[8rem] w-full rounded-md border p-2 text-sm" placeholder="资源简介" value={rForm.description} onChange={(e) => setRForm({ ...rForm, description: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRForm(null)}>取消</Button>
            <Button disabled={saveResource.isPending || !rForm?.name?.trim() || !rForm?.village_id} onClick={() => saveResource.mutate(rForm)}>
              {saveResource.isPending ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
