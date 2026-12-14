import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckSquare, Heart, LayoutGrid, List, Loader2, MapPinned, Sparkles, Trash2, X } from "lucide-react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { SmartImage } from "@/components/portal/smart-image"
import { confirmDialog } from "@/components/common/confirm-dialog"
import { batchDeleteFavorites, deleteFavorite, fetchFavorites } from "@/lib/user-api"
import { cn } from "@/lib/utils"

const TYPE_LABEL: Record<string, string> = {
  village: "乡村目的地",
  resource: "体验资源",
  experience: "文化体验",
  itinerary: "旅行行程",
  community_post: "社区攻略",
  culture: "文化内容",
}
const TYPE_ICON: Record<string, typeof MapPinned> = {
  village: MapPinned,
  resource: Sparkles,
  experience: Sparkles,
  itinerary: MapPinned,
  community_post: Sparkles,
  culture: Sparkles,
}

const FILTERS = [
  { value: "", label: "全部" },
  { value: "village", label: "目的地" },
  { value: "resource", label: "体验资源" },
  { value: "itinerary", label: "行程" },
  { value: "community_post", label: "社区攻略" },
]

const COVER_GRADIENTS = [
  "from-[#2f6b4f] to-[#7ba98c]",
  "from-[#3d6b7a] to-[#8fb7c2]",
  "from-[#7a5c3d] to-[#c2ac8f]",
  "from-[#5c4a7a] to-[#a89fc2]",
]

function typeLabel(type: string) {
  return TYPE_LABEL[type] || type || "收藏"
}

