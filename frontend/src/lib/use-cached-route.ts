import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { fetchCachedRoute, planAmapRoute, type RouteLeg } from "@/lib/user-api"

export interface RoutePoint {
  name: string
  longitude: number
  latitude: number
}

interface UseCachedRouteOptions {
  points: RoutePoint[]
  mode?: string
  city?: string
  /** 缓存作用域：传入后按「作用域 + 点位指纹」读写数据库缓存 */
  scopeType?: string
  scopeId?: number
  day?: number
  /** 已登录：可请求/刷新路线（POST，必要时调用高德并写缓存） */
  enabled?: boolean
  /** 只读缓存模式（公开页面用）：仅读取已存库的路线，不调用高德、不需要登录 */
  readOnly?: boolean
  /** 刷新成功后回调（只读模式下，由有权限的页面触发刷新后通知父级更新） */
  onRefreshed?: (polylines: string[]) => void
}

export interface CachedRouteState {
  legs: RouteLeg[]
  polylines: string[]
  status: "idle" | "loading" | "ok" | "partial" | "failed"
  cached: boolean
  updatedAt: string
  /** 用户主动刷新：忽略缓存重算并写回 */
  refresh: () => void
  refreshing: boolean
}

/** 按点位集合生成稳定 key，避免数组引用变化触发重复请求。 */
function pointsKey(points: RoutePoint[]) {
  return points.map((p) => `${p.name}:${Number(p.longitude).toFixed(6)}:${Number(p.latitude).toFixed(6)}`).join("|")
}

/**
 * 读取（或按需刷新）路线规划：优先命中数据库缓存，减少高德 API 调用。
 * - 默认（enabled）：已登录时 POST /map/route，命中缓存或按需调用高德并写回。
 * - readOnly：公开只读缓存（GET /map/route/cached），无缓存时返回空，调用方回退直连。
 */
export function useCachedRoute({
  points,
  mode = "driving",
  city = "",
  scopeType,
  scopeId,
  day = 0,
  enabled = true,
  readOnly = false,
  onRefreshed,
}: UseCachedRouteOptions): CachedRouteState {
  const [legs, setLegs] = useState<RouteLeg[]>([])
  const [status, setStatus] = useState<CachedRouteState["status"]>("idle")
  const [cached, setCached] = useState(false)
  const [updatedAt, setUpdatedAt] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const key = pointsKey(points)
  const reqIdRef = useRef(0)
  const onRefreshedRef = useRef(onRefreshed)
  onRefreshedRef.current = onRefreshed

  const load = useCallback(
    async (refresh: boolean) => {
      if (points.length < 2) {
        setLegs([])
        setStatus("idle")
        return
      }
      // 只读模式：仅读缓存，不触发高德调用
      if (readOnly) {
        if (!scopeType || !scopeId) {
          setLegs([])
          setStatus("idle")
          return
        }
        setStatus("loading")
        try {
          const result = await fetchCachedRoute({ scopeType, scopeId, mode, day, points })
          const list = result.legs || []
          setLegs(list)
          setCached(!!result.cached)
          setUpdatedAt(result.updated_at || "")
          const okCount = list.filter((l) => l.status === "ok").length
          setStatus(list.length === 0 ? "idle" : okCount === points.length - 1 ? "ok" : okCount > 0 ? "partial" : "failed")
        } catch {
          setLegs([])
          setStatus("failed")
        }
        return
      }
      if (!enabled) {
        setLegs([])
        setStatus("idle")
        return
      }
      const reqId = ++reqIdRef.current
      if (refresh) setRefreshing(true)
      else setStatus("loading")
      try {
        const result = await planAmapRoute({ points, mode, city, scopeType, scopeId, day, refresh })
        if (reqId !== reqIdRef.current) return
        const list = result.legs || []
        setLegs(list)
        setCached(!!result.cached)
        setUpdatedAt(result.updated_at || "")
        const okCount = list.filter((l) => l.status === "ok").length
        setStatus(result.status === "ok" && okCount === points.length - 1 ? "ok" : okCount > 0 ? "partial" : "failed")
        if (refresh) {
          onRefreshedRef.current?.(list.filter((l) => l.status === "ok" && l.polyline).map((l) => String(l.polyline)))
        }
      } catch {
        if (reqId === reqIdRef.current) {
          setLegs([])
          setStatus("failed")
        }
      } finally {
        if (reqId === reqIdRef.current) setRefreshing(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, mode, city, scopeType, scopeId, day, enabled, readOnly],
  )

  useEffect(() => {
    load(false)
  }, [load])

  const refresh = useCallback(() => {
    if (readOnly) return
    load(true)
  }, [load, readOnly])

  const polylines = useMemo(
    () => legs.filter((l) => l.status === "ok" && l.polyline).map((l) => String(l.polyline)),
    [legs],
  )

  return { legs, polylines, status, cached, updatedAt, refresh, refreshing }
}
