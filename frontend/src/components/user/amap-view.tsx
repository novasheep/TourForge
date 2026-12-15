import { forwardRef, useEffect, useImperativeHandle, useRef } from "react"
import { api } from "@/lib/api"

export interface AmapStop {
  id: number
  order_no?: number
  place_name: string
  longitude: number
  latitude: number
  verification_status?: string
  meta_json?: Record<string, any>
}

export interface AmapViewHandle {
  focus: (id: number) => void
  zoomIn: () => void
  zoomOut: () => void
}

interface AmapViewProps {
  stops: AmapStop[]
  activeId?: number | null
  showAuxiliary?: boolean
  showLabels?: boolean
  routePolylines?: string[]
  connectStops?: boolean
  routeColor?: string
  className?: string
  onSelect?: (id: number) => void
}

declare global {
  interface Window {
    AMap?: any
    _AMapSecurityConfig?: { securityJsCode: string }
  }
}

const JS_KEY = (import.meta.env.VITE_AMAP_JS_KEY as string) || ""

let loader: Promise<any> | null = null

function loadAmap(): Promise<any> {
  if (window.AMap) return Promise.resolve(window.AMap)
  if (loader) return loader
  loader = (async () => {
    let security = ""
    let jsKey = JS_KEY
    try {
      const { data } = await api.get("/map/js-security")
      if (data?.enabled && data?.security_code) security = data.security_code
      if (data?.js_key) jsKey = data.js_key
    } catch {
      /* 忽略：无安全密钥时仍尝试加载（生产需配置） */
    }
    if (security) window._AMapSecurityConfig = { securityJsCode: security }
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script")
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${jsKey}`
      script.onload = () => resolve()
      script.onerror = () => reject(new Error("高德 JS API 加载失败"))
      document.head.appendChild(script)
    })
    return window.AMap
  })()
  return loader
}

export const AmapView = forwardRef<AmapViewHandle, AmapViewProps>(function AmapView(
  { stops, activeId, showAuxiliary = true, showLabels = false, routePolylines, connectStops, routeColor, className, onSelect },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const markersRef = useRef<any[]>([])
  const polylineRef = useRef<any>(null)
  const routePolylineRefs = useRef<any[]>([])
  const readyRef = useRef(false)

  // props 的最新值放进 ref，供 render 使用，避免把 render 放进依赖里反复重建
  const stateRef = useRef({ stops, activeId, showAuxiliary, showLabels, routePolylines, connectStops, routeColor, onSelect })
  stateRef.current = { stops, activeId, showAuxiliary, showLabels, routePolylines, connectStops, routeColor, onSelect }

  function validStops(): AmapStop[] {
    const { stops: s, showAuxiliary: aux } = stateRef.current
    return s.filter((item) => {
      if (item.verification_status === "failed") return false
      if (!Number(item.longitude) || !Number(item.latitude)) return false
      return aux || item.meta_json?.include_in_route !== false
    })
  }

  function render() {
    const AMap = window.AMap
    const map = mapRef.current
    if (!AMap || !map) return
    markersRef.current.forEach((m) => m.setMap(null))
    markersRef.current = []
    routePolylineRefs.current.forEach((line) => line.setMap(null))
    routePolylineRefs.current = []
    if (polylineRef.current) {
      polylineRef.current.setMap(null)
      polylineRef.current = null
    }
    const points = validStops()
    if (!points.length) return
    const { activeId: active, showLabels: labels } = stateRef.current
    points.forEach((stop, index) => {
      const isActive = active === stop.id
      const marker = new AMap.Marker({
        position: [Number(stop.longitude), Number(stop.latitude)],
        content: `<div class="amap-marker-num${isActive ? " active" : ""}">${index + 1}</div>`,
        offset: new AMap.Pixel(-15, -15),
        zIndex: isActive ? 200 : 100,
      })
      marker.on("click", () => stateRef.current.onSelect?.(stop.id))
      marker.setMap(map)
      markersRef.current.push(marker)
      // 名称标签（景点信息卡片）：仅当 showLabels 时显示
      if (labels && stop.place_name) {
        const nameLabel = document.createElement("div")
        nameLabel.className = "amap-name-label"
        nameLabel.textContent = stop.place_name
        const labelMarker = new AMap.Marker({
          position: [Number(stop.longitude), Number(stop.latitude)],
          content: nameLabel,
          offset: new AMap.Pixel(12, 6),
          zIndex: 90,
        })
        labelMarker.on("click", () => stateRef.current.onSelect?.(stop.id))
        labelMarker.setMap(map)
        markersRef.current.push(labelMarker)
      }
    })
    const routeLines = parseRoutePolylines(stateRef.current.routePolylines || [])
    if (routeLines.length) {
      routePolylineRefs.current = routeLines.map((path) => {
        const routeLine = new AMap.Polyline({
          path,
          strokeColor: stateRef.current.routeColor || "#22d3ee",
          strokeWeight: 6,
          strokeOpacity: 0.92,
          lineJoin: "round",
          lineCap: "round",
          strokeStyle: "solid",
        })
        routeLine.setMap(map)
        return routeLine
      })
      map.setFitView([...markersRef.current, ...routePolylineRefs.current], false, [60, 60, 60, 60])
    } else if (points.length > 1 && stateRef.current.connectStops !== false) {
      polylineRef.current = new AMap.Polyline({
        path: points.map((s) => [Number(s.longitude), Number(s.latitude)]),
        strokeColor: "#2E6B52",
        strokeWeight: 5,
        strokeOpacity: 0.85,
        lineJoin: "round",
        strokeStyle: "solid",
      })
      polylineRef.current.setMap(map)
      map.setFitView(markersRef.current, false, [60, 60, 60, 60])
    } else if (points.length > 1) {
      map.setFitView(markersRef.current, true, [60, 60, 60, 60])
    } else {
      map.setZoomAndCenter(14, [Number(points[0].longitude), Number(points[0].latitude)])
    }
  }

  async function init() {
    if (!JS_KEY || !hostRef.current) return
    try {
      const AMap = await loadAmap()
      if (!AMap || !hostRef.current) return
      const points = validStops()
      mapRef.current = new AMap.Map(hostRef.current, {
        zoom: points.length === 1 ? 14 : 12, viewMode: "2D",
        ...(points.length ? { center: [Number(points[0].longitude), Number(points[0].latitude)] } : {}),
      })
      readyRef.current = true
      render()
    } catch {
      /* 加载失败：保留占位背景 */
    }
  }

  useEffect(() => {
    init()
    // Side panels and mobile breakpoints can resize an already mounted map.
    const observer = new ResizeObserver(() => {
      const map = mapRef.current
      if (!map) return
      map.resize?.()
      const points = validStops()
      if (points.length === 1) map.setCenter([Number(points[0].longitude), Number(points[0].latitude)], true)
    })
    if (hostRef.current) observer.observe(hostRef.current)
    return () => {
      observer.disconnect()
      mapRef.current?.destroy?.()
      mapRef.current = null
      readyRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useImperativeHandle(ref, () => ({
    zoomIn() { mapRef.current?.zoomIn() },
    zoomOut() { mapRef.current?.zoomOut() },
    focus(id: number) {
      const map = mapRef.current
      if (!map) return
      const stop = validStops().find((s) => s.id === id)
      if (stop) map.setCenter([Number(stop.longitude), Number(stop.latitude)])
    },
  }))

  // 点位/高亮变化 → 重绘（activeId 变化会重建 marker 以切换高亮样式）
  const signature = stops
    .map((s) => `${s.id}:${s.order_no ?? ""}:${s.longitude ?? 0}:${s.latitude ?? 0}:${s.verification_status ?? ""}:${s.meta_json?.include_in_route}`)
    .join(",")
  const routeSignature = `${connectStops !== false}:${routeColor || ""}:${(routePolylines || []).join("|")}`
  useEffect(() => {
    if (readyRef.current) render()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, routeSignature, activeId, showAuxiliary, showLabels])

  return <div ref={hostRef} className={className ?? "h-full min-h-[320px] w-full overflow-hidden rounded-xl bg-muted"} />
})

function parseRoutePolylines(polylines: string[]) {
  return polylines
    .map((polyline) =>
      polyline
        .split(";")
        .map((point) => point.split(",").map(Number))
        .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90),
    )
    .filter((path) => path.length > 1)
}
