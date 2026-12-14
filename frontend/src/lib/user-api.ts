import { api } from "@/lib/api"

export interface ChatSession {
  id: number
  title: string
  updated_at?: string
  created_at?: string
  deleted_at?: string | null
}

export interface ChatMessage {
  id: number
  session_id: number
  role: "user" | "assistant" | "tool"
  content: string
  reasoning?: string
  created_at?: string
}

export interface ItineraryItem {
  id: number
  resource_id?: number | null
  day: number
  order_no: number
  place_name: string
  longitude: number
  latitude: number
  arrival_time: string
  duration_minutes: number
  estimated_cost: number
  reservation_status: string
  verification_status: string
  reason: string
  meta_json?: Record<string, unknown>
}

export interface Itinerary {
  id: number
  village_id: number
  title: string
  status: string
  session_id?: number | null
  map_url?: string
  guide_text?: string
  weather_json?: Record<string, any>
  pinned?: boolean
  total_cost: number
  total_minutes: number
  request_json?: Record<string, unknown>
  score_json?: Record<string, unknown>
  items: ItineraryItem[]
}

export interface GuideStop {
  day?: number
  place_name?: string
  name?: string
  arrival_time?: string
  reason?: string
  [key: string]: unknown
}

export async function fetchSessions() {
  const { data } = await api.get<ChatSession[]>("/agent/sessions")
  return data
}

export async function fetchSessionMessages(sessionId: number) {
  const { data } = await api.get<ChatMessage[]>(`/agent/sessions/${sessionId}/messages`)
  return data
}

export async function renameSession(sessionId: number, title: string) {
  const { data } = await api.patch<ChatSession>(`/agent/sessions/${sessionId}`, { title })
  return data
}

export async function deleteSession(sessionId: number) {
  const { data } = await api.delete(`/agent/sessions/${sessionId}`)
  return data
}

export async function fetchItineraries(params?: { session_id?: number }) {
  const { data } = await api.get<Itinerary[]>("/itineraries", { params })
  return data
}

export async function fetchMyItineraries(params?: { keyword?: string; status?: string }) {
  const { data } = await api.get<Itinerary[]>("/itineraries/mine", { params })
  return data
}

export async function fetchItinerary(id: number) {
  const { data } = await api.get<Itinerary>(`/itineraries/${id}`)
  return data
}

/** 置顶/取消置顶一条行程。 */
export async function pinItinerary(id: number, pinned: boolean) {
  const { data } = await api.patch<{ id: number; pinned: boolean }>(`/itineraries/${id}/pin`, { pinned })
  return data
}

/** 当前用户置顶的攻略（供个人中心快速查看）。 */
export async function fetchPinnedItineraries() {
  const { data } = await api.get<Itinerary[]>("/itineraries/pinned")
  return data
}

export async function createItineraryFromGuide(payload: {
  session_id?: number
  guide_text?: string
  destination?: string
  title?: string
  stops?: GuideStop[]
  budget?: string | number
}) {
  const { data } = await api.post<Itinerary>("/itineraries/from-guide", payload, { timeout: 240000 })
  return data
}

export async function createAmapMap(id: number) {
  // Called only after a user's map confirmation action; export itself never
  // changes a draft into a confirmed itinerary on the server.
  await api.post(`/itineraries/${id}/confirm`)
  const { data } = await api.post<{ map_url: string; amap_data?: unknown }>(`/itineraries/${id}/amap`, {}, { timeout: 120000 })
  return data
}

export async function fetchPublishedItinerary(postId: number) {
  const { data } = await api.get<Itinerary>(`/community/posts/${postId}/itinerary`)
  return data
}

export interface RouteLegOption {
  mode: string
  distance_meters: number
  duration_seconds: number
  duration_minutes: number
  cost: number
}

export interface RouteLeg {
  status: string
  polyline?: string
  from_index?: number
  to_index?: number
  from_name?: string
  to_name?: string
  distance_meters?: number
  duration_seconds?: number
  duration_minutes?: number
  from_longitude?: number
  from_latitude?: number
  to_longitude?: number
  to_latitude?: number
  options?: RouteLegOption[]
}

export interface RoutePlanResult {
  status: string
  provider?: string
  mode?: string
  legs: RouteLeg[]
  total_distance_meters?: number
  total_duration_minutes?: number
  total_duration_seconds?: number
  cached?: boolean
  updated_at?: string
}

