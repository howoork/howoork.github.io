import { getServiceClient, json, corsHeaders } from '../_shared/http.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const authorization = request.headers.get('Authorization') ?? ''
    const accessToken = authorization.replace(/^Bearer\s+/i, '').trim()
    if (!accessToken || accessToken === authorization) return json({ message: 'Требуется вход администратора' }, 401)

    const admin = getServiceClient()
    const { data: authData, error: authError } = await admin.auth.getUser(accessToken)
    if (authError || !authData.user) return json({ message: 'Сессия недействительна. Войдите снова.' }, 401)

    const { data: adminRow, error: adminError } = await admin
      .from('homework_admins')
      .select('user_id')
      .eq('user_id', authData.user.id)
      .maybeSingle()
    if (adminError || !adminRow) return json({ message: 'У вас нет прав администратора' }, 403)

    const body = (await request.json()) as { action?: unknown; id?: unknown; status?: unknown }
    if (body.action === 'list') {
      const { data, error } = await admin
        .from('homework_submissions')
        .select('id, author_name, subject, task, due_date, status, created_at')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(100)
      if (error) {
        console.error('Unable to load moderation queue', error.message)
        return json({ message: 'Не удалось загрузить очередь проверки' }, 500)
      }
      return json({ items: data ?? [] })
    }

    if (body.action === 'review') {
      const id = typeof body.id === 'string' ? body.id : ''
      const status = body.status
      if (!/^[0-9a-f-]{36}$/i.test(id) || (status !== 'approved' && status !== 'rejected')) {
        return json({ message: 'Неверные данные проверки' }, 400)
      }

      const { data, error } = await admin
        .from('homework_submissions')
        .update({
          status,
          reviewed_at: new Date().toISOString(),
          reviewed_by: authData.user.id,
        })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()

      if (error) {
        console.error('Unable to update submission', error.message)
        return json({ message: 'Не удалось сохранить решение' }, 500)
      }
      if (!data) return json({ message: 'Задание уже проверено или не найдено' }, 409)
      return json({ ok: true })
    }

    return json({ message: 'Неизвестное действие' }, 400)
  } catch (error) {
    console.error('admin-homework failed', error instanceof Error ? error.message : error)
    return json({ message: 'Панель модерации временно недоступна' }, 500)
  }
})
