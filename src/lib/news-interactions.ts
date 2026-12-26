import { getAdminAccessToken, hasAccountSession, isSupabaseConfigured } from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
const VISITOR_KEY = 'news-interactions-visitor-v1'

export const NEWS_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'] as const
export type NewsReaction = (typeof NEWS_REACTIONS)[number]

export type NewsComment = {
  id: string
  author_name: string
  body: string
  created_at: string
  user_id?: string | null
  username?: string | null
  display_name?: string | null
  avatar_url?: string | null
  is_verified?: boolean
  xp?: number
}

export type NewsInteractionSnapshot = {
  newsKey: string
  counts: Record<NewsReaction, number>
  myReaction: NewsReaction | null
  comments: NewsComment[]
}

function getVisitorToken(): string {
  const stored = localStorage.getItem(VISITOR_KEY)
  if (stored && /^[a-f0-9]{64}$/i.test(stored)) return stored
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  localStorage.setItem(VISITOR_KEY, token)
  return token
}

async function readError(response: Response): Promise<Error> {
  try {
    const value = (await response.json()) as { message?: string; error?: string }
    return new Error(value.message || value.error || 'Не удалось выполнить действие')
  } catch {
    return new Error('Не удалось выполнить действие')
  }
}

async function request(
  payload: Record<string, unknown>,
  adminOnly = false,
): Promise<NewsInteractionSnapshot> {
  if (!isSupabaseConfigured()) throw new Error('Обсуждения временно недоступны')
  const accessToken = adminOnly || hasAccountSession()
    ? await getAdminAccessToken()
    : SUPABASE_ANON_KEY
  const response = await fetch(`${SUPABASE_URL}/functions/v1/news-interactions`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ...payload, visitorToken: getVisitorToken() }),
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response)
  const result = (await response.json()) as { snapshot?: NewsInteractionSnapshot }
  if (!result.snapshot) throw new Error('Сервер вернул неполные данные обсуждения')
  return result.snapshot
}

export function getNewsInteractions(newsKey: string): Promise<NewsInteractionSnapshot> {
  return request({ action: 'list', newsKey })
}

export function setNewsReaction(
  newsKey: string,
  reaction: NewsReaction | null,
): Promise<NewsInteractionSnapshot> {
  return request({ action: 'react', newsKey, reaction })
}

export function submitNewsComment(
  newsKey: string,
  authorName: string,
  body: string,
): Promise<NewsInteractionSnapshot> {
  return request({ action: 'comment', newsKey, authorName, body })
}

export function deleteNewsComment(newsKey: string, commentId: string): Promise<NewsInteractionSnapshot> {
  return request({ action: 'delete-comment', newsKey, commentId }, true)
}
