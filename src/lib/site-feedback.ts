import { getAdminAccessToken, isSupabaseConfigured } from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''

export type SiteFeedbackCategory = 'bug' | 'idea' | 'other'
export type SiteFeedbackStatus = 'new' | 'resolved'

export type SiteFeedback = {
  id: string
  category: SiteFeedbackCategory
  message: string
  page_path: string
  status: SiteFeedbackStatus
  created_at: string
  resolved_at: string | null
}

async function request<T>(body: Record<string, unknown>, accessToken = SUPABASE_ANON_KEY): Promise<T> {
  if (!isSupabaseConfigured() || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Сервис обратной связи пока не настроен.')
  }

  const response = await fetch(\`\${SUPABASE_URL}/functions/v1/site-feedback\`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: \`Bearer \${accessToken}\`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  })

  if (!response.ok) {
    try {
      const result = await response.json() as { message?: string; error?: string }
      throw new Error(result.message || result.error || 'Не удалось выполнить запрос.')
    } catch (error) {
      if (error instanceof Error && error.message !== 'Unexpected end of JSON input') throw error
      throw new Error('Не удалось выполнить запрос.')
    }
  }

  return await response.json() as T
}

export async function submitSiteFeedback(input: {
  category: SiteFeedbackCategory
  message: string
  pagePath: string
  website: string
}): Promise<void> {
  await request<{ ok: boolean }>({
    action: 'submit',
    category: input.category,
    message: input.message,
    page_path: input.pagePath,
    website: input.website,
  })
}

export async function getAdminSiteFeedback(): Promise<SiteFeedback[]> {
  const token = await getAdminAccessToken()
  const result = await request<{ items?: SiteFeedback[] }>({ action: 'list' }, token)
  if (!Array.isArray(result.items)) throw new Error('Сервер вернул неверный список сообщений.')
  return result.items
}

export async function setSiteFeedbackStatus(
  id: string,
  status: SiteFeedbackStatus,
): Promise<void> {
  const token = await getAdminAccessToken()
  await request<{ ok: boolean }>({ action: 'status', id, status }, token)
}

export async function deleteSiteFeedback(id: string): Promise<void> {
  const token = await getAdminAccessToken()
  await request<{ ok: boolean }>({ action: 'delete', id }, token)
}