export async function planAmapRoute(payload: {
  points: { name: string; longitude: number; latitude: number }[]
  mode?: string
  city?: string
  /** 缓存作用域：传入后按「作用域 + 点位指纹」读写缓存 */
  scopeType?: string
  scopeId?: number
  day?: number
  /** 用户主动刷新：忽略缓存强制重算 */
  refresh?: boolean
}) {
  const { data } = await api.post<RoutePlanResult>(
    "/map/route",
    {
      points: payload.points,
      mode: payload.mode,
      city: payload.city,
      scope_type: payload.scopeType || "",
      scope_id: payload.scopeId || 0,
      day: payload.day || 0,
      refresh: !!payload.refresh,
    },
    { timeout: 120000 },
  )
  return data
}

/** 生成高德网页版导航链接（起终点两点）。 */
export function amapNavigationUrl(from: { name?: string; longitude: number; latitude: number }, to: { name?: string; longitude: number; latitude: number }, mode?: string) {
  const modeMap: Record<string, string> = { walking: "walk", transit: "bus", driving: "car" }
  const m = modeMap[String(mode || "driving")] || "car"
  const fromStr = `${Number(from.longitude).toFixed(6)},${Number(from.latitude).toFixed(6)}`
  const toStr = `${Number(to.longitude).toFixed(6)},${Number(to.latitude).toFixed(6)}`
  return `https://uri.amap.com/navigation?from=${fromStr},起点,${encodeURIComponent(from.name || "起点")}&to=${toStr},终点,${encodeURIComponent(to.name || "终点")}&mode=${m}&policy=1&coordinate=gaode&callnative=0`
}

/** 只读路线缓存（公开，不需要登录，不触发高德调用）。用于社区帖/乡村详情等公开页面。 */
export async function fetchCachedRoute(params: { scopeType: string; scopeId: number; mode?: string; day?: number; points?: { name: string; longitude: number; latitude: number }[] }) {
  const query: Record<string, string | number> = {
    scope_type: params.scopeType,
    scope_id: params.scopeId,
    mode: params.mode || "driving",
    day: params.day || 0,
  }
  if (params.points?.length) {
    query.points = params.points.map((p) => `${p.name}:${Number(p.longitude).toFixed(6)}:${Number(p.latitude).toFixed(6)}`).join("|")
  }
  const { data } = await api.get<RoutePlanResult>("/map/route/cached", { params: query })
  return data
}

export async function resolveItineraryItem(
  itineraryId: number,
  itemId: number,
  payload: { address: string; province?: string; city?: string; district?: string; town?: string },
) {
  const { data } = await api.post<Itinerary>(`/itineraries/${itineraryId}/items/${itemId}/resolve`, payload, { timeout: 120000 })
  return data
}

export interface ItineraryItemInput {
  id?: number
  day: number
  order_no: number
  place_name: string
  /** 地区前缀，如「安徽省黄山市」；显示时隐藏，与 place_name 拼成完整地址。 */
  region?: string
  arrival_time: string
  duration_minutes: number
  estimated_cost: number
  reason: string
  reservation_status: string
  point_type: string
  include_in_route: boolean
  longitude: number
  latitude: number
  province?: string
  city?: string
  district?: string
  town?: string
  address_query?: string
  /** 点位图片 URL 列表（编辑时上传，最多 9 张） */
  images?: string[]
  /** 是否在分享到社区时展示该点位图片 */
  show_in_community?: boolean
}

/** 保存行程编辑（标题 / 点位 / 封面）。 */
export async function updateItinerary(itineraryId: number, payload: { title?: string; items?: ItineraryItemInput[]; cover_image_url?: string }) {
  const { data } = await api.patch<Itinerary>(`/itineraries/${itineraryId}`, payload)
  return data
}

export interface PlaceCandidate {
  name: string
  address: string
  province: string
  city: string
  district: string
  longitude: number
  latitude: number
  poi_id: string
}

/** 高德地点联想：输入关键字返回候选地点（含省市区与经纬度）。 */
export async function searchPlaces(keyword: string, city = ""): Promise<PlaceCandidate[]> {
  if (!keyword.trim()) return []
  const { data } = await api.get<PlaceCandidate[]>("/map/place-search", { params: { keyword, city } })
  return Array.isArray(data) ? data : []
}

