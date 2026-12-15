import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { useI18n } from "@/lib/i18n"
import {
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
  useExternalStoreRuntime,
  useMessagePartReasoning,
  useMessagePartText,
  unstable_useComposerInput,
  type AppendMessage,
  type ThreadMessageLike,
} from "@assistant-ui/react"
import {
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Heart,
  Loader2,
  MapPinned,
  Menu,
  Mic,
  MoreVertical,
  Pencil,
  PanelLeft,
  PanelLeftOpen,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { TripCard } from "@/components/user/trip-card"
import { GuideReferenceProvider, ReferencedGuide } from "@/components/user/guide-references"
import { SidebarUser } from "@/components/user/sidebar-user"
import { SessionTrashPanel } from "@/components/user/session-trash-panel"
import { SessionManagePanel } from "@/components/user/session-manage-dialog"
import { BrandLogo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api, streamAgentMessage } from "@/lib/api"
import {
  createItineraryFromGuide,
  deleteSession,
  fetchItineraries,
  fetchSessionMessages,
  fetchSessions,
  renameSession,
  restoreSession,
  shareSession,
  unshareSession,
  type ChatSession,
  type GuideStop,
  type Itinerary,
} from "@/lib/user-api"
import { useAuth } from "@/lib/auth"
import { useSiteConfig } from "@/lib/site-config"
import { cn } from "@/lib/utils"
import { useSpaceRoot } from "@/lib/space-theme"

const GUEST_KEY = "xj_react_guest_id"

function guestId(): string {
  let id = localStorage.getItem(GUEST_KEY)
  if (!id) {
    id = `guest_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`
    localStorage.setItem(GUEST_KEY, id)
  }
  return id
}

/** 剥离思考标记：后端按 <think> 分流，但兜底再过滤一次，避免原始思维泄漏到正文。 */
function stripThink(text: string) {
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/<think[\s\S]*$/g, "")
}

function stripComments(text: string) {
  return text.replace(/<!--[\s\S]*?-->/g, "")
}

interface UiMessage {
  id: string
  role: "user" | "assistant"
  content: string
  reasoning: string
  createdAt: string
  pending?: boolean
}

function toUiMessages(rows: Awaited<ReturnType<typeof fetchSessionMessages>>): UiMessage[] {
  return rows
    .filter((row) => row.role === "user" || row.role === "assistant")
    .map((row) => ({
      id: `db-${row.id}`,
      role: row.role as "user" | "assistant",
      content: row.content || "",
      reasoning: row.reasoning || "",
      createdAt: row.created_at || new Date().toISOString(),
    }))
}

function extractText(message: AppendMessage) {
  const content = (message as any).content
  if (typeof content === "string") return content.trim()
  if (Array.isArray(content)) {
    return content
      .map((part) => (part?.type === "text" ? String(part.text || "") : ""))
      .join("\n")
      .trim()
  }
  return ""
}

/** 把一条消息转成 assistant-ui 的 parts：先 reasoning 段，再正文段。 */
function convertMessage(message: UiMessage): ThreadMessageLike {
  const parts: any[] = []
  if (message.reasoning) {
    parts.push({ type: "reasoning", text: message.reasoning, status: message.pending ? "running" : "complete" })
  }
  const text = message.content || ""
  parts.push({ type: "text", text, status: message.pending ? "running" : "complete" })
  return { id: message.id, role: message.role, content: parts as any, createdAt: new Date(message.createdAt) }
}

/** 思考过程：流式实时打印，思考结束后自动折叠（可手动展开回看）。 */
function ReasoningPart() {
  const { locale } = useI18n()
  const isEn = locale === "en"
  const actions = useContext(ChatActionsContext)
  const messageId = useAuiState((s) => s.message.id)
  const live = actions?.messages.find((m) => m.id === messageId)
  const partText = useMessagePartReasoning().text
  const text = live ? live.reasoning : partText
  const streaming = !!live?.pending
  const [manual, setManual] = useState<boolean | null>(null)
  const prevStreaming = useRef(streaming)
  useEffect(() => {
    // 思考结束（running → complete）时自动折叠
    if (prevStreaming.current && !streaming) setManual(null)
    prevStreaming.current = streaming
  }, [streaming])
  const open = manual ?? streaming
  if (!text.trim()) return null
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setManual(!open)}
        className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-xs font-medium"
      >
        {streaming ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
        {streaming ? (isEn ? "Thinking…" : "大模型正在思考…") : (isEn ? "Thought Process" : "思考过程")}
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-1.5 rounded-md border-l-[3px] border-border bg-muted px-3 py-2 text-[13px] leading-6 whitespace-pre-wrap text-muted-foreground">
          {stripComments(text) || (isEn ? "Connecting to model…" : "正在连接大模型…")}
        </div>
      )}
    </div>
  )
}

/** 用户消息的复制/编辑，以及 AI 攻略的分享，和「编辑中」状态。 */
const ChatActionsContext = createContext<{
  onEditUser: (text: string) => void
  onRegenerate: (text: string) => void
  onShare: () => void
  editingId: string | null
  setEditingId: (id: string | null) => void
  /** 当前会话消息（本地状态），供思考/正文组件读取实时内容 */
  messages: UiMessage[]
  /** 生成专属地图：只在指定消息（最后一条 AI 攻略）的操作行显示 */
  mapBtn: { forId: string | null; hasMap: boolean; loading: boolean; onClick: () => void }
} | null>(null)

/** 最近一次发送的用户文本，供 AI 消息的「重新生成」复用。 */
const lastUserTextRef = { current: "" }

/** 位置授权开关的本地缓存（会话管理里切换时更新），默认关闭。 */
let locationEnabledRef = false

/** 位置授权开启时获取浏览器定位（失败/拒绝则返回空，附文字位置兜底无）。 */
function getCurrentPosition(): Promise<{ longitude: number; latitude: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ longitude: pos.coords.longitude, latitude: pos.coords.latitude }),
      () => resolve(null),
      { timeout: 5000, maximumAge: 300000 },
    )
  })
}

