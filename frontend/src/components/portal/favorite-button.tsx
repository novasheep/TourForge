import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Heart } from "lucide-react"
import { toast } from "sonner"
import { createFavorite, deleteFavorite, fetchFavorites } from "@/lib/user-api"
import { useAuth } from "@/lib/auth"
import { cn } from "@/lib/utils"

interface FavoriteButtonProps {
  targetType: "village" | "resource" | "itinerary"
  targetId: number
  note?: string
  /** 视觉风格：浅色背景上用 dark，图片/深色背景上用 light */
  tone?: "dark" | "light"
  /** 显示文字（否则仅图标按钮） */
  withLabel?: boolean
  className?: string
}

/** 收藏/取消收藏按钮：登录后可用，反映已收藏状态。 */
export function FavoriteButton({ targetType, targetId, note = "", tone = "dark", withLabel = false, className }: FavoriteButtonProps) {
  const { auth } = useAuth()
  const qc = useQueryClient()

  const { data: favorites = [] } = useQuery({
    queryKey: ["user", "favorites"],
    queryFn: fetchFavorites,
    enabled: !!auth?.token,
  })
  const existing = favorites.find((f) => f.target_type === targetType && f.target_id === targetId)

  const toggle = useMutation({
    mutationFn: async () => {
      if (existing) await deleteFavorite(existing.id)
      else await createFavorite({ target_type: targetType, target_id: targetId, note })
    },
    onSuccess: () => {
      toast.success(existing ? "已取消收藏" : "已加入收藏")
      qc.invalidateQueries({ queryKey: ["user", "favorites"] })
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "操作失败"),
  })

  if (!auth?.token) return null

  const active = !!existing
  return (
    <button
      type="button"
      disabled={toggle.isPending}
      onClick={() => toggle.mutate()}
      aria-label={active ? "取消收藏" : "收藏"}
      className={cn(
        "portal-ring inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-60",
        tone === "light"
          ? "bg-white/85 text-portal-ink backdrop-blur hover:bg-white"
          : "border border-portal-line bg-white hover:bg-portal-forest/8",
        active && tone === "dark" && "border-portal-forest text-portal-forest",
        className,
      )}
    >
      <Heart className={cn("size-4", active && "fill-current text-portal-forest")} />
      {withLabel && (active ? "已收藏" : "收藏")}
    </button>
  )
}
