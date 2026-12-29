import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL')
  if (!url) throw new Error('Supabase URL is not configured')

  let key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!key) {
    try {
      const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>
      key = keys.default ?? null
    } catch {
      key = null
    }
  }
  if (!key) throw new Error('Supabase server key is not configured')

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = (await request.json()) as {
      action?: unknown
      enabled?: unknown
    }
    const admin = getServiceClient()

    if (body.action === 'get') {
      const { data, error } = await admin
        .from('site_feature_settings')
        .select('enabled, updated_at')
        .eq('setting_key', 'winter_mode')
        .maybeSingle()

      if (error) {
        console.error('Unable to load site feature settings', error.message)
        return json({ message: 'Не удалось загрузить настройки оформления' }, 500)
      }

      return json({
        enabled: data?.enabled ?? true,
        updated_at: data?.updated_at ?? null,
      })
    }

    if (body.action !== 'set-winter-mode') {
      return json({ message: 'Неизвестное действие' }, 400)
    }

    if (typeof body.enabled !== 'boolean') {
      return json({ message: 'Неверное значение настройки' }, 400)
    }

    const authorization = request.headers.get('Authorization') ?? ''
    const accessToken = authorization.toLowerCase().startsWith('bearer ')
      ? authorization.slice(7).trim()
      : ''
    if (!accessToken) return json({ message: 'Требуется вход администратора' }, 401)

    const { data: authData, error: authError } = await admin.auth.getUser(accessToken)
    if (authError || !authData.user) {
      return json({ message: 'Сессия недействительна. Войдите снова.' }, 401)
    }

    const { data: adminRow, error: adminError } = await admin
      .from('homework_admins')
      .select('user_id')
      .eq('user_id', authData.user.id)
      .maybeSingle()

    if (adminError || !adminRow) {
      return json({ message: 'У вас нет прав администратора' }, 403)
    }

    const { data, error } = await admin
      .from('site_feature_settings')
      .upsert({
        setting_key: 'winter_mode',
        enabled: body.enabled,
        updated_at: new Date().toISOString(),
        updated_by: authData.user.id,
      }, { onConflict: 'setting_key' })
      .select('enabled, updated_at')
      .single()

    if (error || !data) {
      console.error('Unable to save winter mode setting', error?.message)
      return json({ message: 'Не удалось сохранить новогодний режим' }, 500)
    }

    return json({
      enabled: data.enabled,
      updated_at: data.updated_at,
    })
  } catch (error) {
    console.error('site-settings failed', error instanceof Error ? error.message : error)
    return json({ message: 'Настройки сайта временно недоступны' }, 500)
  }
})