/** 按位置授权开关决定是否附带定位。 */
async function getLocationIfEnabled() {
  if (!locationEnabledRef) return {}
  const loc = await getCurrentPosition()
  return loc ? { longitude: loc.longitude, latitude: loc.latitude } : {}
}

/** 内联编辑态：气泡变成可编辑输入框，配「取消 / 发送」。 */
function InlineUserEditor({ text }: { text: string }) {
  const actions = useContext(ChatActionsContext)
  const [value, setValue] = useState(text)
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    try {
      el.setSelectionRange(el.value.length, el.value.length)
    } catch {
      /* ignore */
    }
  }, [])

  const submit = () => {
    const next = value.trim()
    if (!next || next === text.trim()) {
      actions?.setEditingId(null)
      return
    }
    actions?.setEditingId(null)
    actions?.onEditUser(next)
  }

  return (
    <div className="w-[min(560px,72vw)] rounded-[18px] rounded-tr-sm border border-[#c9d3cc] bg-card px-3 py-2 text-left shadow-xs">
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") actions?.setEditingId(null)
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault()
            submit()
          }
        }}
        rows={Math.min(10, Math.max(2, value.split("\n").length))}
        className="w-full resize-none bg-transparent text-[15px] leading-7 outline-none"
        aria-label="编辑消息"
      />
      <div className="mt-2 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => actions?.setEditingId(null)}
          className="rounded-full border border-border bg-card px-4 py-1.5 text-sm hover:bg-muted"
        >
          取消
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!value.trim()}
          className="rounded-full bg-[#1f2320] px-4 py-1.5 text-sm text-white hover:bg-[#2f6b4f] disabled:opacity-50"
        >
          发送
        </button>
      </div>
    </div>
  )
}

/** 悬停提示：深色胶囊 + 上方小三角，样式对齐输入框「分享」气泡。 */
function TipTooltip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span className="pointer-events-none absolute top-full left-1/2 z-30 mt-2 -translate-x-1/2 rounded-lg bg-[#1f2320] px-2.5 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 transition-opacity group-hover/tip:opacity-100">
        {label}
        <span className="absolute bottom-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-b-[#1f2320]" />
      </span>
    </span>
  )
}

function UserTextPart() {
  const actions = useContext(ChatActionsContext)
  const text = useMessagePartText().text
  const messageId = useAuiState((s) => s.message.id)
  const isEditing = actions?.editingId === messageId
  const [copied, setCopied] = useState(false)

  if (isEditing) {
    return (
      <div className="flex justify-end">
        <InlineUserEditor text={text} />
      </div>
    )
  }

  return (
    <div className="flex w-full justify-end">
      <div className="group/umsg flex max-w-[85%] flex-col items-end gap-1">
        <div className="space-bubble rounded-[18px] rounded-tr-sm px-4 py-3 shadow-xs">
          <div className="text-[15px] leading-7 whitespace-pre-wrap">{text}</div>
        </div>
        {/* 操作按钮在气泡下方，悬停时才出现 */}
        <div className="flex items-center gap-0.5 pr-1 text-muted-foreground opacity-0 transition-opacity group-hover/umsg:opacity-100 group-focus-within/umsg:opacity-100">
          <TipTooltip label={copied ? "已复制" : "复制"}>
            <button
              type="button"
              aria-label="复制"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(text)
                  .then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 2000)
                  })
                  .catch(() => {})
              }}
              className="grid size-7 place-items-center rounded-md hover:bg-black/5 hover:text-foreground"
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            </button>
          </TipTooltip>
          <TipTooltip label="编辑">
            <button
              type="button"
              aria-label="编辑消息"
              onClick={() => actions?.setEditingId(messageId)}
              className="grid size-7 place-items-center rounded-md hover:bg-black/5 hover:text-foreground"
            >
              <Pencil className="size-4" />
            </button>
          </TipTooltip>
        </div>
      </div>
    </div>
  )
}

/** 规划中占位：转圈图标 + “正在为你规划旅行攻略…”（正文到达前显示）。 */
function PlanningPlaceholder() {
  const actions = useContext(ChatActionsContext)
  const messageId = useAuiState((s) => s.message.id)
  const live = actions?.messages.find((m) => m.id === messageId)
  const part = useMessagePartText()
  const raw = live ? live.content : part.text
  const hasText = (raw || "").trim().length > 0
  const streaming = live ? !!live.pending : (part.status as any)?.type === "running"
  if (hasText || !streaming) return null
  return (
    <p className="text-muted-foreground flex items-center gap-2 text-sm">
      <Loader2 className="size-4 animate-spin" /> 正在为你规划旅行攻略…
    </p>
  )
}

function AssistantTextPart() {
  const actions = useContext(ChatActionsContext)
  const messageId = useAuiState((s) => s.message.id)
  const live = actions?.messages.find((m) => m.id === messageId)
  const partText = useMessagePartText().text
  const raw = live ? live.content : partText
  const [copied, setCopied] = useState(false)
  const plain = stripThink(raw)
  if (!plain) return <PlanningPlaceholder />
  return (
    <div className="group/msg relative">
      <ReferencedGuide content={plain} pending={!!live?.pending} />
      <div className="mt-1 flex items-center gap-1 text-muted-foreground opacity-0 transition-opacity group-hover/msg:opacity-100">
        <TipTooltip label={copied ? "已复制" : "复制"}>
          <button
            type="button"
            aria-label="复制"
            onClick={() => {
              navigator.clipboard
                ?.writeText(plain)
                .then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                })
                .catch(() => {})
            }}
            className="grid size-7 place-items-center rounded-md hover:bg-black/5 hover:text-foreground"
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          </button>
        </TipTooltip>
        <TipTooltip label="重新生成">
          <button
            type="button"
            aria-label="重新生成"
            onClick={() => actions?.onRegenerate(lastUserTextRef.current)}
            className="grid size-7 place-items-center rounded-md hover:bg-black/5 hover:text-foreground"
          >
            <RotateCcw className="size-4" />
          </button>
        </TipTooltip>
        <TipTooltip label="分享到社区">
          <button
            type="button"
            aria-label="分享到社区"
            onClick={() => actions?.onShare()}
            className="grid size-7 place-items-center rounded-md hover:bg-black/5 hover:text-foreground"
          >
            <Share2 className="size-4" />
          </button>
        </TipTooltip>
      </div>
      {/* 生成专属地图：最后一条 AI 攻略后常显，图标 + 文字，右对齐 */}
      {actions?.mapBtn.forId === messageId && (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            disabled={actions.mapBtn.loading}
            onClick={() => actions.mapBtn.onClick()}
            className="space-text inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-sm hover:bg-muted disabled:opacity-60"
          >
            {actions.mapBtn.loading ? <Loader2 className="size-4 animate-spin" /> : <MapPinned className="size-4" />}
            {actions.mapBtn.loading ? "解析中…" : actions.mapBtn.hasMap ? "重新生成专属旅行地图" : "生成专属旅行地图"}
          </button>
        </div>
      )}
    </div>
  )
}

