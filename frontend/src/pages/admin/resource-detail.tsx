import { useState } from "react"
import { Link, useParams } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Image as ImageIcon, MapPin, Pencil, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ImageUploader } from "@/components/ui/image-uploader"
import { SiteHeader } from "@/components/admin/site-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api"
import { AVAILABILITY_STATUS, MERCHANT_STATUS, MERCHANT_TYPE, RESOURCE_TYPE, VERIFY_STATUS, VILLAGE_TYPE, label } from "@/lib/dict"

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
  center_lng?: number
  center_lat?: number
  amap_poi_id?: string
}

interface Merchant {
  id: number
  name: string
  merchant_type: string
  status: string
  description: string
}

interface ResourceDetail {
  resource: {
    id: number
    village_id: number
    merchant_id: number | null
    name: string
    resource_type: string
    address: string
    description: string
    cover_image_url: string
    longitude: number
    latitude: number
    amap_poi_id: string
    open_time: string
    duration_minutes: number
    estimated_cost: number
    verification_status: string
    availability_status: string
    capacity: number
    remaining: number
    availability_note: string
  }
  village: Village | null
  merchants: Merchant[]
}

function regionText(v?: Village | null) {
  if (!v) return "未关联"
  return Array.from(new Set([v.province, v.city, v.district, v.town].filter(Boolean))).join(" · ") || "—"
}

function verifyVariant(s: string) {
  if (s === "verified") return "success" as const
  if (s === "rejected") return "destructive" as const
  return "warning" as const
}