export interface UploadedImage {
  url: string
}

/** 上传图片，返回可访问 URL（走后端 /uploads）。 */
export async function uploadImage(file: File): Promise<string> {
  const form = new FormData()
  form.append("file", file)
  const { data } = await api.post<{ url: string }>("/uploads", form, {
    headers: { "Content-Type": "multipart/form-data" },
  })
  return data.url
}

/** 为缺少说明的行程点位批量生成景点介绍（已有说明的原样返回）。 */
export async function generateDescriptions(
  destination: string,
  items: { place_name: string; region?: string; address?: string; reason?: string }[],
): Promise<string[]> {
  const { data } = await api.post<{ descriptions: string[] }>("/itineraries/generate-descriptions", {
    destination,
    items,
  })
  return data.descriptions || []
}

// —— 会话回收站 ——
export interface SessionTrashPage {
  items: ChatSession[]
  total: number
  page: number
  page_size: number
}

export async function fetchTrashSessions(params?: { page?: number; page_size?: number; keyword?: string }) {
  const { data } = await api.get<SessionTrashPage>("/agent/sessions/trash", { params })
  return data
}

export async function clearTrashSessions() {
  const { data } = await api.delete<{ cleared: number }>("/agent/sessions/trash/clear")
  return data
}

export async function restoreSession(sessionId: number) {
  const { data } = await api.post<ChatSession>(`/agent/sessions/${sessionId}/restore`, {})
  return data
}

/** 生成（或复用）会话的公开分享链接。 */
export async function shareSession(sessionId: number) {
  const { data } = await api.post<{ share_token: string; shared_at: string; url: string }>(
    `/agent/sessions/${sessionId}/share`,
    {},
  )
  return data
}

/** 取消分享：旧链接立即失效。 */
export async function unshareSession(sessionId: number) {
  const { data } = await api.delete(`/agent/sessions/${sessionId}/share`)
  return data
}

export interface SharedSession {
  title: string
  shared_at: string
  messages: { role: string; content: string; reasoning?: string; created_at: string }[]
}

/** 公开只读地读取一个被分享的会话（无需登录）。 */
export async function fetchSharedSession(token: string): Promise<SharedSession | null> {
  try {
    const { data } = await api.get<SharedSession>(`/agent/shared/${token}`)
    return data
  } catch {
    return null
  }
}

export async function permanentDeleteSession(sessionId: number) {
  const { data } = await api.delete(`/agent/sessions/${sessionId}/permanent`)
  return data
}

// —— 行程操作 ——
export async function duplicateItinerary(id: number) {
  const { data } = await api.post<Itinerary>(`/itineraries/${id}/duplicate`, {})
  return data
}

export async function renameItinerary(id: number, title: string) {
  const { data } = await api.patch<Itinerary>(`/itineraries/${id}`, { title })
  return data
}

export async function deleteItinerary(id: number) {
  const { data } = await api.delete(`/itineraries/${id}`)
  return data
}

export interface ItineraryTrashPage {
  items: Itinerary[]
  total: number
  page: number
  page_size: number
}

export async function fetchTrashItineraries(params?: { page?: number; page_size?: number; keyword?: string }) {
  const { data } = await api.get<ItineraryTrashPage>("/itineraries/trash", { params })
  return data
}

export async function restoreItinerary(id: number) {
  const { data } = await api.post<Itinerary>(`/itineraries/${id}/restore`, {})
  return data
}

export async function purgeItinerary(id: number) {
  const { data } = await api.delete(`/itineraries/${id}/permanent`)
  return data
}

export async function clearTrashItineraries() {
  const { data } = await api.delete<{ cleared: number }>("/itineraries/trash/clear")
  return data
}

// —— 收藏 ——
export interface Favorite {
  id: number
  guest_id: string
  target_type: string
  target_id: number
  note: string
  title?: string
  cover_image_url?: string
  link?: string
  created_at?: string
}

export async function fetchFavorites() {
  const { data } = await api.get<Favorite[]>("/favorites")
  return data
}

export async function createFavorite(payload: { target_type: string; target_id: number; note?: string }) {
  const { data } = await api.post<Favorite>("/favorites", payload)
  return data
}

export async function deleteFavorite(id: number) {
  const { data } = await api.delete(`/favorites/${id}`)
  return data
}

