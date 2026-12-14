import { api } from "@/lib/api"

/**
 * 旅行攻略社区数据契约。
 * 后端 `backend/app/api/community.py` 已实现公开列表/详情与互动接口。
 */
export interface CommunityPost {
  knowledge_consent?: boolean
  id: number
  user_id?: number | null
  title: string
  excerpt: string
  content?: string
  cover_image_url: string
  author_name: string
  destination: string
  days: number
  itinerary_id?: number | null
  like_count: number
  collect_count: number
  comment_count: number
  view_count?: number
  hot_score?: number
  hot_level?: string
  published_at: string
  status?: "draft" | "published" | "withdrawn"
  liked?: boolean
  collected?: boolean
}

export interface CommunityComment {
  id: number
  user_id?: number | null
  parent_id?: number | null
  reply_to_name?: string
  author_name: string
  avatar_url?: string
  region?: string
  content: string
  like_count: number
  liked?: boolean
  created_at: string
  replies?: CommunityComment[]
}

export interface PublishPayload {
  knowledge_consent?: boolean
  title: string
  excerpt?: string
  content: string
  cover_image_url?: string
  destination?: string
  days?: number
  itinerary_id?: number | null
  status?: "draft" | "published" | "withdrawn"
}

export async function fetchCommunityPosts(params?: { keyword?: string; destination?: string; region?: string; sort?: string }): Promise<CommunityPost[]> {
  try {
    const { data } = await api.get<CommunityPost[]>("/community/posts", { params })
    return Array.isArray(data) ? data : []
  } catch {
    // 接口不可用时返回空数组（页面据此展示空状态，不伪造内容）
    return []
  }
}

export async function fetchCommunityPost(id: number): Promise<CommunityPost | null> {
  try {
    const { data } = await api.get<CommunityPost>(`/community/posts/${id}`)
    return data
  } catch {
    return null
  }
}

export interface RegionCounts {
  province: Record<string, number>
  city: Record<string, number>
  district: Record<string, number>
}

/** 已发布攻略的地区计数（省/市/县区 → 数量）。地区骨架由前端内置全国数据提供。 */
export async function fetchRegionCounts(): Promise<RegionCounts> {
  try {
    const { data } = await api.get<RegionCounts>("/community/region-counts")
    return data && data.province ? data : { province: {}, city: {}, district: {} }
  } catch {
    return { province: {}, city: {}, district: {} }
  }
}

/** 当前用户发布/草稿的攻略（含已撤回），供「我的分享」管理页使用。 */
export async function fetchMyCommunityPosts(): Promise<CommunityPost[]> {
  const { data } = await api.get<CommunityPost[]>("/community/posts/mine")
  return Array.isArray(data) ? data : []
}

export interface MyComment {
  id: number
  post_id: number
  post_title: string
  content: string
  created_at: string
}

/** 当前用户发表的全部评论（附原帖标题），供「我的评论」管理页使用。 */
export async function fetchMyComments(): Promise<MyComment[]> {
  const { data } = await api.get<MyComment[]>("/community/comments/mine")
  return Array.isArray(data) ? data : []
}

export async function batchDeleteComments(ids: number[]): Promise<{ deleted: number }> {
  const { data } = await api.post<{ deleted: number }>("/community/comments/batch-delete", { ids })
  return data
}

/** 发布一条攻略到社区（需登录；错误向上抛出，由调用方提示）。 */
export async function publishCommunityPost(payload: PublishPayload): Promise<CommunityPost> {
  const { data } = await api.post<CommunityPost>("/community/posts", { status: "published", ...payload })
  return data
}

/** 作者编辑自己的帖子。 */
export async function updateCommunityPost(id: number, payload: Partial<PublishPayload>): Promise<CommunityPost> {
  const { data } = await api.patch<CommunityPost>(`/community/posts/${id}`, payload)
  return data
}

/** 作者撤回/删除自己的帖子。 */
export async function deleteCommunityPost(id: number): Promise<void> {
  await api.delete(`/community/posts/${id}`)
}

/** 把一条公开路线保存为自己的行程副本。 */
export async function saveCommunityRouteToItinerary(postId: number) {
  const { data } = await api.post(`/community/posts/${postId}/save`, {})
  return data
}

export async function likeCommunityPost(postId: number): Promise<{ liked: boolean; like_count: number }> {
  const { data } = await api.post(`/community/posts/${postId}/like`, {})
  return data
}

export async function collectCommunityPost(postId: number): Promise<{ collected: boolean; collect_count: number }> {
  const { data } = await api.post(`/community/posts/${postId}/collect`, {})
  return data
}

export async function fetchCommunityComments(postId: number): Promise<CommunityComment[]> {
  const { data } = await api.get<CommunityComment[]>(`/community/posts/${postId}/comments`)
  return Array.isArray(data) ? data : []
}

export async function addCommunityComment(postId: number, content: string, parentId?: number): Promise<CommunityComment> {
  const { data } = await api.post<CommunityComment>(`/community/posts/${postId}/comments`, { content, parent_id: parentId })
  return data
}

/** 评论点赞 / 取消点赞。 */
export async function toggleCommentLike(postId: number, commentId: number): Promise<{ liked: boolean; like_count: number }> {
  const { data } = await api.post<{ liked: boolean; like_count: number }>(`/community/posts/${postId}/comments/${commentId}/like`)
  return data
}

export async function updateCommunityComment(postId: number, commentId: number, content: string): Promise<CommunityComment> {
  const { data } = await api.patch<CommunityComment>(`/community/posts/${postId}/comments/${commentId}`, { content })
  return data
}

export async function deleteCommunityComment(postId: number, commentId: number): Promise<void> {
  await api.delete(`/community/posts/${postId}/comments/${commentId}`)
}

/** AI 生成攻略标题。 */
export async function aiPostTitle(content: string): Promise<string> {
  const { data } = await api.post<{ title: string }>("/community/ai/title", { content })
  return data.title
}

/** AI 改写攻略文案。 */
export async function aiRewriteContent(content: string, instruction = ""): Promise<string> {
  const { data } = await api.post<{ content: string }>("/community/ai/rewrite", { content, instruction })
  return data.content
}
