import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

/** 个人空间（AI 工作区 + 我的行程/收藏/中心）外观：页面主题 + 强调色 + 消息气泡色。与门户/管理端相互独立。 */
export type SpaceTheme = "light" | "nature" | "dark"

const THEME_KEY = "xj_space_theme"
const ACCENT_KEY = "xj_space_accent"
const BUBBLE_KEY = "xj_space_bubble"

export const DEFAULT_ACCENT = "#2e6b52" // 森林绿（默认按钮色）
export const DEFAULT_BUBBLE = "#e8f3fe" // 用户消息气泡（淡蓝）

interface SpaceAppearance {
  theme: SpaceTheme
  accent: string
  bubble: string
  setTheme: (t: SpaceTheme) => void
  setAccent: (a: string) => void
  setBubble: (b: string) => void
}

const Ctx = createContext<SpaceAppearance | null>(null)

function read(key: string, fallback: string): string {
  try {
    const v = localStorage.getItem(key)
    // 仅接受 #rgb/#rrggbb，忽略旧版遗留值（如 "auto"）
    if (v && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) return v
    return fallback
  } catch {
    return fallback
  }
}

/** 页面主题对应的 class（强调色/气泡色通过内联 CSS 变量设置）。 */
export function spaceClass(theme: SpaceTheme): string {
  if (theme === "dark") return "dark theme-dark"
  if (theme === "light") return "theme-light"
  return ""
}

export function SpaceThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<SpaceTheme>(() => {
    const s = read(THEME_KEY, "light")
    return s === "light" || s === "nature" || s === "dark" ? (s as SpaceTheme) : "light"
  })
  const [accent, setAccent] = useState(() => read(ACCENT_KEY, DEFAULT_ACCENT))
  const [bubble, setBubble] = useState(() => read(BUBBLE_KEY, DEFAULT_BUBBLE))

  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, theme) } catch { /* ignore */ }
  }, [theme])
  useEffect(() => {
    try { localStorage.setItem(ACCENT_KEY, accent) } catch { /* ignore */ }
  }, [accent])
  useEffect(() => {
    try { localStorage.setItem(BUBBLE_KEY, bubble) } catch { /* ignore */ }
  }, [bubble])

  return <Ctx.Provider value={{ theme, accent, bubble, setTheme, setAccent, setBubble }}>{children}</Ctx.Provider>
}

export function useSpaceTheme() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error("useSpaceTheme must be used within SpaceThemeProvider")
  return ctx
}

/** 布局根节点使用的 class + 内联 CSS 变量。 */
export function useSpaceRoot(): { className: string; style: React.CSSProperties } {
  const { theme, accent, bubble } = useSpaceTheme()
  return {
    className: spaceClass(theme),
    style: { ["--space-accent" as any]: accent, ["--space-bubble" as any]: bubble } as React.CSSProperties,
  }
}
