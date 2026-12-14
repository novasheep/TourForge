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
    "nav.itineraries": "我的行程",
    "nav.admin": "管理后台",
    "nav.merchant": "经营者工作台",
    "nav.login": "登录 / 注册",
    "nav.logout": "退出登录",
    "lang.switch": "EN",
    "lang.tooltip": "切换到 English",
    "admin.workflows": "AI 工作流编排",
    "admin.workflows.desc": "内置轻量级 DAG 工作流引擎，可视化编排 Prompt、知识检索与大模型节点，无需外部 Dify。",
    "admin.workflows.new": "新建工作流",
    "admin.workflows.run": "试运行",
    "admin.workflows.save": "保存草稿",
    "admin.workflows.publish": "发布上线",
    "admin.secrets.title": "API 密钥与外部服务配置",
    "admin.secrets.badge": "加密存储 · 脱敏展示",
    "admin.secrets.save": "保存配置",
    "admin.secrets.reset": "重置输入",
    "admin.settings": "系统设置",
    "common.save": "保存",
    "common.cancel": "取消",
    "common.delete": "删除",
    "common.loading": "加载中…",
  },
  en: {
    "brand.name": "TourForge",
    "brand.subtitle": "TourForge · AI Travel & Workflow Studio",
    "nav.home": "Home",
    "nav.discover": "Discover",
    "nav.community": "Community",
    "nav.ai": "AI Companion",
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
    "nav.itineraries": "Itineraries",
    "nav.admin": "Admin Console",
    "nav.merchant": "Merchant Studio",
    "nav.login": "Sign In",
    "nav.logout": "Sign Out",
    "lang.switch": "中文",
    "lang.tooltip": "Switch to 简体中文",
    "admin.workflows": "AI Workflow Studio",
    "admin.workflows.desc": "Built-in lightweight DAG workflow engine for visual Prompt, RAG & LLM orchestration — zero Dify dependency.",
    "admin.workflows.new": "New Workflow",
    "admin.workflows.run": "Test Run",
    "admin.workflows.save": "Save Draft",
    "admin.workflows.publish": "Publish",
    "admin.secrets.title": "API Keys & Provider Configuration",
    "admin.secrets.badge": "Encrypted · Masked",
    "admin.secrets.save": "Save Config",
    "admin.secrets.reset": "Reset",
    "admin.settings": "System Settings",
    "common.save": "Save",
    "common.cancel": "Cancel",
    "common.delete": "Delete",
    "common.loading": "Loading…",
  },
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
  }, [locale])

  const t = (key: string, fallback?: string) => MESSAGES[locale][key] ?? fallback ?? key

  return <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t }}>{children}</I18nContext.Provider>
}

export function useI18n() {
  return useContext(I18nContext)
}
