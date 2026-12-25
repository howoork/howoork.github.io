import { callAdminEndpoint, isSupabaseConfigured } from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''

export type SiteUpdate = {
  id: string
  title: string
  description: string
  created_at: string
}

function headers(): HeadersInit {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  }
}

async function readError(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as { message?: string; error?: string }
    return new Error(body.message || body.error || 'История обновлений временно недоступна')
  } catch {
    return new Error('История обновлений временно недоступна')
  }
}

export async function getSiteUpdates(): Promise<SiteUpdate[]> {
  if (!isSupabaseConfigured()) return []

  const response = await fetch(`${SUPABASE_URL}/functions/v1/site-updates`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ action: 'list' }),
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response)

  const result = (await response.json()) as { items?: SiteUpdate[] }
  return Array.isArray(result.items) ? result.items : []
}

export async function createSiteUpdate(title: string, description: string): Promise<SiteUpdate> {
  const result = await callAdminEndpoint<{ item: SiteUpdate }>('site-updates', {
    action: 'create',
    title,
    description,
  })
  return result.item
}

export async function deleteSiteUpdate(id: string): Promise<void> {
  await callAdminEndpoint('site-updates', { action: 'delete', id })
}
