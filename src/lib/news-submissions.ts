import {
  callAdminEndpoint,
  createTrackingToken,
  isSupabaseConfigured,
  type SubmissionStatus,
  getAdminAccessToken,
  hasAccountSession,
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
  image_url?: string | null
  is_pinned?: boolean
  is_anonymous?: boolean
  user_id?: string | null
  profile?: {
    username: string
    display_name: string
    avatar_url: string | null
    is_verified: boolean
  } | null
}

export type AdminNewsSubmission = PublicNewsSubmission & {
  status: SubmissionStatus
}

function headers(accessToken = SUPABASE_ANON_KEY): HeadersInit {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${accessToken}`,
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
    order: 'is_pinned.desc,news_date.desc,created_at.desc',
    limit: '300',
  }
  const load = async (select: string, order = baseParams.order) => {
    const query = new URLSearchParams({ ...baseParams, order, select })
    return fetch(`${SUPABASE_URL}/rest/v1/news_submissions?${query}`, {
      headers: headers(),
      cache: 'no-store',
    })
  }

  // Support both the current schema and older databases during migration rollout.
  let response = await load('id,author_name,news_date,type,title,body,link,created_at,is_anonymous,image_url,is_pinned,user_id')
  if (!response.ok) {
    response = await load('id,author_name,news_date,type,title,body,link,created_at,image_url,is_pinned,user_id')
  }
  if (!response.ok) {
    response = await load(
      'id,author_name,news_date,type,title,body,link,created_at',
      'news_date.desc,created_at.desc',
    )
    if (!response.ok) throw await responseError(response, 'Не удалось загрузить предложенные новости')
  }

  const submissions = await response.json() as PublicNewsSubmission[]
  const userIds = Array.from(new Set(submissions.map((item) => item.user_id).filter((id): id is string => Boolean(id))))
  if (userIds.length === 0) return submissions

  try {
    const profilesQuery = new URLSearchParams({
      select: 'id,username,display_name,avatar_url,is_verified',
      id: `in.(${userIds.join(',')})`,
    })
    const profilesResponse = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles?${profilesQuery}`, {
      headers: headers(),
      cache: 'no-store',
    })
    if (!profilesResponse.ok) return submissions
    const profiles = await profilesResponse.json() as Array<{
      id: string
      username: string
      display_name: string
      avatar_url: string | null
      is_verified: boolean
    }>
    const profileMap = new Map(profiles.map((profile) => [profile.id, profile]))
    return submissions.map((item) => ({
      ...item,
      profile: item.user_id ? profileMap.get(item.user_id) ?? null : null,
    }))
  } catch {
    return submissions
  }
}

export async function uploadNewsImage(file: File): Promise<string> {
  if (!isSupabaseConfigured()) throw new Error('Подключение Supabase не настроено')

  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  }
  const extension = extensions[file.type]
  if (!extension) throw new Error('Выбери изображение JPG, PNG, WEBP или GIF')
  if (file.size === 0) throw new Error('Выбранный файл пустой')
  if (file.size > 5 * 1024 * 1024) throw new Error('Размер фотографии не должен превышать 5 МБ')

  const accessToken = await getAdminAccessToken()
  const objectPath = `news/${crypto.randomUUID()}.${extension}`
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/news-images/${encodedPath}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': file.type,
      'cache-control': 'max-age=3600',
    },
    body: file,
  })
  if (!response.ok) throw await responseError(response, 'Не удалось загрузить фотографию')

  return `${SUPABASE_URL}/storage/v1/object/public/news-images/${encodedPath}`
}

export async function uploadNewsSubmissionImage(
  file: File,
  input: {
    authorName: string
    isAnonymous: boolean
    newsDate: string
    type: string
    title: string
    body: string
    link: string
    trackingToken: string
    website: string
  },
): Promise<string> {
  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  }
  if (!extensions[file.type]) throw new Error('Выбери изображение JPG, PNG, WEBP или GIF')
  if (file.size === 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Размер фотографии не должен превышать 5 МБ')
  }

  const prepareResponse = await fetch(`${SUPABASE_URL}/functions/v1/submit-news`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      ...input,
      action: 'create-image-upload',
      imageType: file.type,
      imageSize: file.size,
    }),
  })
  if (!prepareResponse.ok) {
    throw await responseError(prepareResponse, 'Не удалось подготовить загрузку фотографии')
  }
  const upload = (await prepareResponse.json()) as {
    signedUrl?: string
    imageUrl?: string
  }
  if (!upload.signedUrl || !upload.imageUrl) {
    throw new Error('Сервер не вернул ссылку для загрузки фотографии')
  }

  const uploadResponse = await fetch(upload.signedUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file,
  })
  if (!uploadResponse.ok) {
    throw await responseError(uploadResponse, 'Не удалось загрузить фотографию')
  }

  return upload.imageUrl
}

export async function submitNews(input: {
  authorName: string
  isAnonymous: boolean
  newsDate: string
  type: string
  title: string
  body: string
  link: string
  trackingToken: string
  website: string
  imageUrl?: string
}): Promise<{ id: string }> {
  if (!isSupabaseConfigured()) throw new Error('Отправка новостей пока не настроена')
  const accessToken = hasAccountSession() ? await getAdminAccessToken() : SUPABASE_ANON_KEY
  const response = await fetch(`${SUPABASE_URL}/functions/v1/submit-news`, {
    method: 'POST',
    headers: headers(accessToken),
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

export async function getAdminNewsQueue(status: 'pending' | 'approved'): Promise<AdminNewsSubmission[]> {
  const result = await callAdminEndpoint<{
    version?: number
    status?: 'pending' | 'approved'
    items?: AdminNewsSubmission[]
    newsFeaturesAvailable?: boolean
  }>('admin-news', { action: 'list', status })

  if ((result.version !== 1 && result.version !== 2) || result.status !== status || !Array.isArray(result.items)) {
    throw new Error('Функция admin-news вернула неожиданный ответ. Проверь её развёртывание в Supabase.')
  }
  return result.items
}

export async function reviewNews(id: string, status: 'approved' | 'rejected'): Promise<void> {
  await callAdminEndpoint('admin-news', { action: 'review', id, status })
}

export async function setNewsPinned(id: string, isPinned: boolean): Promise<void> {
  await callAdminEndpoint('admin-news', { action: 'pin', id, is_pinned: isPinned })
}

export async function editNews(
  id: string,
  values: {
    author_name: string
    news_date: string
    type: string
    title: string
    body: string
    link: string
    image_url?: string | null
    is_pinned?: boolean
  },
): Promise<void> {
  await callAdminEndpoint('admin-news', { action: 'edit', id, ...values })
}

export async function removeNewsImage(id: string): Promise<boolean> {
  const result = await callAdminEndpoint<{ storageCleanupFailed?: boolean }>('admin-news', {
    action: 'remove-image',
    id,
  })
  return result.storageCleanupFailed === true
}

export async function deleteNews(id: string): Promise<void> {
  await callAdminEndpoint('admin-news', { action: 'delete', id })
}

export { createTrackingToken }
