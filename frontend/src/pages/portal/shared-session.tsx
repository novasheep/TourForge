import { useParams, Link } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, Loader2, Share2, UserRound } from "lucide-react"
import { MarkdownMessage } from "@/components/user/markdown"
import { fetchSharedSession } from "@/lib/user-api"

/** 公开只读的会话分享页：任何人凭链接可查看整段对话（含攻略与地图），无需登录。 */
export default function SharedSessionPage() {
  const { token } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ["shared-session", token],
    queryFn: () => fetchSharedSession(token || ""),
    enabled: !!token,
  })

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" /> 正在读取分享内容…
      </div>
    )
  }

  if (!data) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-2xl flex-col items-center justify-center px-6 text-center">
        <Share2 className="size-7 text-portal-sage" />
        <h1 className="mt-4 text-xl font-semibold">分享链接不存在或已失效</h1>
        <p className="mt-2 max-w-md text-sm leading-7 text-portal-warmgray">
          作者可能已取消分享。你仍然可以先去发现乡野，或自己让 AI 规划一段旅程。
        </p>
        <Link
          to="/app/ai"
          className="portal-ring mt-6 rounded-full bg-portal-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-[#245741]"
        >
          让 AI 帮我规划
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-10 md:py-14">
      <Link to="/" className="portal-ring inline-flex items-center gap-1.5 text-sm text-portal-warmgray hover:text-portal-ink">
        <ArrowLeft className="size-4" /> TourForge
      </Link>

      <header className="mt-5 border-b border-portal-line pb-5">
        <p className="flex items-center gap-1.5 text-xs font-medium text-portal-forest">
          <Share2 className="size-3.5" /> 分享的旅行会话
        </p>
        <h1 className="mt-2 text-[26px] leading-tight font-semibold tracking-tight text-balance sm:text-[32px]">
          {data.title || "旅行会话"}
        </h1>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-portal-warmgray">
          <UserRound className="size-4" /> 只读分享 · {data.messages.length} 条消息
        </p>
      </header>

      <div className="mt-8 flex flex-col gap-6">
        {data.messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[82%] rounded-[18px] rounded-tr-sm bg-portal-forest/8 px-4 py-3 text-[15px] leading-7 whitespace-pre-wrap">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={i} className="min-w-0">
              <MarkdownMessage content={m.content} />
            </div>
          ),
        )}
        {data.messages.length === 0 && (
          <p className="text-center text-sm text-portal-warmgray">这段会话还没有内容。</p>
        )}
      </div>

      <div className="mt-12 border-t border-portal-line pt-6 text-center">
        <Link
          to="/app/ai"
          className="portal-ring inline-flex items-center gap-1.5 rounded-full bg-portal-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-[#245741]"
        >
          我也要让 AI 帮我规划
        </Link>
      </div>
    </div>
  )
}