function ChatMessage() {
  return (
    <MessagePrimitive.Root className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-3">
      <MessagePrimitive.If user>
        <MessagePrimitive.Parts components={{ Text: UserTextPart as any }} />
      </MessagePrimitive.If>
      <MessagePrimitive.If assistant>
        <div className="min-w-0">
          <MessagePrimitive.Parts
            components={{ Text: AssistantTextPart as any, Reasoning: ReasoningPart as any }}
          />
        </div>
      </MessagePrimitive.If>
    </MessagePrimitive.Root>
  )
}

/** 悬浮「回到最新」按钮：仅在向上浏览（未在底部）时出现，点它平滑回到底部。 */
function ScrollToLatestButton({
  scrollRef,
  hasConversation,
}: {
  scrollRef: React.RefObject<HTMLElement | null>
  hasConversation: boolean
}) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !hasConversation) {
      setShow(false)
      return
    }
    const onScroll = () => {
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60
      setShow(!atBottom)
    }
    onScroll()
    el.addEventListener("scroll", onScroll, { passive: true })
    return () => el.removeEventListener("scroll", onScroll)
  }, [scrollRef, hasConversation])

  if (!show) return null
  return (
    <button
      type="button"
      aria-label="回到最新"
      onClick={() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })}
      className="bg-background absolute bottom-[calc(100%+14px)] left-1/2 z-20 grid size-9 -translate-x-1/2 place-items-center rounded-full border shadow-[0_8px_24px_rgba(20,24,22,.16)] transition-colors hover:bg-[#f4f5f2]"
    >
      <ChevronDown className="size-5" />
    </button>
  )
}

/** 按会话切换保存/恢复输入框草稿（每个会话的输入内容各自独立）。 */
function DraftSync({ sessionKey }: { sessionKey: string }) {
  const { value, setText } = unstable_useComposerInput()
  const key = `xj_draft_${sessionKey}`
  const currentKey = useRef(key)
  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    // 切换会话前把上一个会话的草稿存好
    const prevKey = currentKey.current
    if (prevKey !== key) {
      try {
        localStorage.setItem(prevKey, valueRef.current)
      } catch {
        /* ignore */
      }
      currentKey.current = key
    }
    // 恢复当前会话的草稿
    let draft = ""
    try {
      draft = localStorage.getItem(key) || ""
    } catch {
      /* ignore */
    }
    setText(draft)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // 输入过程中持续保存草稿
  useEffect(() => {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* ignore */
    }
  }, [value, key])

  return null
}

/** 把「编辑消息」「重新生成」都接到同一套「以该文案重新发送」逻辑上。 */
function ChatActionsProvider({
  onResend,
  onShare,
  editingId,
  setEditingId,
  messages,
  mapBtn,
  children,
}: {
  onResend: (text: string) => void
  onShare: () => void
  editingId: string | null
  setEditingId: (id: string | null) => void
  messages: UiMessage[]
  mapBtn: { forId: string | null; hasMap: boolean; loading: boolean; onClick: () => void }
  children: React.ReactNode
}) {
  const value = useMemo(
    () => ({ onEditUser: onResend, onRegenerate: onResend, onShare, editingId, setEditingId, messages, mapBtn }),
    [onResend, onShare, editingId, setEditingId, messages, mapBtn],
  )
  return <ChatActionsContext.Provider value={value}>{children}</ChatActionsContext.Provider>
}

function CollapsibleGroup({
  label,
  collapsed,
  onToggle,
  children,
}: {
  label: string
  collapsed: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <div className="mb-1">
      <button
        onClick={onToggle}
        className="group/sec text-muted-foreground hover:text-foreground flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium"
      >
        {label}
        <ChevronDown className={cn("size-3.5 opacity-0 transition-all group-hover/sec:opacity-100", collapsed && "-rotate-90")} />
      </button>
      {!collapsed && <div className="grid gap-0.5">{children}</div>}
    </div>
  )
}

