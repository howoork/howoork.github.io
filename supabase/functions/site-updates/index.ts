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
      title?: unknown
      description?: unknown
      id?: unknown
    }

    const admin = getServiceClient()

    if (body.action === 'list') {
      const { data, error } = await admin
        .from('site_updates')
        .select('id, title, description, created_at')
        .order('created_at', { ascending: false })
        .limit(100)

      if (error) {
        console.error('Unable to load site updates', error.message)
        return json({ message: 'Не удалось загрузить историю обновлений' }, 500)
      }
      return json({ items: data ?? [] })
    }

    if (body.action !== 'create' && body.action !== 'delete') {
      return json({ message: 'Неизвестное действие' }, 400)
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

    if (body.action === 'create') {
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      const description = typeof body.description === 'string' ? body.description.trim() : ''

      if (!title || title.length > 120) {
        return json({ message: 'Заголовок должен содержать от 1 до 120 символов' }, 400)
      }
      if (!description || description.length > 1200) {
        return json({ message: 'Описание должно содержать от 1 до 1200 символов' }, 400)
      }

      const { data, error } = await admin
        .from('site_updates')
        .insert({ title, description, created_by: authData.user.id })
        .select('id, title, description, created_at')
        .single()

      if (error || !data) {
        console.error('Unable to create site update', error?.message)
        return json({ message: 'Не удалось опубликовать обновление' }, 500)
      }
      return json({ item: data })
    }

    const id = typeof body.id === 'string' ? body.id : ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return json({ message: 'Неверный идентификатор обновления' }, 400)
    }

    const { data, error } = await admin
      .from('site_updates')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle()

    if (error) {
      console.error('Unable to delete site update', error.message)
      return json({ message: 'Не удалось удалить обновление' }, 500)
    }
    if (!data) return json({ message: 'Обновление не найдено' }, 404)

    return json({ ok: true })
  } catch (error) {
    console.error('site-updates failed', error instanceof Error ? error.message : error)
    return json({ message: 'История обновлений временно недоступна' }, 500)
  }
})
