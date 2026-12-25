import {
  callAdminEndpoint,
  createTrackingToken,
  isSupabaseConfigured,
  type SubmissionStatus,
  uploadAdminStorageObject,
} from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
const TRACKING_STORAGE_KEY = 'news-submission-tracking-v1'

export type TrackedNewsSubmission = {
  id: string
  token: string
  title: string
  createdAt: string
  status: SubmissionStatus
  reviewedAt?: string | null
}

export type NewsSubmissionStatusResult = {
  id: string
  title: string
  createdAt: string
  status: SubmissionStatus
  reviewedAt: string | null
}

export type PublicNewsSubmission = {
  id: string
  author_name: string
  news_date: string
  type: string
  title: string
  body: string
  link: string | null
  created_at: string
  image_url: string | null
  is_pinned: boolean
}

export type AdminNewsSubmission = PublicNewsSubmission & {
  status: SubmissionStatus
}

function headers(): HeadersInit {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  }
}

async function responseError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = (await response.json()) as { message?: string; error?: string; msg?: string }
    return new Error(body.message || body.error || body.msg || fallback)
  } catch {
    return new Error(fallback)
  }
}

export async function getApprovedNewsSubmissions(): Promise<PublicNewsSubmission[]> {
  if (!isSupabaseConfigured()) return []

  const baseParams = {
    status: 'eq.approved',
    order: 'news_date.desc,created_at.desc',
    limit: '300',
  }
  const load = async (select: string) => {
    const query = new URLSearchParams({ ...baseParams, select })
    return fetch(`${SUPABASE_URL}/rest/v1/news_submissions?${query}`, {
      headers: headers(),
      cache: 'no-store',
    })
  }

  // First request includes the optional image/pin fields. If the SQL migration
  // has not been applied yet (or column grants are still refreshing), fall back
  // to the original schema so the public news feed keeps working.
  let response = await load('id,author_name,news_date,type,title,body,link,created_at,image_url,is_pinned')
  if (!response.ok) {
    response = await load('id,author_name,news_date,type,title,body,link,created_at')
    if (!response.ok) throw await responseError(response, 'Не удалось загрузить предложенные новости')
    const legacy = (await response.json()) as Omit<PublicNewsSubmission, 'image_url' | 'is_pinned'>[]
    return legacy.map((item) => ({ ...item, image_url: null, is_pinned: false }))
  }

  const items = (await response.json()) as Partial<PublicNewsSubmission>[]
  return items.map((item) => ({
    ...item,
    image_url: item.image_url ?? null,
    is_pinned: item.is_pinned === true,
  })) as PublicNewsSubmission[]
}

export async function submitNews(input: {
  authorName: string
  newsDate: string
  type: string
  title: string
  body: string
  link: string
  trackingToken: string
  website: string
}): Promise<{ id: string }> {
  if (!isSupabaseConfigured()) throw new Error('Отправка новостей пока не настроена')
  const response = await fetch(`${SUPABASE_URL}/functions/v1/submit-news`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(input),
  })
  if (!response.ok) throw await responseError(response, 'Не получилось отправить новость')
  return (await response.json()) as { id: string }
}

export function readTrackedNews(): TrackedNewsSubmission[] {
  if (typeof window === 'undefined') return []
  try {
    const value: unknown = JSON.parse(localStorage.getItem(TRACKING_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.filter(
      (item): item is TrackedNewsSubmission =>
        item &&
        typeof item.id === 'string' &&
        typeof item.token === 'string' &&
        typeof item.title === 'string' &&
        typeof item.createdAt === 'string' &&
        ['pending', 'approved', 'rejected'].includes(item.status),
    )
  } catch {
    return []
  }
}

export function saveTrackedNews(item: TrackedNewsSubmission): TrackedNewsSubmission[] {
  const next = [item, ...readTrackedNews().filter((saved) => saved.id !== item.id)].slice(0, 30)
  localStorage.setItem(TRACKING_STORAGE_KEY, JSON.stringify(next))
  return next
}

export async function getTrackedNewsStatus(
  items: TrackedNewsSubmission[],
): Promise<NewsSubmissionStatusResult[]> {
  if (!isSupabaseConfigured() || items.length === 0) return []
  const results = await Promise.all(
    items.map(async (item) => {
      const response = await fetch(`${SUPABASE_URL}/functions/v1/track-news`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ id: item.id, trackingToken: item.token }),
        cache: 'no-store',
      })
      if (!response.ok) return null
      return (await response.json()) as NewsSubmissionStatusResult
    }),
  )
  return results.filter((item): item is NewsSubmissionStatusResult => item !== null)
}

export type AdminNewsQueueResult = {
  items: AdminNewsSubmission[]
  featuresAvailable: boolean
}

export async function getAdminNewsQueue(status: 'pending' | 'approved'): Promise<AdminNewsQueueResult> {
  const result = await callAdminEndpoint<{
    version?: number
    status?: 'pending' | 'approved'
    items?: Partial<AdminNewsSubmission>[]
    newsFeaturesAvailable?: boolean
  }>('admin-news', { action: 'list', status })
  if ((result.version !== 1 && result.version !== 2) || result.status !== status || !Array.isArray(result.items)) {
    throw new Error('Не удалось получить список новостей. Проверьте функцию admin-news в Supabase.')
  }
  return {
    items: result.items.map((item) => ({
      ...item,
      image_url: item.image_url ?? null,
      is_pinned: item.is_pinned === true,
    })) as AdminNewsSubmission[],
    // Version 1 is the original API and does not support image/pin fields.
    featuresAvailable: result.version >= 2 && result.newsFeaturesAvailable !== false,
  }
}

export async function reviewNews(
  id: string,
  status: 'approved' | 'rejected',
  options: { isPinned?: boolean; imageUrl?: string | null } = {},
): Promise<void> {
  await callAdminEndpoint('admin-news', {
    action: 'review',
    id,
    status,
    is_pinned: options.isPinned ?? false,
    image_url: options.imageUrl ?? null,
  })
}

export async function setNewsPinned(id: string, isPinned: boolean): Promise<void> {
  await callAdminEndpoint('admin-news', { action: 'pin', id, is_pinned: isPinned })
}

export async function uploadNewsImage(file: File, newsId: string): Promise<string> {
  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  }
  const extension = extensions[file.type]
  if (!extension) throw new Error('Поддерживаются только JPG, PNG, WebP и GIF')
  if (file.size > 5 * 1024 * 1024) throw new Error('Размер изображения не должен превышать 5 МБ')
  const path = `${newsId}/${crypto.randomUUID()}.${extension}`
  return uploadAdminStorageObject('news-images', path, file)
}

export async function editNews(
  id: string,
  values: { author_name: string; news_date: string; type: string; title: string; body: string; link: string; image_url?: string | null },
): Promise<void> {
  await callAdminEndpoint('admin-news', { action: 'edit', id, ...values })
}

export async function deleteNews(id: string): Promise<void> {
  await callAdminEndpoint('admin-news', { action: 'delete', id })
}

export { createTrackingToken }
