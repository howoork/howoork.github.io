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
    select: 'id,author_name,subject,task,due_date',
    order: 'due_date.asc,created_at.asc',
    limit: '300',
  })
  const response = await fetch(`${SUPABASE_URL}/rest/v1/homework_submissions?${query}`, {
    headers: apiHeaders(),
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response, 'Не удалось загрузить задания учеников')
  return (await response.json()) as PublicSubmission[]
}

export async function submitHomework(input: {
  authorName: string
  subject: string
  task: string
  dueDate: string
  trackingToken: string
  website: string
}): Promise<{ id: string }> {
  if (!isSupabaseConfigured()) {
    throw new Error('Отправка пока не настроена. Администратору нужно подключить Supabase.')
  }

  const response = await fetch(`${SUPABASE_URL}/functions/v1/submit-homework`, {
    method: 'POST',
    headers: apiHeaders(),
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

export function hasAdminSession(): boolean {
  return readAdminSession() !== null
}

export function clearAdminSession(): void {
  if (typeof window !== 'undefined') localStorage.removeItem(ADMIN_SESSION_KEY)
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
  const refreshed = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + data.expires_in * 1000,
    token_type: data.token_type,
  }
  saveAdminSession(refreshed)
  return refreshed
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
  functionName: 'admin-homework' | 'admin-news',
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

/** Upload a file using the current administrator session to a Supabase Storage bucket. */
export async function uploadAdminStorageObject(bucket: string, path: string, file: File): Promise<string> {
  if (!isSupabaseConfigured()) throw new Error('Подключение Supabase не настроено')
  const session = await getValidAdminSession()
  const encodedPath = path.split('/').map((part) => encodeURIComponent(part)).join('/')
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': file.type,
    },
    body: file,
  })
  if (!response.ok) throw await readError(response, 'Не удалось загрузить изображение')
  return `${SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`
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
