import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

export type Locale = "zh" | "en"

const STORAGE_KEY = "tourforge_locale"

export function detectSystemLocale(): Locale {
  if (typeof window === "undefined") return "en"
  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (saved === "zh" || saved === "en") return saved
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language || "en"]
  const primary = (langs[0] || "en").toLowerCase()
  return primary.startsWith("zh") ? "zh" : "en"
}

const MESSAGES: Record<Locale, Record<string, string>> = {
  zh: {
    "brand.name": "智游工坊",
    "brand.subtitle": "TourForge · AI 文旅与工作流平台",
    "nav.home": "首页",
    "nav.discover": "发现",
    "nav.community": "旅行社区",
    "nav.ai": "AI 伴旅",
    "nav.itineraries": "我的行程",
    "nav.admin": "管理后台",
    "nav.merchant": "经营者工作台",
    "nav.login": "登录 / 注册",
    "nav.logout": "退出登录",
    "lang.switch": "EN",
    "lang.tooltip": "切换到 English",
    "home.hero.line1": "探索世界，",
    "home.hero.line2": "发现不一样的风景。",
    "home.hero.desc": "以目的地为起点，结合 3D VR 云游与 AI 智能规划，开启你的下一段旅程。",
    "home.hero.placeholder": "想去哪里？例如：北京故宫三日游 / 安徽宏村",
    "home.hero.cta": "开始规划",
    "discover.title": "发现目的地与风景",
    "discover.desc": "浏览热门城市地标与古镇村落，体验 3D VR 云游、文化故事与 AI 行程规划。",
    "home.about.tag": "关于 TourForge",
    "home.about.title": "让每一段旅程，都被认真对待。",
    "home.about.desc": "TourForge 是轻量级开源 AI 文旅与可视化工作流平台，融合 3D VR 云游、结构化行程规划与多目的地攻略社区，开箱即用、易于二次开发。",
    "home.about.explore": "开始探索",
    "home.about.plan": "让 AI 帮我规划",
    "footer.explore": "探索",
    "footer.services": "服务",
    "footer.ai_plan": "AI 旅行规划",
    "footer.my_trips": "我的行程",
    "footer.favorites": "我的收藏",
    "footer.account": "账号",
    "footer.login": "登录 / 注册",
  },
  en: {
    "brand.name": "TourForge",
    "brand.subtitle": "TourForge · AI Travel & Workflow Studio",
    "nav.home": "Home",
    "nav.discover": "Discover",
    "nav.community": "Community",
    "nav.ai": "AI Companion",
    "nav.itineraries": "My Itineraries",
    "nav.admin": "Admin Console",
    "nav.merchant": "Merchant Studio",
    "nav.login": "Sign In",
    "nav.logout": "Sign Out",
    "lang.switch": "中文",
    "lang.tooltip": "Switch to 简体中文",
    "home.hero.line1": "Explore the World,",
    "home.hero.line2": "Forge Your Next Journey.",
    "home.hero.desc": "Discover iconic landmarks and heritage towns with 3D VR tours and AI-powered itinerary planning.",
    "home.hero.placeholder": "Where to next? e.g. Beijing Forbidden City or Hongcun",
    "home.hero.cta": "Plan Trip",
    "discover.title": "Discover Destinations & Landmarks",
    "discover.desc": "Explore iconic cities, ancient towns, 3D VR tours, and curated travel stories.",
    "home.about.tag": "About TourForge",
    "home.about.title": "Every Journey, Thoughtfully Crafted.",
    "home.about.desc": "TourForge is a lightweight open-source AI travel & visual workflow platform combining 3D VR cloud tours, structured itinerary planning, and a destination community.",
    "home.about.explore": "Start Exploring",
    "home.about.plan": "Plan with AI",
    "footer.explore": "Explore",
    "footer.services": "Services",
    "footer.ai_plan": "AI Planner",
    "footer.my_trips": "My Itineraries",
    "footer.favorites": "Favorites",
    "footer.account": "Account",
    "footer.login": "Sign In / Register",
  },
}

