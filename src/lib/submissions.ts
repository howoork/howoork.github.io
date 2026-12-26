const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
const TRACKING_STORAGE_KEY = 'homework-submission-tracking-v1'
const ADMIN_SESSION_KEY = 'homework-admin-session-v1'

export type SubmissionStatus = 'pending' | 'approved' | 'rejected'

export type TrackedSubmission = {
  id: string
  token: string
  subject: string
  dueDate: string
  createdAt: string
  status?: SubmissionStatus
  reviewedAt?: string | null
}

export type SubmissionStatusResult = Pick<
  TrackedSubmission,
  'id' | 'subject' | 'dueDate' | 'createdAt' | 'status' | 'reviewedAt'
>

export type PublicSubmission = {
  id: string
  author_name: string
  subject: string
  task: string
  due_date: string
  user_id?: string | null
  profile?: {
    username: string
    display_name: string
    avatar_url: string | null
    is_verified: boolean
  } | null
}

export type AdminSubmission = PublicSubmission & {
  status: SubmissionStatus
  created_at: string
}

export type AdminSession = {
  access_token: string
  refresh_token: string
  expires_at: number
  token_type: string
  user_id?: string
  username?: string
  display_name?: string
  avatar_url?: string | null
  is_admin?: boolean
  is_verified?: boolean
  is_owner?: boolean
}

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
}

function apiHeaders(accessToken = SUPABASE_ANON_KEY): HeadersInit {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  }
}

async function readError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = (await response.json()) as { message?: string; error?: string; msg?: string }
    return new Error(body.message || body.error || body.msg || fallback)
  } catch {
    return new Error(fallback)
  }
}

export async function getApprovedSubmissions(): Promise<PublicSubmission[]> {
  if (!isSupabaseConfigured()) return []

  const query = new URLSearchParams({
    select: 'id,author_name,subject,task,due_date,user_id',
    order: 'due_date.asc,created_at.asc',
    limit: '300',
  })
  const response = await fetch(`${SUPABASE_URL}/rest/v1/homework_submissions?${query}`, {
    headers: apiHeaders(),
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response, 'Не удалось загрузить задания учеников')
  const submissions = await response.json() as PublicSubmission[]
  const userIds = Array.from(new Set(submissions.map((item) => item.user_id).filter((id): id is string => Boolean(id))))
  if (userIds.length === 0) return submissions

  try {
    const profilesQuery = new URLSearchParams({
      select: 'id,username,display_name,avatar_url,is_verified',
      id: `in.(${userIds.join(',')})`,
    })
    const profilesResponse = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles?${profilesQuery}`, {
      headers: apiHeaders(),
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

export async function submitHomework(input: {
  subject: string
  task: string
  dueDate: string
  trackingToken: string
  website: string
}): Promise<{ id: string }> {
  if (!isSupabaseConfigured()) {
    throw new Error('Отправка пока не настроена. Администратору нужно подключить Supabase.')
  }
  if (!hasAccountSession()) {
    throw new Error('Чтобы предложить домашнее задание, войди или создай аккаунт.')
  }

  // Every proposal is tied to the authenticated profile, including regular users.
  const accessToken = await getAdminAccessToken()
  const response = await fetch(`${SUPABASE_URL}/functions/v1/submit-homework`, {
    method: 'POST',
    headers: apiHeaders(accessToken),
    body: JSON.stringify(input),
  })
  if (!response.ok) throw await readError(response, 'Не получилось отправить задание')
  return (await response.json()) as { id: string }
}

export async function getTrackedSubmissions(
  submissions: TrackedSubmission[],
): Promise<SubmissionStatusResult[]> {
  if (!isSupabaseConfigured() || submissions.length === 0) return []

  const results = await Promise.all(
    submissions.map(async (submission) => {
      const response = await fetch(`${SUPABASE_URL}/functions/v1/track-homework`, {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ id: submission.id, trackingToken: submission.token }),
        cache: 'no-store',
      })
      if (!response.ok) return null
      return (await response.json()) as SubmissionStatusResult
    }),
  )
  return results.filter((result): result is SubmissionStatusResult => result !== null)
}

export function readTrackedSubmissions(): TrackedSubmission[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(TRACKING_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is TrackedSubmission =>
        item &&
        typeof item.id === 'string' &&
        typeof item.token === 'string' &&
        typeof item.subject === 'string' &&
        typeof item.dueDate === 'string' &&
        typeof item.createdAt === 'string',
    )
  } catch {
    return []
  }
}

export function saveTrackedSubmission(submission: TrackedSubmission): TrackedSubmission[] {
  const next = [submission, ...readTrackedSubmissions().filter((item) => item.id !== submission.id)]
    .slice(0, 30)
  localStorage.setItem(TRACKING_STORAGE_KEY, JSON.stringify(next))
  return next
}

export function createTrackingToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function readAdminSession(): AdminSession | null {
  if (typeof window === 'undefined') return null
  try {
    const parsed = JSON.parse(localStorage.getItem(ADMIN_SESSION_KEY) ?? 'null') as AdminSession | null
    if (
      !parsed ||
      typeof parsed.access_token !== 'string' ||
      typeof parsed.refresh_token !== 'string' ||
      typeof parsed.expires_at !== 'number'
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function saveAdminSession(session: AdminSession): void {
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session))
}

export function saveAccountSession(input: {
  session: { access_token: string; refresh_token: string; expires_in: number; token_type: string }
  profile: { id: string; username: string; display_name: string; avatar_url: string | null; is_verified: boolean; is_owner: boolean }
  isAdmin: boolean
}): void {
  saveAdminSession({
    access_token: input.session.access_token,
    refresh_token: input.session.refresh_token,
    expires_at: Date.now() + input.session.expires_in * 1000,
    token_type: input.session.token_type,
    user_id: input.profile.id,
    username: input.profile.username,
    display_name: input.profile.display_name,
    avatar_url: input.profile.avatar_url,
    is_admin: input.isAdmin,
    is_verified: input.profile.is_verified,
    is_owner: input.profile.is_owner,
  })
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('site-account-changed'))
}

export function hasAccountSession(): boolean {
  return readAdminSession() !== null
}

export function getCachedAccount(): {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
  is_verified: boolean
  is_owner: boolean
  is_admin: boolean
} | null {
  const session = readAdminSession()
  if (!session?.user_id || !session.username || !session.display_name) return null
  return {
    id: session.user_id,
    username: session.username,
    display_name: session.display_name,
    avatar_url: session.avatar_url ?? null,
    is_verified: session.is_verified === true,
    is_owner: session.is_owner === true,
    is_admin: session.is_admin === true,
  }
}

export function hasAdminSession(): boolean {
  const session = readAdminSession()
  // Older saved sessions belonged exclusively to the old administrator login.
  return session !== null && session.is_admin !== false
}

export function updateCachedAccount(values: {
  username?: string
  display_name?: string
  avatar_url?: string | null
  is_verified?: boolean
  is_owner?: boolean
  is_admin?: boolean
}): void {
  const session = readAdminSession()
  if (!session) return
  saveAdminSession({ ...session, ...values })
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('site-account-changed'))
}

export function clearAdminSession(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(ADMIN_SESSION_KEY)
    window.dispatchEvent(new Event('site-account-changed'))
  }
}

async function getValidAdminSession(): Promise<AdminSession> {
  const current = readAdminSession()
  if (!current) throw new Error('Сначала войдите в панель администратора')
  if (current.expires_at > Date.now() + 30_000) return current

  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ refresh_token: current.refresh_token }),
  })
  if (!response.ok) {
    clearAdminSession()
    throw new Error('Сессия истекла. Войдите в панель ещё раз.')
  }
  const data = (await response.json()) as {
    access_token: string
    refresh_token: string
    expires_in: number
    token_type: string
  }
  const refreshed: AdminSession = {
    ...current,
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + data.expires_in * 1000,
    token_type: data.token_type,
  }
  saveAdminSession(refreshed)
  return refreshed
}

export async function getAdminAccessToken(): Promise<string> {
  if (!isSupabaseConfigured()) throw new Error('Подключение Supabase не настроено')
  const session = await getValidAdminSession()
  return session.access_token
}

export async function adminSignIn(email: string, password: string): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error('Сначала настройте подключение Supabase')
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ email, password }),
  })
  if (!response.ok) throw await readError(response, 'Не удалось войти')
  const data = (await response.json()) as {
    access_token: string
    refresh_token: string
    expires_in: number
    token_type: string
  }
  saveAdminSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + data.expires_in * 1000,
    token_type: data.token_type,
  })
}

export async function callAdminEndpoint<T>(
  functionName: 'admin-homework' | 'admin-news' | 'site-updates',
  body: Record<string, unknown>,
): Promise<T> {
  if (!isSupabaseConfigured()) throw new Error('Подключение Supabase не настроено')
  const session = await getValidAdminSession()
  const response = await fetch(`${SUPABASE_URL}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: apiHeaders(session.access_token),
    body: JSON.stringify(body),
  })
  if (!response.ok) throw await readError(response, 'Не удалось выполнить действие администратора')
  return (await response.json()) as T
}

