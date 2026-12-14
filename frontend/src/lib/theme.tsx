import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

/** 用户端（门户 + 个人空间）外观主题：自然（默认）/ 白 / 黑。 */
export type ThemeName = "nature" | "light" | "dark"

const STORAGE_KEY = "xj_theme"

const ThemeContext = createContext<{ theme: ThemeName; setTheme: (t: ThemeName) => void } | null>(null)

function readInitial(): ThemeName {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === "light" || saved === "dark" || saved === "nature") return saved
  } catch {
    /* ignore */
  }
  return "nature"
}

/** 主题对应的 class（作用在布局根节点上，避免与其它区域互相干扰）。 */
export function themeClass(theme: ThemeName): string {
  if (theme === "light") return "theme-light"
  if (theme === "dark") return "dark theme-dark"
  return ""
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(readInitial)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      /* ignore */
    }
  }, [theme])

  return <ThemeContext.Provider value={{ theme, setTheme: setThemeState }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider")
  return ctx
}

/** 当前主题对应的 class，供门户布局根节点使用。 */
export function useThemeClass(): string {
  const { theme } = useTheme()
  return themeClass(theme)
}
