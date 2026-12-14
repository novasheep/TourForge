import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/api"
import { confirmDialog } from "@/components/common/confirm-dialog"

interface SecretItem {
  key: string
  label: string
  category: string
  is_secret: boolean
  configured: boolean
  source: "db" | "env" | "none"
  value: string
  masked_value: string
  placeholder: string
  hint: string
}

const CATEGORIES: { id: string; title: string; desc: string }[] = [
  { id: "llm", title: "大模型服务（OpenAI 兼容 / DeepSeek）", desc: "驱动 AI 旅伴、内置工作流引擎与智能规划" },
  { id: "spark", title: "讯飞星火 Spark Lite（可选）", desc: "用于景点简介与短文本快速生成" },
  { id: "map", title: "高德地图与 MCP 专属地图", desc: "用于地理编码、路径规划、天气查询与站内地图" },
  { id: "storage", title: "对象存储（MinIO）", desc: "留空时自动回退到本地目录存储" },
]

export function SecretConfigCard({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [visible, setVisible] = useState<Record<string, boolean>>({})

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["admin", "secrets"],
    queryFn: async () => (await api.get("/admin/secrets")).data as SecretItem[],
  })

  const save = useMutation({
    mutationFn: async (values: Record<string, string>) =>
      (await api.put("/admin/secrets", { values })).data as { changed_keys: string[] },
    onSuccess: (res) => {
      setDraft({})
      qc.invalidateQueries({ queryKey: ["admin", "secrets"] })
      qc.invalidateQueries({ queryKey: ["admin", "system-config"] })
      if (res.changed_keys.length > 0) {
        toast.success(`已加密保存 ${res.changed_keys.length} 项配置并热生效`)
      } else {
        toast.info("未检测到配置变更")
      }
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "保存失败"),
  })

  const dirtyKeys = Object.keys(draft).filter((k) => {
    const item = items.find((i) => i.key === k)
    if (!item) return false
    if (item.is_secret) return draft[k].trim().length > 0
    return draft[k] !== item.value
  })

  async function handleClear(item: SecretItem) {
    const ok = await confirmDialog({
      title: `清除「${item.label}」的在线配置？`,
      description: "清除后将回退使用服务端 .env 中的配置（若未配置则为空）。",
      confirmText: "确认清除",
      destructive: true,
    })
    if (!ok) return
    save.mutate({ [item.key]: "__CLEAR__" })
  }

  function handleSave() {
    const payload: Record<string, string> = {}
    for (const k of dirtyKeys) {
      payload[k] = draft[k]
    }
    save.mutate(payload)
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4" /> API 密钥与外部服务配置
            </CardTitle>
            <CardDescription className="mt-1">
              所有敏感密钥均使用服务端 <code className="bg-muted rounded px-1">APP_SECRET</code> 加密后存储，接口永不下发明文，修改后即时热生效并记录审计日志。
            </CardDescription>
          </div>
          <Badge variant="outline" className="gap-1 text-emerald-600 border-emerald-500/30 bg-emerald-500/5">
            <ShieldCheck className="size-3.5" /> 加密存储 · 脱敏展示
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <p className="text-muted-foreground text-sm">加载配置中…</p>
        ) : (
          CATEGORIES.map((cat) => {
            const group = items.filter((i) => i.category === cat.id)
            if (group.length === 0) return null
            return (
              <div key={cat.id} className="space-y-3 rounded-lg border p-4">
                <div>
                  <h4 className="text-sm font-medium">{cat.title}</h4>
                  <p className="text-muted-foreground text-xs">{cat.desc}</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  {group.map((item) => {
                    const currentVal = draft[item.key] !== undefined ? draft[item.key] : item.is_secret ? "" : item.value
                    const isShown = !!visible[item.key]
                    return (
                      <div key={item.key} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor={`secret-${item.key}`} className="text-xs font-medium">
                            {item.label}
                          </Label>
                          <div className="flex items-center gap-1.5">
                            {item.configured ? (
                              <Badge variant="success" className="h-5 px-1.5 text-[10px]">
                                {item.source === "db" ? "在线加密" : ".env"}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                                未配置
                              </Badge>
                            )}
                            {canManage && item.source === "db" && (
                              <button
                                type="button"
                                title="清除在线覆盖"
                                onClick={() => handleClear(item)}
                                className="text-muted-foreground hover:text-destructive p-0.5 transition-colors"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="relative flex items-center">
                          <Input
                            id={`secret-${item.key}`}
                            type={item.is_secret && !isShown ? "password" : "text"}
                            autoComplete="new-password"
                            disabled={!canManage}
                            value={currentVal}
                            placeholder={
                              item.is_secret
                                ? item.configured
                                  ? `已配置 (${item.masked_value})，留空保持不变`
                                  : item.placeholder || "输入新密钥"
                                : item.placeholder
                            }
                            onChange={(e) => setDraft({ ...draft, [item.key]: e.target.value })}
                            className={item.is_secret ? "pr-9 text-sm" : "text-sm"}
                          />
                          {item.is_secret && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() => setVisible((v) => ({ ...v, [item.key]: !v[item.key] }))}
                              className="text-muted-foreground hover:text-foreground absolute right-2.5 p-1"
                              title={isShown ? "隐藏输入" : "显示输入"}
                            >
                              {isShown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                            </button>
                          )}
                        </div>
                        {item.hint && <p className="text-muted-foreground text-[11px]">{item.hint}</p>}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })
        )}

        <div className="flex items-center justify-between pt-1">
          <p className="text-muted-foreground text-xs">
            提示：敏感密钥输入框留空不会覆盖已有值；如需移除在线配置请点击字段右上角清除图标。
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={dirtyKeys.length === 0 || save.isPending}
              onClick={() => setDraft({})}
            >
              重置输入
            </Button>
            <Button
              size="sm"
              disabled={!canManage || dirtyKeys.length === 0 || save.isPending}
              onClick={handleSave}
            >
              {save.isPending ? "加密保存中…" : `保存配置${dirtyKeys.length ? ` (${dirtyKeys.length})` : ""}`}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
