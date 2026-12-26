import { getServiceClient, isIsoDate, json, corsHeaders, sha256 } from '../_shared/http.ts'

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

    const body = (await request.json()) as {
      action?: unknown
      id?: unknown
      status?: unknown
      author_name?: unknown
      subject?: unknown
      task?: unknown
      due_date?: unknown
    }
    if (body.action === 'create') {
      const subject = typeof body.subject === 'string' ? body.subject.trim() : ''
      const task = typeof body.task === 'string' ? body.task.trim() : ''
      const dueDate = typeof body.due_date === 'string' ? body.due_date : ''

      if (!subject || subject.length > 60) return json({ message: 'Предмет должен содержать от 1 до 60 символов' }, 400)
      if (!task || task.length > 2000) return json({ message: 'Задание должно содержать от 1 до 2000 символов' }, 400)
      if (!isIsoDate(dueDate)) return json({ message: 'Неверная дата выполнения' }, 400)

      const { data: profile, error: profileError } = await admin
        .from('user_profiles')
        .select('display_name')
        .eq('id', authData.user.id)
        .maybeSingle()
      if (profileError || !profile?.display_name) {
        console.error('Unable to load homework author profile', profileError?.message)
        return json({ message: 'Не удалось загрузить профиль автора' }, 400)
      }

      const trackingTokenHash = await sha256(`${crypto.randomUUID()}:${crypto.randomUUID()}`)
      const { data, error } = await admin
        .from('homework_submissions')
        .insert({
          author_name: profile.display_name,
          user_id: authData.user.id,
          subject,
          task,
          due_date: dueDate,
          tracking_token_hash: trackingTokenHash,
          status: 'approved',
          reviewed_at: new Date().toISOString(),
          reviewed_by: authData.user.id,
        })
        .select('id, author_name, subject, task, due_date, status, created_at, user_id')
        .single()

      if (error || !data) {
        console.error('Unable to create administrator homework', error?.message)
        return json({ message: 'Не удалось добавить домашнее задание' }, 500)
      }
      return json({ ok: true, item: data }, 201)
    }

    if (body.action === 'list') {
      const status = body.status === 'approved' ? 'approved' : body.status === 'pending' ? 'pending' : null
      if (!status) return json({ message: 'Неизвестный список заданий' }, 400)
      const { data, error } = await admin
        .from('homework_submissions')
        .select('id, author_name, subject, task, due_date, status, created_at')
        .eq('status', status)
        .order('created_at', { ascending: true })
        .limit(status === 'approved' ? 300 : 100)
      if (error) {
        console.error('Unable to load moderation queue', error.message)
        return json({ message: 'Не удалось загрузить очередь проверки' }, 500)
      }
      return json({ version: 2, status, count: data?.length ?? 0, items: data ?? [] })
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

    if (body.action === 'edit') {
      const id = typeof body.id === 'string' ? body.id : ''
      const authorName = typeof body.author_name === 'string' ? body.author_name.trim() : ''
      const subject = typeof body.subject === 'string' ? body.subject.trim() : ''
      const task = typeof body.task === 'string' ? body.task.trim() : ''
      const dueDate = typeof body.due_date === 'string' ? body.due_date : ''

      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ message: 'Неверный идентификатор задания' }, 400)
      if (!authorName || authorName.length > 60) return json({ message: 'Имя должно содержать от 1 до 60 символов' }, 400)
      if (!subject || subject.length > 60) return json({ message: 'Предмет должен содержать от 1 до 60 символов' }, 400)
      if (!task || task.length > 2000) return json({ message: 'Задание должно содержать от 1 до 2000 символов' }, 400)
      if (!isIsoDate(dueDate)) return json({ message: 'Неверная дата выполнения' }, 400)

      const { data, error } = await admin
        .from('homework_submissions')
        .update({ author_name: authorName, subject, task, due_date: dueDate })
        .eq('id', id)
        .select('id')
        .maybeSingle()

      if (error) {
        console.error('Unable to edit homework submission', error.message)
        return json({ message: 'Не удалось сохранить изменения' }, 500)
      }
      if (!data) return json({ message: 'Задание не найдено' }, 404)
      return json({ ok: true })
    }

    if (body.action === 'delete') {
      const id = typeof body.id === 'string' ? body.id : ''
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ message: 'Неверный идентификатор задания' }, 400)

      const { data, error } = await admin
        .from('homework_submissions')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle()

      if (error) {
        console.error('Unable to delete homework submission', error.message)
        return json({ message: 'Не удалось удалить задание' }, 500)
      }
      if (!data) return json({ message: 'Задание не найдено' }, 404)
      return json({ ok: true })
    }

    return json({ message: 'Неизвестное действие' }, 400)
  } catch (error) {
    console.error('admin-homework failed', error instanceof Error ? error.message : error)
    return json({ message: 'Панель модерации временно недоступна' }, 500)
  }
})
