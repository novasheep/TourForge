import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Bot, Check, Moon, Palette, Server, Sparkles, Sun } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SiteHeader } from "@/components/admin/site-header"
import { useAdminTheme, type AdminTheme } from "@/lib/admin-theme"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { cn } from "@/lib/utils"
import { confirmDialog } from "@/components/common/confirm-dialog"
import { SecretConfigCard } from "@/components/admin/secret-config-card"

const AI_HINTS: Record<string, string> = {
  ai_generate_enabled: "关闭后，前台与管理端的「AI 生成景点文案」按钮将不再显示（此开关也可在左侧栏快速切换）",
  ai_knowledge_write_enabled: "关闭后，文化知识库的「AI 帮我写」按钮将不再显示",
  ai_itinerary_stop_write_enabled: "关闭后，行程编辑中点位介绍的「AI 帮我写」按钮将不再显示",
  ai_village_detail_buttons_enabled: "关闭后，村落详情页右上角的「生成本村景点文案」「生成本村介绍」按钮将不再显示",
  ai_algorithm_auto_conclusion: "开启后，算法实验跑完会自动生成结论解读（每次实验多一次大模型调用，默认关闭）",
  ai_experiment_conclusion_button: "关闭后，实验详情页的「生成解读 / 重新生成」按钮将不再显示",
}

interface Setting {
  key: string
  value: string
  label: string
  group: string
}

interface SystemConfig {
  status: string
  database: string
  storage_backend: string
  dify_configured: boolean
  amap_mcp_configured: boolean
  deepseek_configured: boolean
  minio_configured: boolean
}

const TEXTAREA_KEYS = new Set(["service_agreement"])

function StatusDot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className={cn("size-1.5 rounded-full", ok ? "bg-emerald-500" : "bg-muted-foreground/40")} />
      {label}
    </span>
  )
}

function IntegrationRow({ label, ok, hint }: { label: string; ok: boolean; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-2.5 last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm">{label}</p>
        {hint && <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>}
      </div>
      <Badge variant={ok ? "success" : "outline"} className="shrink-0">{ok ? "已配置" : "未配置"}</Badge>
    </div>
  )
}

const THEME_OPTIONS: { key: AdminTheme; label: string; icon: any }[] = [
  { key: "light", label: "白", icon: Sun },
  { key: "dark", label: "黑", icon: Moon },
]

/** 管理端外观主题：白（默认）/ 黑。 */
function AdminThemeField() {
  const { theme, setTheme } = useAdminTheme()
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="管理端主题">
      {THEME_OPTIONS.map((opt) => {
        const active = theme === opt.key
        const Icon = opt.icon
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => setTheme(opt.key)}
            aria-pressed={active}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm transition-colors",
              active ? "border-primary/50 bg-primary/5 text-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            <Icon className="size-4" />
            {opt.label}
            {active && <Check className="size-3.5" />}
          </button>
        )
      })}
    </div>
  )
}