async function callAdmin<T>(body: Record<string, unknown>): Promise<T> {
  return callAdminEndpoint<T>('admin-homework', body)
}

export async function getAdminQueue(status: 'pending' | 'approved' = 'pending'): Promise<AdminSubmission[]> {
  const result = await callAdmin<{
    version?: number
    status?: 'pending' | 'approved'
    items?: AdminSubmission[]
  }>({ action: 'list', status })

  // Detect an older Edge Function deployment. The previous function version
  // always returned pending items, even when the Published tab was selected.
  if (result.version !== 2 || result.status !== status || !Array.isArray(result.items)) {
    throw new Error(
      'Серверная функция модерации устарела. Выполни в корне проекта: npx.cmd supabase functions deploy admin-homework',
    )
  }
  return result.items
}

export async function reviewSubmission(
  id: string,
  status: 'approved' | 'rejected',
): Promise<void> {
  await callAdmin<{ ok: boolean }>({ action: 'review', id, status })
}



export async function editSubmission(
  id: string,
  values: { author_name: string; subject: string; task: string; due_date: string },
): Promise<void> {
  await callAdmin<{ ok: boolean }>({ action: 'edit', id, ...values })
}

export async function deleteSubmission(id: string): Promise<void> {
  await callAdmin<{ ok: boolean }>({ action: 'delete', id })
}


export async function createHomework(input: {
  subject: string
  task: string
  due_date: string
}): Promise<AdminSubmission> {
  const result = await callAdmin<{ ok: boolean; item: AdminSubmission }>({
    action: 'create',
    ...input,
  })
  if (!result.item) throw new Error('Сервер не вернул созданное задание')
  return result.item
}