export default function FavoritesPage() {
  const qc = useQueryClient()
  const [keyword, setKeyword] = useState("")
  const [filter, setFilter] = useState("")
  const [view, setView] = useState<"grid" | "list">(() => (localStorage.getItem("xj_fav_view") === "list" ? "list" : "grid"))
  const [selected, setSelected] = useState<Set<number>>(new Set())

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["user", "favorites"],
    queryFn: fetchFavorites,
  })

  const remove = useMutation({
    mutationFn: (id: number) => deleteFavorite(id),
    onSuccess: () => {
      toast.success("已取消收藏")
      qc.invalidateQueries({ queryKey: ["user", "favorites"] })
    },
    onError: () => toast.error("取消收藏失败"),
  })

  const batchRemove = useMutation({
    mutationFn: (ids: number[]) => batchDeleteFavorites(ids),
    onSuccess: (res) => {
      toast.success(`已取消 ${res.deleted} 个收藏`)
      setSelected(new Set())
      qc.invalidateQueries({ queryKey: ["user", "favorites"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "批量取消失败"),
  })

  const visible = useMemo(
    () =>
      items.filter((item) => {
        if (filter && item.target_type !== filter) return false
        if (!keyword) return true
        const haystack = `${item.title || item.note} ${typeLabel(item.target_type)} ${item.target_id}`
        return haystack.includes(keyword)
      }),
    [items, filter, keyword],
  )

  const countBy = (type: string) => items.filter((item) => item.target_type === type).length
  const allChecked = visible.length > 0 && visible.every((i) => selected.has(i.id))

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(visible.map((i) => i.id)))
  }
  function switchView(next: "grid" | "list") {
    setView(next)
    localStorage.setItem("xj_fav_view", next)
  }
  async function removeSelected() {
    const ids = [...selected]
    if (!ids.length) return
    if (await confirmDialog({ title: "取消收藏", description: `确认取消选中的 ${ids.length} 个收藏？`, destructive: true })) {
      batchRemove.mutate(ids)
    }
  }
  /** 单条取消收藏：先确认。 */
  async function removeOne(id: number, e?: React.MouseEvent) {
    e?.preventDefault()
    e?.stopPropagation()
    if (await confirmDialog({ title: "取消收藏", description: "确认取消这条收藏？", destructive: true })) {
      remove.mutate(id)
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl p-4 md:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="space-text text-sm font-medium">我的收藏</p>
          <h1 className="mt-1 text-2xl font-semibold">收藏夹</h1>
          <p className="text-muted-foreground mt-1 text-sm">把感兴趣的村落、体验、攻略和行程统一收好，规划时可直接回看。</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border p-0.5">
            <button
              type="button"
              aria-label="卡片视图"
              onClick={() => switchView("grid")}
              className={cn("grid size-8 place-items-center rounded-sm", view === "grid" ? "space-soft space-text" : "text-muted-foreground hover:bg-muted")}
            >
              <LayoutGrid className="size-4" />
            </button>
            <button
              type="button"
              aria-label="列表视图"
              onClick={() => switchView("list")}
              className={cn("grid size-8 place-items-center rounded-sm", view === "list" ? "space-soft space-text" : "text-muted-foreground hover:bg-muted")}
            >
              <List className="size-4" />
            </button>
          </div>
          <Button variant="outline" asChild>
            <Link to="/discover">继续探索</Link>
          </Button>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric value={items.length} label="全部收藏" />
        <Metric value={countBy("village")} label="乡村目的地" />
        <Metric value={countBy("resource") + countBy("experience")} label="体验资源" />
        <Metric value={countBy("itinerary")} label="旅行行程" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input className="space-input max-w-xs" placeholder="搜索收藏名称、类型或编号" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
        <div className="bg-muted flex rounded-md p-1">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              className={cn("rounded px-3 py-1 text-sm", filter === f.value ? "bg-background shadow-sm" : "text-muted-foreground")}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>
        {visible.length > 0 && (
          <label className="text-muted-foreground ml-auto flex items-center gap-1.5 text-sm">
            <input type="checkbox" className="size-4" checked={allChecked} onChange={toggleAll} />
            全选
          </label>
        )}
        {selected.size > 0 && (
          <Button variant="outline" size="sm" className="text-destructive" disabled={batchRemove.isPending} onClick={removeSelected}>
            <Trash2 className="size-4" /> 取消收藏（{selected.size}）
          </Button>
        )}
      </div>

      {isLoading ? (
        <p className="text-muted-foreground flex items-center gap-2 py-10 text-sm">
          <Loader2 className="size-4 animate-spin" /> 正在读取收藏…
        </p>
      ) : items.length === 0 ? (
        <Card className="rounded-xl">
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <Heart className="space-text/40 size-10" />
            <p className="text-muted-foreground text-sm">暂无收藏。可以从乡村详情、景点详情或行程页收藏真实资源。</p>
            <Button asChild className="space-btn">
              <Link to="/discover">去发现乡野</Link>
            </Button>
          </CardContent>
        </Card>
      ) : visible.length === 0 ? (
        <p className="text-muted-foreground py-10 text-sm">当前筛选下没有匹配收藏。</p>
      ) : view === "grid" ? (
        <div className="grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => {
            const Icon = TYPE_ICON[item.target_type] || Sparkles
            const grad = COVER_GRADIENTS[item.id % COVER_GRADIENTS.length]
            const title = item.title || item.note || `${typeLabel(item.target_type)} #${item.target_id}`
            const inner = (
              <>
                <div className="relative">
                  {item.cover_image_url ? (
                    <SmartImage src={item.cover_image_url} alt={title} className="aspect-[3/2] w-full rounded-xl" imgClassName="transition-transform duration-500 group-hover:scale-[1.04]" />
                  ) : (
                    <div className={`flex aspect-[3/2] w-full items-end rounded-xl bg-gradient-to-br ${grad} p-4 transition-transform duration-500 group-hover:scale-[1.04]`}>
                      <span className="line-clamp-2 text-lg font-semibold text-white">{title}</span>
                    </div>
                  )}
                  {/* 左上角：类型小方块图标 */}
                  <span className="absolute top-2 left-2 grid size-7 place-items-center rounded-md bg-black/45 text-white backdrop-blur">
                    <Icon className="size-4" />
                  </span>
                  {/* 右上角：选择框 */}
                  <label
                    className="absolute top-2 right-2 grid size-6 cursor-pointer place-items-center rounded-md bg-white/85 backdrop-blur"
                    onClick={(e) => e.stopPropagation()}
                    title="选择"
                  >
                    <input type="checkbox" className="size-4" checked={selected.has(item.id)} onChange={() => toggle(item.id)} />
                  </label>
                </div>
                <div className="mt-3.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-medium leading-snug">{title}</h3>
                    <p className="text-muted-foreground mt-1 text-xs">{typeLabel(item.target_type)}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="取消收藏"
                    className="text-muted-foreground hover:text-destructive mt-0.5 shrink-0"
                    onClick={(e) => removeOne(item.id, e)}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </>
            )
            return item.link ? (
              <Link key={item.id} to={item.link} className={cn("portal-ring group block", selected.has(item.id) && "opacity-80")}>
                {inner}
              </Link>
            ) : (
              <div key={item.id} className="group block">{inner}</div>
            )
          })}
        </div>
      ) : (
        <Card className="rounded-xl">
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left">
                  <th className="w-10 p-3">
                    <input type="checkbox" className="size-4" checked={allChecked} onChange={toggleAll} aria-label="全选" />
                  </th>
                  <th className="p-3">名称</th>
                  <th className="hidden p-3 sm:table-cell">类型</th>
                  <th className="p-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => {
                  const Icon = TYPE_ICON[item.target_type] || Sparkles
                  const title = item.title || item.note || `${typeLabel(item.target_type)} #${item.target_id}`
                  return (
                    <tr key={item.id} className={cn("hover:bg-muted/40 border-b last:border-b-0", selected.has(item.id) && "bg-muted/30")}>
                      <td className="p-3">
                        <input type="checkbox" className="size-4" checked={selected.has(item.id)} onChange={() => toggle(item.id)} aria-label={`选择 ${title}`} />
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          <span className="space-soft space-text grid size-7 shrink-0 place-items-center rounded-md">
                            <Icon className="size-4" />
                          </span>
                          {item.link ? (
                            <Link to={item.link} className="hover:text-primary truncate font-medium">{title}</Link>
                          ) : (
                            <span className="truncate font-medium">{title}</span>
                          )}
                        </div>
                      </td>
                      <td className="text-muted-foreground hidden p-3 sm:table-cell">{typeLabel(item.target_type)}</td>
                      <td className="p-3">
                        <div className="flex items-center justify-end gap-1">
                          {item.link && (
                            <Button variant="ghost" size="sm" asChild>
                              <Link to={item.link}><CheckSquare className="size-4" /> 查看</Link>
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={(e) => removeOne(item.id, e)}>
                            <Trash2 className="size-4" /> 取消
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function Metric({ value, label }: { value: number; label: string }) {
  return (
    <Card className="rounded-xl">
      <CardContent className="p-4">
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        <p className="text-muted-foreground mt-0.5 text-xs">{label}</p>
      </CardContent>
    </Card>
  )
}