export default function AdminSettings() {
  const qc = useQueryClient()
  const { hasPermission } = useAuth()
  const canManage = hasPermission("system:setting:manage")
  const [draft, setDraft] = useState<Record<string, string>>({})

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => (await api.get("/admin/settings")).data as Setting[],
  })
  const { data: villages = [] } = useQuery({
    queryKey: ["admin", "village-options"],
    queryFn: async () => (await api.get("/villages/search")).data as { id: number; name: string }[],
  })
  const aiSettings = settings.filter((s) => s.key.startsWith("ai_"))
  const siteSettings = settings.filter((s) => !s.key.startsWith("ai_"))

  const genAll = useMutation({
    mutationFn: async () =>
      (await api.post("/admin/resources/generate-descriptions", { scope: "all", only_missing: false }, { timeout: 600000 })).data as { updated: number },
    onSuccess: (res) => toast.success(`已为 ${res.updated} 个景点生成文案`),
    onError: (e: any) => toast.error(e?.response?.data?.detail || "生成失败"),
  })
  const { data: config } = useQuery({
    queryKey: ["admin", "system-config"],
    queryFn: async () => (await api.get("/health/config")).data as SystemConfig,
  })
  const { data: dify } = useQuery({
    queryKey: ["admin", "dify-status"],
    queryFn: async () => (await api.get("/integrations/dify/status")).data,
  })

  useEffect(() => {
    setDraft(Object.fromEntries(settings.map((s) => [s.key, s.value])))
  }, [settings])

  const save = useMutation({
    mutationFn: async () => api.put("/admin/settings", { values: draft }),
    onSuccess: () => {
      toast.success("系统设置已保存")
      qc.invalidateQueries({ queryKey: ["admin", "settings"] })
      // 站点名称/副标题改动后，全站配置立即刷新
      qc.invalidateQueries({ queryKey: ["site-config"] })
      qc.invalidateQueries({ queryKey: ["admin", "health-config"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const dirty = settings.some((s) => (draft[s.key] ?? "") !== s.value)

  return (
    <>
      <SiteHeader title="系统设置" />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 lg:p-6">
        <div>
          <h2 className="text-lg font-semibold">系统设置</h2>
          <p className="text-muted-foreground text-sm">外观、站点信息、AI 服务与运行环境。密钥仅保存在服务端，不在此展示。</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6">
            {/* 外观 */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Palette className="size-4" /> 外观
                </CardTitle>
                <CardDescription>管理端主题，保存在本地，仅对你自己生效。</CardDescription>
              </CardHeader>
              <CardContent>
                <AdminThemeField />
              </CardContent>
            </Card>

            {/* AI 生成 */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Bot className="size-4" /> AI 生成
                </CardTitle>
                <CardDescription>控制各「AI 生成 / AI 帮我写」入口的显隐。生成均使用讯飞星火 Spark Lite。</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4">
                {aiSettings.map((s) => (
                  <label key={s.key} className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4"
                      disabled={!canManage}
                      checked={(draft[s.key] ?? "true") !== "false"}
                      onChange={(e) => setDraft({ ...draft, [s.key]: e.target.checked ? "true" : "false" })}
                    />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold">{s.label}</span>
                      <span className="text-muted-foreground block text-xs">{AI_HINTS[s.key] || ""}</span>
                    </span>
                  </label>
                ))}
                <div className="border-t pt-4">
                  <Button
                    variant="outline"
                    disabled={!canManage || genAll.isPending}
                    onClick={async () => {
                      if (await confirmDialog({ title: "一键生成所有景点文案", description: "将用 Spark Lite 为全站所有推荐景点重新生成 AI 文案（不含村落本身），可能耗时较长。" })) {
                        genAll.mutate()
                      }
                    }}
                  >
                    <Sparkles className={cn("size-4", genAll.isPending && "animate-spin")} />
                    {genAll.isPending ? "生成中…" : "一键生成所有景点文案"}
                  </Button>
                  <p className="text-muted-foreground mt-2 text-xs">为全平台景点生成或扩写介绍文案，参考各景点已有内容，不含村落简介。</p>
                </div>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button variant="outline" disabled={!dirty || save.isPending} onClick={() => setDraft(Object.fromEntries(settings.map((s) => [s.key, s.value])))}>
                  重置
                </Button>
                <Button disabled={!canManage || !dirty || save.isPending} onClick={() => save.mutate()}>
                  {save.isPending ? "保存中…" : "保存 AI 设置"}
                </Button>
              </div>
            </Card>
          </div>

          {/* 站点信息 */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">站点信息</CardTitle>
              <CardDescription>保存到数据库，用于平台对外展示。</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {isLoading ? (
                <p className="text-muted-foreground text-sm">加载中…</p>
              ) : (
                siteSettings.map((s) => (
                  <div key={s.key} className="grid gap-2">
                    <Label htmlFor={`setting-${s.key}`}>{s.label}</Label>
                    {s.key === "home_featured_village_id" ? (
                      <select
                        id={`setting-${s.key}`}
                        className="border-input h-9 rounded-md border bg-transparent px-3 text-sm"
                        disabled={!canManage}
                        value={draft[s.key] ?? ""}
                        onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
                      >
                        <option value="">自动（取第一个村落）</option>
                        {villages.map((v) => (
                          <option key={v.id} value={String(v.id)}>{v.name}</option>
                        ))}
                      </select>
                    ) : TEXTAREA_KEYS.has(s.key) ? (
                      <textarea
                        id={`setting-${s.key}`}
                        className="border-input rounded-md border p-2 text-sm"
                        rows={2}
                        value={draft[s.key] ?? ""}
                        disabled={!canManage}
                        onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
                      />
                    ) : (
                      <Input
                        id={`setting-${s.key}`}
                        value={draft[s.key] ?? ""}
                        disabled={!canManage}
                        onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
                      />
                    )}
                  </div>
                ))
              )}
            </CardContent>
            <div className="flex justify-end gap-2 px-6 pb-6">
              <Button variant="outline" disabled={!dirty || save.isPending} onClick={() => setDraft(Object.fromEntries(settings.map((s) => [s.key, s.value])))}>
                重置
              </Button>
              <Button disabled={!canManage || !dirty || save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? "保存中…" : "保存站点信息"}
              </Button>
            </div>
          </Card>
        </div>

        {/* API 密钥与外部服务安全配置 */}
        <SecretConfigCard canManage={canManage} />

        {/* 运行环境 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Server className="size-4" /> 运行环境
            </CardTitle>
            <CardDescription>内置轻量级 AI 工作流引擎，无需外部 Dify 容器。</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <StatusDot ok={config?.status === "ok"} label="服务运行正常" />
            <span className="text-muted-foreground text-sm">数据库 <Badge variant="secondary">{config?.database === "mysql" ? "MySQL" : "SQLite"}</Badge></span>
            <span className="text-muted-foreground text-sm">对象存储 <Badge variant="secondary">{config?.storage_backend === "minio" ? "MinIO" : "本地目录"}</Badge></span>
            <span className="text-muted-foreground text-sm">AI 编排 <Badge variant="secondary">内置工作流引擎</Badge></span>
          </CardContent>
        </Card>

        <p className="text-muted-foreground text-xs">
          密钥修改会实时加密生效并记入审计日志；完整审计记录请前往「系统管理 · 操作日志」查看。
        </p>
      </div>
    </>
  )
}
