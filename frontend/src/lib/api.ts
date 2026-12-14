import axios from "axios"

export const api = axios.create({
  baseURL: "/api",
  timeout: 30000,
})

const STORAGE_KEY = "xj_react_auth"

export interface AuthState {
  token: string
  role: string
  roles: string[]
  permissions: string[]
  name: string
  username: string
  avatarUrl: string
  userId?: number | null
  merchantIds: number[]
}

export function loadAuth(): AuthState | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? (JSON.parse(saved) as AuthState) : null
  } catch {
    return null
  }
}

export function saveAuth(state: AuthState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

export function clearAuth() {
  localStorage.removeItem(STORAGE_KEY)
}

api.interceptors.request.use((config) => {
  const auth = loadAuth()
  if (auth?.token) config.headers.set("Authorization", `Bearer ${auth.token}`)
  return config
})

api.interceptors.response.use(
  (r) => r,
  (error) => {
    if (error?.response?.status === 401 && !error.config?.url?.includes("/auth/login")) {
      clearAuth()
      if (!location.pathname.startsWith("/login")) location.href = "/login"
    }
    return Promise.reject(error)
  },
)

/** SSE 流式对话：逐事件回调 */
export async function streamAgentMessage(
  payload: { message: string; session_id?: number; guest_id?: string; longitude?: number; latitude?: number },
  onEvent: (event: any) => void,
  signal?: AbortSignal,
) {
  const auth = loadAuth()
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (auth?.token) headers.Authorization = `Bearer ${auth.token}`
  const response = await fetch("/api/agent/chat/stream", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal,
  })
  if (!response.ok || !response.body) {
    const message = response.status === 404
      ? "原会话已失效或不属于当前账号，已重置会话，请重新发送。"
      : response.status === 401 || response.status === 403
        ? "登录状态已失效，请重新登录后发送。"
        : "攻略生成服务暂时不可用，请稍后重试。"
    throw Object.assign(new Error(message), { status: response.status })
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split("\n\n")
    buffer = parts.pop() || ""
    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data:"))
      if (!line) continue
      try {
        onEvent(JSON.parse(line.slice(5).trim()))
      } catch {
        /* skip */
      }
    }
  }
}
