import { Navigate, useLocation } from "react-router-dom"
import { ShieldX } from "lucide-react"
import { useAuth } from "@/lib/auth"

function Forbidden({ message }: { message: string }) {
  return (
    <div className="flex min-h-svh items-center justify-center p-8 text-center">
      <div className="flex flex-col items-center gap-3">
        <ShieldX className="text-muted-foreground size-10" />
        <h1 className="text-xl font-semibold">无权访问</h1>
        <p className="text-muted-foreground text-sm">{message}</p>
      </div>
    </div>
  )
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { auth, isAdmin } = useAuth()
  if (!auth?.token) return <Navigate to="/login?redirect=/admin" replace />
  if (!isAdmin()) {
    return <Forbidden message="当前账号没有系统管理员角色。" />
  }
  return <>{children}</>
}

/** 用户端守卫：只要求登录，不限制 user / merchant / admin 角色。 */
export function RequireUser({ children }: { children: React.ReactNode }) {
  const { auth } = useAuth()
  const location = useLocation()
  if (!auth?.token) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />
  }
  return <>{children}</>
}

/** 经营者工作台守卫：需具备经营者或管理员身份。 */
export function RequireMerchant({ children }: { children: React.ReactNode }) {
  const { auth, isAdmin, isMerchant } = useAuth()
  if (!auth?.token) return <Navigate to="/login?redirect=/merchant" replace />
  if (!isMerchant() && !isAdmin()) {
    return <Forbidden message="当前账号没有经营者权限。" />
  }
  return <>{children}</>
}

/**
 * 路由级权限守卫：即使菜单被隐藏，直接输入 URL 也会在此被拦截。
 * 管理员角色始终放行；其余账号需持有指定权限码。
 */
export function RequirePermission({ permission, children }: { permission: string; children: React.ReactNode }) {
  const { auth, hasPermission } = useAuth()
  if (!auth?.token) return <Navigate to="/login?redirect=/admin" replace />
  if (!hasPermission(permission)) {
    return <Forbidden message="当前账号没有该功能的访问权限。" />
  }
  return <>{children}</>
}
