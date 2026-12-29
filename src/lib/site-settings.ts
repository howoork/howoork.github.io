import { getAdminAccessToken, isSupabaseConfigured } from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''

export type SiteFeatureSettings = {
  winterModeEnabled: boolean
  updatedAt: string | null
}

const DEFAULT_SETTINGS: SiteFeatureSettings = {
  winterModeEnabled: true,
  updatedAt: null,
}

function headers(accessToken?: string): HeadersInit {
  const result: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  }
  if (accessToken) result.Authorization = `Bearer ${accessToken}`
  return result
}

async function readError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = (await response.json()) as { message?: string; error?: string }
    return new Error(body.message || body.error || fallback)
  } catch {
    return new Error(fallback)
  }
}

async function request<T>(body: Record<string, unknown>, accessToken?: string): Promise<T> {
  if (!isSupabaseConfigured()) throw new Error('Подключение Supabase не настроено.')
  const response = await fetch(`${SUPABASE_URL}/functions/v1/site-settings`, {
    method: 'POST',
    headers: headers(accessToken),
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response, 'Не удалось загрузить настройки сайта.')
  return await response.json() as T
}

export async function getSiteFeatureSettings(): Promise<SiteFeatureSettings> {
  const result = await request<{ enabled?: boolean; updated_at?: string | null }>({ action: 'get' })
  return {
    winterModeEnabled: result.enabled !== false,
    updatedAt: result.updated_at ?? null,
  }
}

export async function setWinterModeEnabled(enabled: boolean): Promise<SiteFeatureSettings> {
  const token = await getAdminAccessToken()
  const result = await request<{ enabled?: boolean; updated_at?: string | null }>(
    { action: 'set-winter-mode', enabled },
    token,
  )
  return {
    winterModeEnabled: result.enabled === true,
    updatedAt: result.updated_at ?? null,
  }
}

export const SITE_WINTER_MODE_CHANGED_EVENT = 'howork-site-winter-mode-changed'

export function announceWinterModeChange(enabled: boolean): void {
  window.dispatchEvent(new CustomEvent(SITE_WINTER_MODE_CHANGED_EVENT, { detail: { enabled } }))
}

