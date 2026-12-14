import { createContext, useContext, useState, type ReactNode } from "react"
import { api, loadAuth, saveAuth, clearAuth, type AuthState } from "@/lib/api"
import { useQueryClient } from "@tanstack/react-query"

interface AuthContextValue {
  auth: AuthState | null
  login: (username: string, password: string) => Promise<AuthState>
  register: (username: string, password: string, name?: string) => Promise<AuthState>
  logout: () => void
  updateAuth: (patch: Partial<AuthState>) => void
  isAdmin: () => boolean
  isMerchant: () => boolean
  hasPermission: (perm: string) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

function normalize(data: any): AuthState {
  const roles: string[] = data.roles || (data.role ? [data.role] : [])
  return {
    token: data.access_token,
    role: data.role || roles[0] || "user",
    roles,
    permissions: data.permissions || [],
    name: data.name || "",
    username: data.username || "",
    avatarUrl: data.avatar_url || "",
    userId: data.user_id ?? null,
    merchantIds: data.merchant_ids || (data.merchant_id ? [data.merchant_id] : []),
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [auth, setAuth] = useState<AuthState | null>(loadAuth())

  const login = async (username: string, password: string) => {
    const { data } = await api.post("/auth/login", { username, password })
    const state = normalize(data)
    await queryClient.cancelQueries()
    queryClient.clear()
    saveAuth(state)
    setAuth(state)
    return state
  }

  const register = async (username: string, password: string, name = "") => {
    const { data } = await api.post("/auth/register", { username, password, name })
    const state = normalize(data)
    await queryClient.cancelQueries()
    queryClient.clear()
    saveAuth(state)
    setAuth(state)
    return state
  }

  const logout = () => {
    void queryClient.cancelQueries()
    queryClient.clear()
    clearAuth()
    setAuth(null)
  }

  const updateAuth = (patch: Partial<AuthState>) => {
    setAuth((prev) => {
      if (!prev) return prev
      const next = { ...prev, ...patch }
      saveAuth(next)
      return next
    })
  }

  const isAdmin = () => !!auth && (auth.roles.includes("admin") || auth.role === "admin")
  const isMerchant = () => !!auth && (auth.roles.includes("merchant") || auth.role === "merchant")
  const hasPermission = (perm: string) => !!auth && (auth.roles.includes("admin") || auth.permissions.includes(perm))

  return (
    <AuthContext.Provider value={{ auth, login, register, logout, updateAuth, isAdmin, isMerchant, hasPermission }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within AuthProvider")
  return ctx
}
