import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

/** 管理端外观主题：白（默认）/ 黑。与用户端主题相互独立。 */
export type AdminTheme = "light" | "dark"

const THEME_KEY = "xj_admin_theme"

const Ctx = createContext<{ theme: AdminTheme; setTheme: (t: AdminTheme) => void } | null>(null)

export function AdminThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<AdminTheme>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"
    } catch {
      return "light"
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      /* ignore */
    }
  }, [theme])

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>
}

export function useAdminTheme() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error("useAdminTheme must be used within AdminThemeProvider")
  return ctx
}

/** 管理端布局根节点使用的 class：白为默认（不加类），黑加 `dark`。 */
export function useAdminThemeClass(): string {
  const { theme } = useAdminTheme()
  return theme === "dark" ? "dark" : ""
}