/** Site-wide Chinese -> English UI phrase map for seamless full-app i18n. */
const ZH_TO_EN: Record<string, string> = {
  // Common & Portal
  "首页": "Home",
  "发现": "Discover",
  "发现乡野": "Discover",
  "旅行社区": "Community",
  "AI 伴旅": "AI Companion",
  "AI 旅伴": "AI Companion",
  "开始规划": "Plan Trip",
  "探索乡村目的地": "Explore Destinations",
  "浏览旅行攻略": "Browse Guides",
  "本期推荐": "Featured",
  "发现值得去的乡村": "Featured Destinations",
  "沿着山水，走进真实的村落": "Explore Iconic Landmarks & Heritage Towns",
  "全部目的地": "All Destinations",
  "文化与非遗体验": "Culture & Heritage",
  "亲手触摸在地的手艺与生活": "Experience Local Craft & Living Heritage",
  "更多体验": "More Experiences",
  "旅行攻略社区": "Travel Community",
  "来自路上的真实分享": "Real Stories from Travelers",
  "进入社区": "Visit Community",
  "社区即将开放": "Community Ready",
  "未来你可以发布图文游记、分享旅行路线，并把喜欢的公开路线保存为自己的行程副本。": "Publish travel guides, share routes, and clone public itineraries into your own trips.",
  "AI 旅行规划": "AI Travel Planning",
  "一句话，生成可保存的攻略与专属地图": "One Prompt to Structured Itineraries & Maps",
  "会追问、能修改的规划助手": "Interactive Planning Assistant",
  "用自然语言说出旅行想法，AI 理解需求、发现真实资源，生成可反复修改的攻略草稿。": "Describe your trip naturally; AI clarifies preferences and builds editable itinerary drafts.",
  "确认后生成高德专属地图": "One-Click Navigation Map",
  "行程确认后一键生成专属地图，站内查看或在高德地图中打开继续导航。": "Confirm your trip to generate an interactive map and open turn-by-turn navigation.",
  "自动整理成结构化行程": "Structured Itinerary Storage",
  "攻略落库为按天、按点位的结构化行程，可保存到「我的行程」随时回看。": "Trips are saved day-by-day and stop-by-stop in My Itineraries.",
  "打开 AI 伴旅": "Open AI Companion",
  "说说你的旅行想法，剩下的交给它。": "Tell us where you want to go, and let AI handle the rest.",
  "开始对话": "Start Chatting",
  "全部": "All",
  "村落": "Towns",
  "景区": "Landmarks",
  "全国地图": "Map View",
  // User Center
  "个人中心": "Profile",
  "个人主页": "Profile",
  "我的收藏": "Favorites",
  "我的行程": "My Itineraries",
  "我的分享": "My Shares",
  "我的评论": "My Comments",
  "资源管理": "Media Assets",
  "管理端": "Admin Console",
  "返回首页": "Back to Home",
  "返回用户端": "Back to Portal",
  "外观主题": "Appearance",
  "退出登录": "Sign Out",
  "回收站": "Trash",
  "继续规划": "Plan New Trip",
  "暂无行程": "No Itineraries Yet",
  "先在 AI 旅伴里生成一份攻略，系统会把结构化行程保存到这里。": "Generate a trip in AI Companion and your structured itinerary will appear here.",
  "去生成行程": "Create Itinerary",
  "开启新行程": "New Trip Chat",
  "最近": "Recent",
  "生成专属旅行地图": "Generate Travel Map",
  // Admin Console & Sidebar
  "平台运营": "Operations",
  "运营概览": "Dashboard",
  "数据分析": "Analytics",
  "文旅业务": "Destinations",
  "文旅资源管理": "Resource Manager",
  "用户与权限": "Users & RBAC",
  "用户管理": "Users",
  "角色管理": "Roles",
  "菜单管理": "Menus",
  "内容与智能服务": "Content & AI",
  "内容资源库": "Content Library",
  "文化知识库": "Knowledge Base",
  "AI 工作流编排": "AI Workflow Studio",
  "算法研究实验台": "Algorithm Lab",
  "系统管理": "System",
  "系统设置": "System Settings",
  "操作日志": "Audit Logs",
  "系统管理员": "Administrator",
  // Workflow Studio
  "工作流列表": "Workflows",
  "添加节点到画布": "Add Nodes",
  "新建工作流": "New Workflow",
  "试运行": "Test Run",
  "保存草稿": "Save Draft",
  "发布上线": "Publish",
  "节点属性配置": "Node Inspector",
  "画布说明": "Canvas Guide",
  "删除节点": "Delete Node",
  "节点 ID": "Node ID",
  "节点名称": "Node Name",
  "模型通道": "Model Provider",
  "温度 (Temperature)": "Temperature",
  "自定义模型名（留空用全局默认）": "Custom Model (optional)",
  "开始": "Start",
  "知识检索": "Knowledge RAG",
  "LLM 大模型": "LLM",
  "条件分支": "Condition",
  "模板转换": "Template",
  "结束": "End",
  // Settings & Secrets
  "API 密钥与外部服务配置": "API Keys & Provider Configuration",
  "加密存储 · 脱敏展示": "Encrypted · Masked",
  "保存配置": "Save Config",
  "重置输入": "Reset",
  "站点信息": "Site Information",
  "保存站点信息": "Save Site Info",
  "运行环境": "Runtime Environment",
  "服务运行正常": "Healthy",
  "上一页": "Previous",
  "下一页": "Next",
  "重置": "Reset",
  "取消": "Cancel",
  "保存": "Save",
  "删除": "Delete",
  "编辑": "Edit",
  "通过": "Approve",
  "新建文档": "New Document",
  "同步到文档知识库": "Sync to Knowledge Base",
  "会话管理": "Manage Chats",
  "想去哪里？例如：周末去宏村看徽派建筑": "Where to next? e.g. Beijing Forbidden City or Hongcun",
  "说说你的旅行想法，例如：周末去东勤村玩一天，预算600元": "Tell me your travel idea, e.g. 2 days in Beijing or Hongcun",
  "TourForge可能会出错，请核对重要信息。": "TourForge may make mistakes. Please verify important details.",
}