export async function batchDeleteFavorites(ids: number[]) {
  const { data } = await api.post<{ deleted: number }>("/favorites/batch-delete", { ids })
  return data
}

// —— 村落 / 资源（游客端） ——
export interface Village {
  id: number
  name: string
  province: string
  city: string
  district: string
  town?: string
  description: string
  cover_image_url: string
  images?: string[]
  region_display?: string
  verification_level?: string
  source_url?: string
  village_type?: string
  center_lng?: number
  center_lat?: number
  vr_enabled?: boolean
}

export interface VillageCultureDocument {
  id: number
  village_id: number
  title: string
  content: string
  images: { url: string; caption: string; filename?: string; source_url: string; attribution?: string }[]
  source_url: string
  review_status: string
  tags: string[]
}

export interface Resource {
  id: number
  name: string
  resource_type: string
  merchant_id?: number | null
  merchant_ids?: number[]
  merchant_names?: string[]
  open_time?: string
  description: string
  verification_status: string
  availability_status?: string
  remaining?: number
  capacity?: number
  address?: string
  longitude?: number
  latitude?: number
  cover_image_url?: string
  images?: string[]
  source_url?: string
  popularity_score?: number
  hub_name?: string
  hub_type?: string
  hub_distance_meters?: number
  distance_meters?: number
}

/** 让后端用高德补全村落/资源的坐标与地址、用星火补全介绍，并写回数据库。 */
export async function enrichVillage(villageId: number) {
  const { data } = await api.post<{ village_id: number; updated_resources: number; center: number[] }>(
    `/villages/${villageId}/enrich`,
    {},
    { timeout: 120000 },
  )
  return data
}

export async function searchVillages(keyword = "") {
  const { data } = await api.get<Village[]>("/villages/search", { params: keyword ? { keyword } : {} })
  return data
}

export async function fetchRegions() {
  const { data } = await api.get<string[]>("/villages/regions")
  return data
}

export async function fetchVillage(id: number) {
  const { data } = await api.get<Village>(`/villages/${id}`)
  return data
}

export async function fetchVillageCultureDocuments(id: number) {
  const { data } = await api.get<VillageCultureDocument[]>(`/villages/${id}/culture-documents`)
  return data
}

export async function fetchVillageResources(
  id: number,
  opts?: { sort?: "default" | "popularity" | "hub" | "nearest"; origin?: { longitude: number; latitude: number } | null; resourceType?: string },
) {
  const params: Record<string, string | number> = {}
  if (opts?.sort) params.sort = opts.sort
  if (opts?.resourceType) params.resource_type = opts.resourceType
  if (opts?.sort === "nearest" && opts.origin) {
    params.longitude = opts.origin.longitude
    params.latitude = opts.origin.latitude
  }
  const { data } = await api.get<Resource[]>(`/villages/${id}/resources`, { params })
  return data
}


// —— 会话管理（位置授权 / 会话记忆 / 长期记忆）——
export interface UserPreferences {
  location_enabled: boolean
  session_memory_enabled: boolean
  long_memory_enabled: boolean
  has_profile: boolean
  profile_updated_at?: string | null
}

export async function fetchPreferences() {
  const { data } = await api.get<UserPreferences>("/profile/preferences")
  return data
}

export async function updatePreferences(patch: Partial<Pick<UserPreferences, "location_enabled" | "session_memory_enabled" | "long_memory_enabled">>) {
  const { data } = await api.put<UserPreferences>("/profile/preferences", patch)
  return data
}

export interface UserMemory {
  enabled: boolean
  profile: {
    preferences?: string[]
    budget_preference?: string
    transport?: string
    spot_preferences?: string[]
    pace?: string
  }
  updated_at?: string | null
}

export async function fetchMemory() {
  const { data } = await api.get<UserMemory>("/profile/memory")
  return data
}

export async function clearMemory() {
  const { data } = await api.delete("/profile/memory")
  return data
}

export interface TravelProfile {
  preferences?: string[]
  budget_preference?: string
  transport?: string
  spot_preferences?: string[]
  pace?: string
}

export async function saveMemory(profile: TravelProfile) {
  const { data } = await api.put<{ profile: TravelProfile; updated_at: string }>("/profile/memory", { profile })
  return data
}

export async function generateMemory() {
  const { data } = await api.post<{ profile: TravelProfile; updated_at: string; source_count: number }>("/profile/memory/generate", {})
  return data
}
