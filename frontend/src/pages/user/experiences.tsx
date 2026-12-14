import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router-dom"
import { Heart, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { createFavorite, fetchVillageResources, type Resource } from "@/lib/user-api"
import { useAuth } from "@/lib/auth"

const EXPERIENCE_TYPES = ["workshop", "culture", "cafe", "homestay"]

export default function ExperiencesPage() {
  const { auth } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: all = [], isLoading } = useQuery({ queryKey: ["user", "experiences"], queryFn: () => fetchVillageResources(1) })
  const items = all.filter((item) => EXPERIENCE_TYPES.includes(item.resource_type))

  const fav = useMutation({
    mutationFn: (item: Resource) => createFavorite({ target_type: "resource", target_id: item.id, note: item.name }),
    onSuccess: () => {
      toast.success("已收藏体验")
      qc.invalidateQueries({ queryKey: ["user", "favorites"] })
    },
    onError: () => toast.error("收藏失败"),
  })

  function save(item: Resource) {
    if (!auth?.token) {
      navigate("/login?redirect=/app/experiences")
      return
    }
    fav.mutate(item)
  }

  return (
    <div className="mx-auto w-full max-w-6xl p-4 md:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="space-text text-sm font-bold">文化体验</p>
          <h1 className="mt-1 text-2xl font-semibold">按审核状态展示可咨询、可预约或待核验的文化与农旅体验</h1>
          <p className="text-muted-foreground mt-2 max-w-2xl text-sm">
            当前优先接入已入库资源。未核实开放时间、价格和承载量的信息只展示咨询入口，不承诺即时预约。
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/app/ai">用体验生成行程</Link>
        </Button>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground flex items-center gap-2 py-10 text-sm"><Loader2 className="size-4 animate-spin" /> 正在读取体验资源…</p>
      ) : !items.length ? (
        <div className="text-muted-foreground rounded-xl border bg-card p-6 text-sm">暂无体验资源。请在后台完成资料审核和资源入库。</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="flex flex-col rounded-xl border bg-card p-4">
              <span className="text-[#9a6b3f] text-xs font-bold">{item.resource_type} · {item.verification_status}</span>
              <h3 className="mt-2 font-semibold">{item.name}</h3>
              <p className="text-muted-foreground mt-1 line-clamp-3 flex-1 text-sm">{item.description}</p>
              <p className="text-muted-foreground mt-2 text-sm">开放状态：{item.availability_status || "未知"}；容量：{item.remaining ?? 0}/{item.capacity ?? 0}</p>
              <Button variant="outline" className="mt-3 w-full" onClick={() => save(item)}>
                <Heart className="size-4" /> 收藏体验
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