const origTextMap = new WeakMap<Text, string>()
const origAttrMap = new WeakMap<Element, Record<string, string>>()

function applyDomLocale(locale: Locale) {
  if (typeof document === "undefined" || !document.body) return
  const walk = (root: Node) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node: Node | null
    while ((node = walker.nextNode())) {
      const textNode = node as Text
      const parentTag = textNode.parentElement?.tagName
      if (parentTag === "SCRIPT" || parentTag === "STYLE" || parentTag === "CODE" || parentTag === "PRE" || parentTag === "TEXTAREA") {
        continue
      }
      if (locale === "en") {
        const raw = textNode.nodeValue || ""
        const trimmed = raw.trim()
        if (trimmed && ZH_TO_EN[trimmed]) {
          if (!origTextMap.has(textNode)) origTextMap.set(textNode, raw)
          textNode.nodeValue = raw.replace(trimmed, ZH_TO_EN[trimmed])
        }
      } else {
        const orig = origTextMap.get(textNode)
        if (orig !== undefined) {
          textNode.nodeValue = orig
          origTextMap.delete(textNode)
        }
      }
    }
    if (root instanceof Element || root === document.body) {
      const els = (root as Element).querySelectorAll?.("input[placeholder], textarea[placeholder]")
      els?.forEach((el) => {
        const ph = el.getAttribute("placeholder") || ""
        if (locale === "en") {
          const saved = origAttrMap.get(el) || {}
          if (ph && ZH_TO_EN[ph]) {
            if (!saved.placeholder) saved.placeholder = ph
            origAttrMap.set(el, saved)
            el.setAttribute("placeholder", ZH_TO_EN[ph])
          }
        } else {
          const saved = origAttrMap.get(el)
          if (saved?.placeholder) {
            el.setAttribute("placeholder", saved.placeholder)
            origAttrMap.delete(el)
          }
        }
      })
    }
  }
  walk(document.body)
}

interface I18nContextValue {
  locale: Locale
  setLocale: (l: Locale) => void
  toggleLocale: () => void
  t: (key: string, fallback?: string) => string
}

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => {},
  toggleLocale: () => {},
  t: (k, fb) => fb ?? k,
})

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectSystemLocale)

  const setLocale = (next: Locale) => {
    setLocaleState(next)
    window.localStorage.setItem(STORAGE_KEY, next)
  }

  const toggleLocale = () => setLocale(locale === "zh" ? "en" : "zh")

  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en"
    document.title = locale === "zh" ? "TourForge · 智游工坊" : "TourForge · AI Travel & Workflow Platform"
    applyDomLocale(locale)
    if (locale !== "en") return
    const observer = new MutationObserver(() => applyDomLocale("en"))
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [locale])

  const t = (key: string, fallback?: string) => MESSAGES[locale][key] ?? fallback ?? key

  return <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t }}>{children}</I18nContext.Provider>
}

export function useI18n() {
  return useContext(I18nContext)
}