export default function AdminResourceDetail() {
  const { id } = useParams()
  const resourceId = Number(id)
  const qc = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)
  const [form, setForm] = useState({ name: "", address: "", description: "", cover_image_url: "", longitude: 0, latitude: 0 })

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "resource-detail", resourceId],
    queryFn: async () => (await api.get(`/admin/resources/${resourceId}/detail`)).data as ResourceDetail,
    enabled: !!resourceId,
  })
  const { data: config } = useQuery({
    queryKey: ["admin", "health-config"],
    queryFn: async () => (await api.get("/health/config")).data as { ai_generate_enabled: boolean },
  })
  const aiEnabled = config?.ai_generate_enabled !== false

  const save = useMutation({
    mutationFn: async () => api.patch(`/admin/resources/${resourceId}`, form),
    onSuccess: () => {
      toast.success("已保存")
      setEditOpen(false)
      qc.invalidateQueries({ queryKey: ["admin", "resource-detail", resourceId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const enrich = useMutation({
    mutationFn: async () => (await api.post(`/admin/resources/${resourceId}/enrich`, {})).data,
    onSuccess: () => {
      toast.success(aiEnabled ? "已用高德补全坐标地址，AI 补全介绍" : "已用高德补全坐标地址")
      qc.invalidateQueries({ queryKey: ["admin", "resource-detail", resourceId] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "补全失败"),
  })

  function openEdit() {
    if (!data) return
    const r = data.resource
    setForm({ name: r.name, address: r.address || "", description: r.description || "", cover_image_url: r.cover_image_url || "", longitude: r.longitude || 0, latitude: r.latitude || 0 })
    setEditOpen(true)
  }

  if (isLoading) {
    return (
      <>
        <SiteHeader title="资源详情" />
        <div className="text-muted-foreground p-10 text-center text-sm">加载中…</div>
      </>
    )
  }
  if (!data) {
    return (
      <>
        <SiteHeader title="资源详情" />
        <div className="text-muted-foreground p-10 text-center text-sm">未找到该文旅资源</div>
      </>
    )
  }

  const r = data.resource
  const v = data.village
  const merchants = data.merchants || []

  return (
    <>
      <SiteHeader title={r.name} />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/admin/resources">
              <ArrowLeft /> 返回文旅资源管理
            </Link>
          </Button>
          {v && (
            <Button variant="outline" size="sm" asChild>
              <Link to={`/admin/villages/${v.id}`}>查看所属{v.village_type === "scenic" ? "景区" : "村落"}</Link>
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2">
            {aiEnabled && (
              <Button variant="outline" size="sm" disabled={enrich.isPending} onClick={() => enrich.mutate()}>
                <Sparkles className="size-4" /> {enrich.isPending ? "生成中…" : "AI 生成/补全"}
              </Button>
            )}
            <Button size="sm" onClick={openEdit}>
              <Pencil className="size-4" /> 编辑
            </Button>
          </div>
        </div>

        <div className="bg-card overflow-hidden rounded-xl border">
          <div className="bg-muted relative aspect-[21/7] w-full overflow-hidden">
            {r.cover_image_url ? (
              <img src={r.cover_image_url} alt={r.name} className="h-full w-full object-cover" />
            ) : (
              <div className="text-primary/40 flex h-full items-center justify-center text-5xl font-bold">
                {r.name.slice(0, 1)}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold">{r.name}</h2>
                <Badge variant="outline">{label(RESOURCE_TYPE, r.resource_type)}</Badge>
                <Badge variant={verifyVariant(r.verification_status)}>{label(VERIFY_STATUS, r.verification_status)}</Badge>
              </div>
              <p className="text-muted-foreground mt-1 flex items-center gap-1 text-sm">
                <MapPin className="size-3.5" />
                {v?.name || "未关联目的地"} · {regionText(v)}
              </p>
              {r.description && <p className="text-muted-foreground mt-2 max-w-3xl text-sm">{r.description}</p>}
            </div>
            <div className="text-muted-foreground grid min-w-56 grid-cols-3 gap-4 text-sm">
              <Metric label="参考价格" value={`${r.estimated_cost || 0} 元`} />
              <Metric label="建议时长" value={`${r.duration_minutes || 0} 分钟`} />
              <Metric label="可用状态" value={label(AVAILABILITY_STATUS, r.availability_status || "unknown")} />
            </div>
          </div>
        </div>

        <Tabs defaultValue="info">
          <TabsList>
            <TabsTrigger value="info">基本资料</TabsTrigger>
            <TabsTrigger value="village">所属目的地</TabsTrigger>
            <TabsTrigger value="merchant">经营商户</TabsTrigger>
            <TabsTrigger value="availability">运营状态</TabsTrigger>
            <TabsTrigger value="images">图片资料</TabsTrigger>
          </TabsList>

          <TabsContent value="info" className="mt-4">
            <div className="bg-card grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
              <Field label="资源名称" value={r.name} />
              <Field label="资源类型" value={label(RESOURCE_TYPE, r.resource_type)} />
              <Field label="核验状态" value={label(VERIFY_STATUS, r.verification_status)} />
              <Field label="开放时间" value={r.open_time} />
              <Field label="地址" value={r.address} />
              <Field label="坐标" value={r.longitude && r.latitude ? `${r.longitude}, ${r.latitude}` : "—"} />
              {r.amap_poi_id && (
                <div className="flex flex-col gap-1 text-sm">
                  <span className="text-muted-foreground">高德 POI 核对</span>
                  <a className="text-primary inline-flex items-center gap-1 underline-offset-4 hover:underline" href={`https://www.amap.com/place/${encodeURIComponent(r.amap_poi_id)}`} target="_blank" rel="noreferrer">
                    打开高德候选点（待人工核实） <MapPin className="size-3.5" />
                  </a>
                </div>
              )}
              <div className="sm:col-span-2">
                <Field label="简介" value={r.description} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="village" className="mt-4">
            <div className="bg-card overflow-hidden rounded-xl border">
              {v?.cover_image_url && <img src={v.cover_image_url} alt={v.name} className="aspect-[18/5] w-full object-cover" />}
              <div className="grid gap-3 p-4 sm:grid-cols-2">
                <Field label="目的地名称" value={v?.name || "未关联"} />
                <Field label="类型" value={v ? label(VILLAGE_TYPE, v.village_type) : "—"} />
                <Field label="地区" value={regionText(v)} />
                <Field label="村落中心坐标" value={v?.center_lng && v?.center_lat ? `${v.center_lng}, ${v.center_lat}` : "—"} />
                {v?.amap_poi_id && (
                  <div className="flex flex-col gap-1 text-sm">
                    <span className="text-muted-foreground">高德 POI 核对</span>
                    <a className="text-primary inline-flex items-center gap-1 underline-offset-4 hover:underline" href={`https://www.amap.com/place/${encodeURIComponent(v.amap_poi_id)}`} target="_blank" rel="noreferrer">
                      打开高德候选点（待人工核实） <MapPin className="size-3.5" />
                    </a>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <Field label="简介" value={v?.description || ""} />
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="merchant" className="mt-4">
            {merchants.length === 0 ? (
              <div className="bg-card text-muted-foreground rounded-xl border p-6 text-center text-sm">未关联经营商户</div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {merchants.map((m) => (
                  <div key={m.id} className="bg-card grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
                    <Field label="商户名称" value={m.name} />
                    <Field label="商户类型" value={label(MERCHANT_TYPE, m.merchant_type) || "—"} />
                    <Field label="经营状态" value={label(MERCHANT_STATUS, m.status) || "—"} />
                    <div className="sm:col-span-2">
                      <Field label="商户简介" value={m.description || ""} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="availability" className="mt-4">
            <div className="bg-card grid gap-3 rounded-xl border p-4 sm:grid-cols-3">
              <Field label="开放状态" value={label(AVAILABILITY_STATUS, r.availability_status || "unknown")} />
              <Field label="容量" value={String(r.capacity || 0)} />
              <Field label="剩余名额" value={String(r.remaining || 0)} />
              <div className="sm:col-span-3">
                <Field label="备注" value={r.availability_note} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="images" className="mt-4">
            <div className="bg-card rounded-xl border p-4">
              {r.cover_image_url || v?.cover_image_url ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {r.cover_image_url && <ImageCard src={r.cover_image_url} alt={r.name} label="资源封面" />}
                  {v?.cover_image_url && <ImageCard src={v.cover_image_url} alt={v.name} label="所属目的地封面" />}
                </div>
              ) : (
                <div className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-sm">
                  <ImageIcon className="size-6" />
                  暂无图片资料，可在文旅资源管理页编辑资源封面
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* 编辑资源 */}
      <Dialog open={editOpen} onOpenChange={(v) => !v && setEditOpen(false)}>
        <DialogContent className="max-h-[88vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>编辑景点</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>名称</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label>封面图</Label>
              <ImageUploader value={form.cover_image_url} onChange={(url) => setForm((prev) => ({ ...prev, cover_image_url: url }))} />
            </div>
            <div className="grid gap-1.5">
              <Label>详细地址</Label>
              <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>经度</Label>
                <Input type="number" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: Number(e.target.value) || 0 })} />
              </div>
              <div className="grid gap-1.5">
                <Label>纬度</Label>
                <Input type="number" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: Number(e.target.value) || 0 })} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>介绍文案</Label>
              <textarea
                className="border-input min-h-[7rem] w-full resize-y rounded-md border p-2.5 text-sm leading-6"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={save.isPending}>
              取消
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending || !form.name.trim()}>
              {save.isPending ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-foreground text-lg font-semibold">{value}</div>
      <div>{label}</div>
    </div>
  )
}

function Field({ label: name, value }: { label: string; value?: string }) {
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