/** 左下角用户区，点击弹出菜单（个人中心/我的收藏/我的行程/回收站/退出）。 */
export default function AiCompanionPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { auth } = useAuth()
  const activeSessionKey = `xj_react_active_session:${auth?.userId ?? auth?.username}`
  const site = useSiteConfig()
  const { locale } = useI18n()
  const { className: spaceThemeClass, style: spaceThemeStyle } = useSpaceRoot()
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [sessionId, setSessionId] = useState<number | undefined>(undefined)
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [itinerary, setItinerary] = useState<Itinerary | null>(null)
  const [guideStops, setGuideStops] = useState<GuideStop[]>([])
  const [guideDestination, setGuideDestination] = useState("")
  const [mapUrl, setMapUrl] = useState("")
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [renameId, setRenameId] = useState<number | null>(null)
  const [renameText, setRenameText] = useState("")
  const [mapLoading, setMapLoading] = useState(false)
  const [showTrash, setShowTrash] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)

  // 位置授权开关缓存（供发送时判断是否附带定位）
  useEffect(() => {
    if (!auth?.token) {
      locationEnabledRef = false
      return
    }
    import("@/lib/user-api").then(({ fetchPreferences }) =>
      fetchPreferences()
        .then((p) => {
          locationEnabledRef = p.location_enabled
        })
        .catch(() => {}),
    )
  }, [auth?.token])
  const [mapConfirm, setMapConfirm] = useState<null | "itinerary" | "guide">(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("xj_sidebar_collapsed") === "1")
  const [sidebarWidth, setSidebarWidth] = useState(() => Number(localStorage.getItem("xj_sidebar_width")) || 268)
  const [searchOpen, setSearchOpen] = useState(false)
  const [pinned, setPinned] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("xj_pinned_sessions") || "[]")
    } catch {
      return []
    }
  })
  const [composerExpanded, setComposerExpanded] = useState(false)
  const [composerLong, setComposerLong] = useState(false)
  const [expandRows, setExpandRows] = useState(12)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const [pinnedCollapsed, setPinnedCollapsed] = useState(false)
  const [recentCollapsed, setRecentCollapsed] = useState(false)
  const resizingRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const initializedRef = useRef(false)

  const loadSessions = useCallback(async (): Promise<ChatSession[]> => {
    const rows = await fetchSessions()
    setSessions(rows)
    return rows
  }, [])

  const openSession = useCallback(async (id?: number) => {
    abortRef.current?.abort()
    setIsRunning(false)
    // 从回收站 / 会话管理面板切回聊天视图
    setShowTrash(false)
    setManageOpen(false)
    setSessionId(id)
    setItinerary(null)
    setGuideStops([])
    setGuideDestination("")
    setMapUrl("")
    if (!id) {
      localStorage.removeItem(activeSessionKey)
      setMessages([])
      return
    }
    localStorage.setItem(activeSessionKey, String(id))
    setLoadingHistory(true)
    try {
      const [history, itineraries] = await Promise.all([
        fetchSessionMessages(id),
        fetchItineraries({ session_id: id }),
      ])
      setMessages(toUiMessages(history))
      // 记住最近一条用户消息，供「重新生成」复用
      const lastUser = [...history].reverse().find((row) => row.role === "user")
      lastUserTextRef.current = lastUser?.content || ""
      const first = itineraries[0] || null
      setItinerary(first)
      if (first?.map_url) setMapUrl(first.map_url)
    } catch (error: any) {
      setSessionId(undefined)
      localStorage.removeItem(activeSessionKey)
      toast.error(error?.response?.data?.detail || "会话加载失败")
    } finally {
      setLoadingHistory(false)
    }
  }, [activeSessionKey])

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    loadSessions()
      .then((rows) => {
        if (searchParams.get("new") === "1") {
          // 门户首页传入的初始想法：开新会话并预填输入框
          const q = searchParams.get("q") || ""
          setSearchParams({}, { replace: true })
          if (q) {
            try {
              localStorage.setItem("xj_draft_new", q)
            } catch {
              /* ignore */
            }
          }
          return openSession(undefined)
        }
        // 行程详情「查看对话记录」跳转：?session=<id> 直接打开对应会话
        const wantSession = Number(searchParams.get("session") || 0)
        if (wantSession) {
          setSearchParams({}, { replace: true })
          if (rows.some((item) => item.id === wantSession)) {
            openSession(wantSession)
          } else {
            // 该会话可能已被移入回收站：自动恢复后再打开，保证行程「查看对话记录」可用
            restoreSession(wantSession)
              .then(() => loadSessions())
              .then(() => openSession(wantSession))
              .catch(() => toast.error("该对话记录不存在或已被彻底删除"))
          }
          return
        }
        const saved = Number(localStorage.getItem(activeSessionKey))
        if (saved && rows.some((item) => item.id === saved)) openSession(saved)
        else localStorage.removeItem(activeSessionKey)
      })
      .catch(() => toast.error("历史会话加载失败"))
  }, [loadSessions, openSession, searchParams, setSearchParams, activeSessionKey])

  const streamingRef = useRef(false)

  /** 发送一条用户文本：追加「用户 + AI 占位」两条消息并跑完整条流式链路。 */
  const sendText = useCallback(
    async (text: string) => {
      if (!text || streamingRef.current) return
      streamingRef.current = true
      setIsRunning(true)
      setItinerary(null)
      setGuideStops([])
      setGuideDestination("")

      lastUserTextRef.current = text
      const stamp = new Date().toISOString()
      const userId = `u-${Date.now()}`
      const assistantId = `a-${Date.now()}`
      setMessages((prev) => [
        ...prev,
        { id: userId, role: "user", content: text, reasoning: "", createdAt: stamp },
        { id: assistantId, role: "assistant", content: "", reasoning: "", createdAt: stamp, pending: true },
      ])

      const controller = new AbortController()
      abortRef.current = controller
      let streamSessionId = sessionId
      let answer = ""
      let reasoning = ""
      let doneStops: GuideStop[] = []
      let doneDestination = ""
      let doneItineraryId: number | null = null

      const patch = (fields: Partial<UiMessage>) =>
        setMessages((prev) => prev.map((item) => (item.id === assistantId ? { ...item, ...fields } : item)))

      try {
        // 位置授权开启时，尝试获取定位并随需求发送（用户可在会话管理中关闭）
        const loc = await getLocationIfEnabled()
        await streamAgentMessage(
          { message: text, session_id: streamSessionId, guest_id: guestId(), ...loc },
          (event) => {
            // 后端事件字段为 text（Vue 版契约）
            if (event.type === "session" && event.session_id) {
              streamSessionId = Number(event.session_id)
              setSessionId(streamSessionId)
              localStorage.setItem(activeSessionKey, String(streamSessionId))
            } else if (event.type === "reasoning" && event.text) {
              reasoning += String(event.text)
              patch({ reasoning, pending: true })
            } else if (event.type === "delta" && event.text) {
              answer = stripThink(answer + String(event.text))
              patch({ content: answer, pending: true })
            } else if (event.type === "replace") {
              answer = String(event.text || "")
              patch({ content: answer, pending: true })
            } else if (event.type === "done") {
              doneItineraryId = event.itinerary_id ?? null
              doneStops = Array.isArray(event.stops) ? event.stops : []
              doneDestination = event.destination || ""
              patch({ content: answer, pending: false })
            }
          },
          controller.signal,
        )

        setGuideStops(doneStops)
        setGuideDestination(doneDestination)
        if (doneItineraryId) {
          const rows = await fetchItineraries({ session_id: streamSessionId })
          const first = rows[0] || null
          setItinerary(first)
          if (first?.map_url) setMapUrl(first.map_url)
        }
        await loadSessions()
      } catch (error: any) {
        if (error?.status === 404) {
          setSessionId(undefined)
          localStorage.removeItem(activeSessionKey)
        }
        if (controller.signal.aborted) {
          setMessages((prev) =>
            prev.map((item) => (item.id === assistantId ? { ...item, pending: false } : item)),
          )
        } else {
          setMessages((prev) =>
            prev.map((item) =>
              item.id === assistantId
                ? { ...item, content: item.content || "（生成中断，请重试）", pending: false }
                : item,
            ),
          )
          toast.error(error?.message || "生成失败，请稍后重试")
        }
      } finally {
        streamingRef.current = false
        setIsRunning(false)
        abortRef.current = null
      }
    },
    [sessionId, loadSessions, activeSessionKey],
  )

  const handleNewMessage = useCallback(
    async (message: AppendMessage) => {
      const text = extractText(message)
      await sendText(text)
    },
    [sendText],
  )

  /** 编辑某条用户消息 / 重新生成某条回答：删掉对应回答及其后续，以该文案重新发送。 */
  const handleResend = useCallback(
    async (text: string) => {
      const next = (text || "").trim()
      if (!next || streamingRef.current) return
      await sendText(next)
    },
    [sendText],
  )

  const [editingId, setEditingId] = useState<string | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareError, setShareError] = useState("")
  const [shareLink, setShareLink] = useState("")
  const [linkLoading, setLinkLoading] = useState(false)

  const handleCancel = useCallback(async () => {
    abortRef.current?.abort()
    streamingRef.current = false
    setIsRunning(false)
    setMessages((prev) => prev.map((item) => (item.pending ? { ...item, pending: false } : item)))
    toast.info("已停止生成")
  }, [])

  const runtime = useExternalStoreRuntime<UiMessage>({
    messages,
    convertMessage,
    onNew: handleNewMessage,
    onCancel: handleCancel,
    isRunning,
    isLoading: loadingHistory,
    isSendDisabled: loadingHistory || isRunning,
  })

  const handleRename = async (id: number) => {
    const title = renameText.trim()
    if (!title) return
    try {
      await renameSession(id, title)
      toast.success("会话已重命名")
      setRenameId(null)
      setRenameText("")
      loadSessions()
    } catch (error: any) {
      toast.error(error?.response?.data?.detail || "重命名失败")
    }
  }

  const handleDelete = async (id: number) => {
    try {
      await deleteSession(id)
      toast.success("已移入回收站")
      if (sessionId === id) await openSession(undefined)
      loadSessions()
    } catch {
      toast.error("移入回收站失败")
    }
  }

  const runGenerateMap = async (source: "itinerary" | "guide") => {
    setMapConfirm(null)
    setMapLoading(true)
    try {
      let target = itinerary
      if (source === "guide" || !target) {
        const destination =
          guideDestination ||
          (target?.request_json?.destination as string) ||
          sessions.find((item) => item.id === sessionId)?.title?.replace("旅行攻略", "").replace("行程", "") ||
          ""
        target = await createItineraryFromGuide({
          session_id: sessionId,
          guide_text: lastAssistantContent,
          destination,
          title: destination ? `${destination}行程` : "旅行行程",
          stops: guideStops,
        })
        setItinerary(target)
      }
      await api.post(`/itineraries/${target!.id}/confirm`)
      const result = await api.post<{ map_url: string }>(`/itineraries/${target!.id}/amap`, {}, { timeout: 120000 })
      setMapUrl(result.data.map_url)
      setItinerary((prev) => (prev ? { ...prev, map_url: result.data.map_url } : prev))
      toast.success("专属地图已生成")
    } catch (error: any) {
      toast.error(error?.response?.data?.detail || "地图生成失败，请稍后重试")
    } finally {
      setMapLoading(false)
    }
  }

  const filteredSessions = useMemo(() => {
    const matched = searchTerm ? sessions.filter((item) => (item.title || "").includes(searchTerm)) : sessions
    // 置顶的排前，其余保持后端返回顺序（按更新时间倒序）
    return [...matched].sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)))
  }, [sessions, searchTerm, pinned])

  function togglePin(id: number) {
    setPinned((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      localStorage.setItem("xj_pinned_sessions", JSON.stringify(next))
      return next
    })
  }

  function renderSessionRow(item: ChatSession) {
    return (
      <div
        key={item.id}
        className={cn(
          "group flex items-center gap-1 rounded-md px-2 py-1.5 text-sm",
          item.id === sessionId ? "bg-muted font-medium text-foreground" : "hover:bg-muted",
        )}
      >
        <button
          className="min-w-0 flex-1 truncate text-left"
          onClick={() => {
            openSession(item.id)
            setSidebarOpen(false)
          }}
          title={item.title || `会话 #${item.id}`}
        >
          {(item.title || `会话 #${item.id}`).slice(0, 14)}
          {(item.title || "").length > 14 ? "..." : ""}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-6 shrink-0 opacity-0 group-hover:opacity-100" aria-label="会话操作">
              <MoreVertical className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => togglePin(item.id)}>
              <Pin className="size-4" /> {pinned.includes(item.id) ? "取消置顶" : "置顶"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setRenameId(item.id)
                setRenameText(item.title || "")
              }}
            >
              <Pencil className="size-4" /> 重命名
            </DropdownMenuItem>
            <DropdownMenuItem className="text-destructive" onClick={() => handleDelete(item.id)}>
              <Trash2 className="size-4" /> 删除
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    )
  }

  const lastAssistantContent = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "assistant" && messages[i].content) return messages[i].content
    }
    return ""
  }, [messages])

  const hasConversation = messages.length > 0 || !!itinerary
  // 最后一条 AI 攻略消息的操作行上显示「生成专属旅行地图」按钮（不自动生成）
  const lastMsg = messages[messages.length - 1]
  const showGuidePill =
    !isRunning && !!lastMsg && lastMsg.role === "assistant" && lastMsg.content.length > 120
  const mapBtn = useMemo(
    () => ({
      forId: showGuidePill ? lastMsg.id : null,
      hasMap: !!(mapUrl || itinerary?.map_url),
      loading: mapLoading,
      onClick: () => setMapConfirm(guideDestination ? "guide" : itinerary ? "itinerary" : "guide"),
    }),
    [showGuidePill, lastMsg, mapUrl, itinerary, mapLoading, guideDestination],
  )

  /** 打开分享弹窗：把整个会话生成公开只读链接。 */
  function openShare() {
    if (!auth?.token) {
      location.href = `/login?redirect=${encodeURIComponent("/app/ai")}`
      return
    }
    if (!sessionId) {
      toast.info("先与 AI 对话生成内容，再分享这个会话。")
      return
    }
    setShareError("")
    setShareLink("")
    setShareOpen(true)
  }

  /** 生成本会话的公开只读链接（分享给任何人，无需登录即可查看整段对话）。 */
  async function generateShareLink() {
    if (!sessionId) {
      setShareError("请先在主区与 AI 对话，生成内容后再分享会话。")
      return
    }
    setLinkLoading(true)
    setShareError("")
    try {
      const res = await shareSession(sessionId)
      const url = `${location.origin}/share/session/${res.share_token}`
      setShareLink(url)
      try {
        await navigator.clipboard.writeText(url)
        toast.success("分享链接已生成并复制")
      } catch {
        toast.success("分享链接已生成")
      }
    } catch (e: any) {
      setShareError(e?.response?.data?.detail || "生成分享链接失败")
    } finally {
      setLinkLoading(false)
    }
  }

  /** 取消会话分享：旧链接立即失效。 */
  async function revokeShareLink() {
    if (!sessionId) return
    setLinkLoading(true)
    try {
      await unshareSession(sessionId)
      setShareLink("")
      toast.success("已取消分享，旧链接已失效")
    } catch {
      toast.error("取消失败，请稍后重试")
    } finally {
      setLinkLoading(false)
    }
  }

  function toggleCollapse() {
    setSidebarCollapsed((v) => {
      localStorage.setItem("xj_sidebar_collapsed", v ? "0" : "1")
      return !v
    })
  }

  function startResize(e: React.MouseEvent) {
    e.preventDefault()
    resizingRef.current = true
    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return
      const next = Math.min(460, Math.max(220, ev.clientX))
      setSidebarWidth(next)
    }
    const onUp = () => {
      resizingRef.current = false
      setSidebarWidth((w) => {
        localStorage.setItem("xj_sidebar_width", String(w))
        return w
      })
      document.body.style.cursor = ""
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
    }
    document.body.style.cursor = "col-resize"
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
  }

  const collapsed = sidebarCollapsed && !sidebarOpen

  return (
    <GuideReferenceProvider><AssistantRuntimeProvider runtime={runtime}>
      <ChatActionsProvider onResend={handleResend} onShare={openShare} editingId={editingId} setEditingId={setEditingId} messages={messages} mapBtn={mapBtn}>
      <DraftSync sessionKey={sessionId ? String(sessionId) : "new"} />
      <div className={cn("flex h-svh flex-1 overflow-hidden bg-portal-bg", spaceThemeClass)} style={spaceThemeStyle}>
        {/* 移动端遮罩 */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} aria-hidden />
        )}
        {/* 左侧栏（桌面常驻/可折叠/可拖拽；移动端抽屉） */}
        <aside
          style={{ width: collapsed ? undefined : sidebarWidth }}
          className={cn(
            "bg-background/95 z-40 flex shrink-0 flex-col border-r transition-[transform,width] duration-200",
            "fixed inset-y-0 left-0 lg:static lg:translate-x-0",
            sidebarOpen ? "translate-x-0" : "-translate-x-full",
            collapsed ? "w-16" : "w-72 lg:w-auto",
          )}
        >
          {collapsed ? (
            /* 折叠态：图标导航条 */
            <div className="flex h-full flex-col items-center gap-2 py-4">
              <button
                aria-label="展开侧边栏"
                onClick={toggleCollapse}
              >
                <BrandLogo size={32} />
              </button>
              <Button variant="ghost" size="icon" aria-label="开启新行程" onClick={() => openSession(undefined)}>
                <SquarePen className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" aria-label="搜索会话" onClick={() => { toggleCollapse(); setSearchOpen(true) }}>
                <Search className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" asChild aria-label="我的行程">
                <Link to="/app/trips"><MapPinned className="size-4" /></Link>
              </Button>
              <Button variant="ghost" size="icon" asChild aria-label="我的收藏">
                <Link to="/app/favorites"><Heart className="size-4" /></Link>
              </Button>
              <Button variant="ghost" size="icon" aria-label="展开侧边栏" onClick={toggleCollapse}>
                <PanelLeftOpen className="size-4" />
              </Button>
              <div className="mt-auto w-full">
                <SidebarUser onTrash={() => setShowTrash(true)} onManage={() => setManageOpen(true)} compact />
              </div>
            </div>
          ) : (
          <>
          <div className="flex h-16 items-center justify-between gap-2 px-4">
            <Link to="/" className="flex min-w-0 items-center gap-2.5">
              <BrandLogo size={36} className="shrink-0" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{site.site_name}</p>
                <p className="text-muted-foreground truncate text-xs">{site.site_subtitle}</p>
              </div>
            </Link>
            <div className="flex items-center gap-0.5">
              <Button variant="ghost" size="icon" className="size-8" aria-label="搜索会话" onClick={() => setSearchOpen((v) => !v)}>
                <Search className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" className="size-8" aria-label="隐藏侧边栏" onClick={toggleCollapse}>
                <PanelLeft className="size-4" />
              </Button>
            </div>
          </div>
          {searchOpen && (
            <div className="px-3 pb-2">
              <div className="relative">
                <Search className="text-muted-foreground absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
                <Input
                  autoFocus
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setSearchOpen(false)}
                  placeholder="搜索历史会话"
                  className="h-9 pl-8 text-sm"
                />
              </div>
            </div>
          )}
          <div className="px-3">
            <button
              type="button"
              className="hover:bg-muted flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-medium transition-colors"
              onClick={() => {
                openSession(undefined)
                setSidebarOpen(false)
              }}
            >
              <SquarePen className="size-4 shrink-0" />
              开启新行程
            </button>
          </div>
          <nav className="grid gap-1 px-3 pb-2">
            <Link to="/app/trips" className="text-muted-foreground hover:bg-muted hover:text-foreground flex items-center gap-3 rounded-md px-3 py-2 text-sm">
              <MapPinned className="size-4" />
              我的行程
            </Link>
            <Link to="/app/favorites" className="text-muted-foreground hover:bg-muted hover:text-foreground flex items-center gap-3 rounded-md px-3 py-2 text-sm">
              <Heart className="size-4" />
              我的收藏
            </Link>
          </nav>
          {/* 历史会话：可滚动，含「置顶」「最近」两个可折叠分组 */}
          <div className="sidebar-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-2">
            {filteredSessions.some((s) => pinned.includes(s.id)) && (
              <CollapsibleGroup label="置顶" collapsed={pinnedCollapsed} onToggle={() => setPinnedCollapsed((v) => !v)}>
                {filteredSessions.filter((s) => pinned.includes(s.id)).map((item) => renderSessionRow(item))}
              </CollapsibleGroup>
            )}
            <CollapsibleGroup
              label="最近"
              collapsed={recentCollapsed}
              onToggle={() => setRecentCollapsed((v) => !v)}
            >
              {filteredSessions.filter((s) => !pinned.includes(s.id)).map((item) => renderSessionRow(item))}
              {filteredSessions.filter((s) => !pinned.includes(s.id)).length === 0 && (
                <p className="text-muted-foreground px-2 py-3 text-sm">
                  {searchTerm ? "没有匹配的会话。" : "还没有历史会话，先开启新行程吧。"}
                </p>
              )}
            </CollapsibleGroup>
          </div>
          <SidebarUser onTrash={() => setShowTrash(true)} onManage={() => setManageOpen(true)} />
          </>
          )}
        </aside>

        {/* 侧栏拖拽手柄（桌面） */}
        {!collapsed && (
          <div
            onMouseDown={startResize}
            className="hover:bg-[#245741]/30 hidden w-1 cursor-col-resize bg-transparent lg:block"
            aria-hidden
          />
        )}

        {/* 主区 */}
        <section className="relative flex min-w-0 flex-1 flex-col overflow-y-auto">
          {showTrash ? (
            <SessionTrashPanel
              onBack={() => setShowTrash(false)}
              onRestored={() => loadSessions()}
            />
          ) : manageOpen ? (
            <SessionManagePanel
              onBack={() => {
                setManageOpen(false)
                if (auth?.token) {
                  import("@/lib/user-api").then(({ fetchPreferences }) =>
                    fetchPreferences().then((p) => { locationEnabledRef = p.location_enabled }).catch(() => {}),
                  )
                }
              }}
            />
          ) : (
          <>
          <button
            type="button"
            className="text-muted-foreground hover:bg-muted absolute top-2 left-2 z-10 rounded-md p-1.5 lg:hidden"
            aria-label="会话列表"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="size-4" />
          </button>

          <ThreadPrimitive.Root className={cn("flex min-h-0 flex-1 flex-col", !hasConversation && "justify-center")}>
            <ThreadPrimitive.Viewport
              ref={viewportRef}
              className={cn("chat-scroll relative scroll-smooth", hasConversation ? "min-h-0 flex-1 overflow-y-auto" : "flex-none")}
            >
              <ThreadPrimitive.Empty>
                <div className="mx-auto flex max-w-3xl flex-col items-center px-6 pb-6 text-center">
                  <p className="text-muted-foreground text-sm">{site.site_name}智能助手</p>
                  <h2 className="mt-1 text-2xl font-semibold">今天想去哪里走走？</h2>
                  <p className="text-muted-foreground mt-3 max-w-xl text-sm leading-7">
                    说说你的旅行想法，例如：周末去东勤村玩一天，预算600元。我会为你生成可保存的攻略和专属地图。
                  </p>
                </div>
              </ThreadPrimitive.Empty>

              <ThreadPrimitive.Messages components={{ Message: ChatMessage }} />

              {/* 行程卡：仅在地图已生成时出现（未生成时只显示消息操作行里的「生成地图」图标） */}
              {itinerary && (mapUrl || itinerary.map_url) && (
                <div className="mx-auto w-full max-w-3xl px-4 pb-2">
                  <TripCard itinerary={itinerary} mapUrl={mapUrl} onGenerateMap={() => setMapConfirm(guideDestination ? "guide" : "itinerary")} mapLoading={mapLoading} />
                </div>
              )}

              {loadingHistory && (
                <div className="text-muted-foreground mx-auto max-w-3xl px-4 py-6 text-center text-sm">
                  <Loader2 className="mr-2 inline size-4 animate-spin" />
                  正在恢复历史会话…
                </div>
              )}

            </ThreadPrimitive.Viewport>

            {/* 输入区固定在底部（不随消息滚动，展开时悬浮增高不撑高页面） */}
            <div className="bg-portal-bg relative z-20 shrink-0 px-3 pt-3 pb-2">
              {/* 「回到最新」悬浮在输入框上方，不遮挡正文 */}
              <ScrollToLatestButton scrollRef={viewportRef} hasConversation={hasConversation} />
              <ComposerPrimitive.Root
                className={cn(
                  "relative mx-auto flex w-full max-w-3xl flex-col rounded-[26px] border border-border bg-card px-4 pt-3 pb-2 focus-within:border-[#c9d3cc]",
                  composerExpanded ? "shadow-[0_24px_70px_rgba(24,34,28,.22)]" : "shadow-[0_8px_30px_rgba(24,34,28,.08)]",
                )}
              >
                  {composerLong && (
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground absolute top-3 right-3 z-10 grid size-7 place-items-center rounded-md transition-colors"
                      aria-label={composerExpanded ? "折叠输入框" : "展开输入框"}
                      onClick={() => {
                        setComposerExpanded((v) => {
                          const next = !v
                          if (next) {
                            // 展开上限控制在页面高度的 60%（扣除输入框内边距与工具栏）
                            const rows = Math.max(8, Math.floor((window.innerHeight * 0.6 - 120) / 24))
                            setExpandRows(rows)
                          }
                          return next
                        })
                      }}
                    >
                      {composerExpanded ? (
                        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M14 10 L21 3 M15 3 H21 V9 M10 14 L3 21 M3 15 V21 H9" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M14 10 L21 3 M21 9 V3 H15 M10 14 L3 21 M3 15 V21 H9" />
                        </svg>
                      )}
                    </button>
                  )}
                  <ComposerPrimitive.Input
                    ref={composerRef}
                    className="composer-scroll w-full resize-none overflow-y-auto bg-transparent pr-6 text-[15px] leading-6 outline-none"
                    minRows={composerExpanded ? expandRows : 1}
                    maxRows={composerExpanded ? expandRows : 6}
                    placeholder="说说你的旅行想法，例如：周末去东勤村玩一天，预算600元"
                    submitMode="enter"
                    aria-label="旅行需求输入"
                    onInput={(e) => {
                      const el = e.target as HTMLTextAreaElement
                      const value = el.value
                      // 展开按钮仅在输入超过 4 行时出现（按实际渲染行数判断，覆盖自动换行）
                      const cs = window.getComputedStyle(el)
                      let lineHeight = parseFloat(cs.lineHeight)
                      if (!Number.isFinite(lineHeight) || lineHeight <= 0) lineHeight = 24
                      const borders = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
                      const renderedRows = Math.round((el.scrollHeight - borders) / lineHeight)
                      setComposerLong(Math.max(value.split("\n").length, renderedRows) > 4)
                    }}
                  />
                  <div className="mt-1 flex items-center gap-1">
                    <Button type="button" variant="ghost" size="icon" className="text-muted-foreground size-8 rounded-full" aria-label="更多" onClick={() => toast.info("可上传图片与附件（即将开放）")}>
                      <Plus className="size-4" />
                    </Button>
                    <div className="flex-1" />
                    <Button type="button" variant="ghost" size="icon" className="text-muted-foreground size-8 rounded-full" aria-label="语音输入" onClick={() => toast.info("语音输入功能即将开放，敬请期待。")}>
                      <Mic className="size-4" />
                    </Button>
                    {isRunning ? (
                      <ComposerPrimitive.Cancel asChild>
                        <Button type="button" className="size-8 shrink-0 rounded-full bg-[#1f2320] hover:bg-[#245741]" size="icon" aria-label="停止生成">
                          <Square className="size-4" />
                        </Button>
                      </ComposerPrimitive.Cancel>
                    ) : (
                      <ComposerPrimitive.Send asChild>
                        <Button type="button" className="size-8 shrink-0 rounded-full bg-[#1f2320] hover:bg-[#2f6b4f]" size="icon" aria-label="发送">
                          <ArrowUp className="size-4" />
                        </Button>
                      </ComposerPrimitive.Send>
                    )}
                  </div>
                </ComposerPrimitive.Root>
                <p className="text-muted-foreground mx-auto mt-2 max-w-3xl text-center text-xs">
                  {locale === "en"
                    ? `${site.site_name} can make mistakes. Please verify important travel info.`
                    : `${site.site_name}可能会出错，请核对重要信息。`}
                </p>
              </div>
          </ThreadPrimitive.Root>
          </>
          )}
        </section>
      </div>

      {/* 重命名弹窗 */}
      <Dialog open={renameId !== null} onOpenChange={(v) => !v && setRenameId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>重命名会话</DialogTitle>
          </DialogHeader>
          <Input className="space-input" value={renameText} onChange={(e) => setRenameText(e.target.value)} placeholder="保持简短且易于识别" autoFocus />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameId(null)}>
              取消
            </Button>
            <Button disabled={!renameText.trim()} onClick={() => renameId && handleRename(renameId)}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 生成地图确认 */}      <Dialog open={mapConfirm !== null} onOpenChange={(v) => !v && setMapConfirm(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>生成高德专属地图？</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm leading-6">
            系统将把当前行程转换为高德可识别的路线，并返回一个「专属地图」链接，你可以在高德 APP 中打开并导航。
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMapConfirm(null)}>
              取消
            </Button>
            <Button disabled={mapLoading} onClick={() => mapConfirm && runGenerateMap(mapConfirm)}>
              {mapLoading ? "生成中…" : "确认生成"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 会话分享：生成公开只读链接 */}
      <Dialog open={shareOpen} onOpenChange={(v) => !v && !linkLoading && setShareOpen(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>分享这个会话</DialogTitle>
          </DialogHeader>
          <p className="text-sm leading-6 text-muted-foreground">
            生成一个公开只读链接，<strong className="text-foreground">拿到链接的任何人都能查看</strong>这段对话（含攻略与地图），无需登录。你可以随时取消分享，旧链接会立即失效。
          </p>
          {shareLink ? (
            <div className="flex items-center gap-2">
              <Input readOnly value={shareLink} className="space-input h-9 flex-1 text-xs" onFocus={(e) => e.target.select()} />
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigator.clipboard?.writeText(shareLink).then(() => toast.success("已复制"))}
              >
                复制
              </Button>
              <Button size="sm" variant="ghost" className="text-destructive" disabled={linkLoading} onClick={revokeShareLink}>
                取消分享
              </Button>
            </div>
          ) : (
            <Button className="space-btn w-full" disabled={linkLoading} onClick={generateShareLink}>
              {linkLoading ? "生成中…" : "生成分享链接"}
            </Button>
          )}
          {shareError && <p className="text-sm text-destructive">{shareError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShareOpen(false)} disabled={linkLoading}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </ChatActionsProvider>
    </AssistantRuntimeProvider></GuideReferenceProvider>
  )
}
