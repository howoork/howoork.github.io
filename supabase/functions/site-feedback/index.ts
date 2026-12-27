import { corsHeaders, getServiceClient, json, sha256 } from '../_shared/http.ts'
import { sendClassPush } from '../_shared/web-push.ts'

type FeedbackStatus = 'new' | 'resolved'

async function isAdministrator(request: Request, admin: ReturnType<typeof getServiceClient>): Promise<boolean> {
  const authorization = request.headers.get('Authorization') ?? ''
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim()
  if (!accessToken || accessToken === authorization) return false

  const { data: authData, error: authError } = await admin.auth.getUser(accessToken)
  if (authError || !authData.user) return false

  const { data: adminRow, error: adminError } = await admin
    .from('homework_admins')
    .select('user_id')
    .eq('user_id', authData.user.id)
    .maybeSingle()

  return !adminError && Boolean(adminRow)
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = await request.json() as {
      action?: unknown
      category?: unknown
      message?: unknown
      page_path?: unknown
      website?: unknown
      id?: unknown
      status?: unknown
    }

    const admin = getServiceClient()

    if (body.action === 'submit') {
      // A quiet honeypot helps discard simple automated form submissions.
      if (typeof body.website === 'string' && body.website.trim()) {
        return json({ ok: true })
      }

      const category = body.category
      const message = typeof body.message === 'string' ? body.message.trim() : ''
      const rawPath = typeof body.page_path === 'string' ? body.page_path : '/'
      const pagePath = rawPath.startsWith('/')
        ? rawPath.replace(/[\u0000-\u001f]/g, '').slice(0, 250) || '/'
        : '/'

      if (category !== 'bug' && category !== 'idea' && category !== 'other') {
        return json({ message: 'Выбери тип сообщения' }, 400)
      }
      if (message.length < 10 || message.length > 2000) {
        return json({ message: 'Описание должно содержать от 10 до 2000 символов' }, 400)
      }

      // Supabase's gateway supplies the client IP in a forwarded header.
      // Only a SHA-256 digest is retained, and old rate-limit records expire.
      const forwardedIp = request.headers.get('cf-connecting-ip')
        ?? request.headers.get('x-real-ip')
        ?? request.headers.get('x-forwarded-for')?.split(',')[0]
        ?? ''
      const normalizedIp = forwardedIp.trim().slice(0, 128)
      if (normalizedIp) {
        const ipHash = await sha256(normalizedIp)
        const { data: allowed, error: limitError } = await admin.rpc(
          'consume_site_feedback_limit',
          { p_ip_hash: ipHash },
        )
        if (limitError) {
          console.error('Unable to check site feedback rate limit', limitError.message)
          return json({ message: 'Не удалось отправить сообщение. Попробуй позже.' }, 503)
        }
        if (allowed !== true) {
          return json({ message: 'Слишком много сообщений. Попробуй отправить ещё раз через 30 минут.' }, 429)
        }
      }

      const { data, error } = await admin
        .from('site_feedback')
        .insert({ category, message, page_path: pagePath })
        .select('id')
        .single()

      if (error || !data) {
        console.error('Unable to save site feedback', error?.message)
        return json({ message: 'Не удалось сохранить сообщение. Попробуй ещё раз.' }, 500)
      }

      try {
        const categoryLabel = category === 'bug'
          ? 'Ошибка на сайте'
          : category === 'idea'
            ? 'Предложение по улучшению'
            : 'Сообщение с сайта'
        await sendClassPush(admin, {
          title: category === 'bug' ? 'Новая ошибка на сайте' : 'Новое сообщение с сайта',
          body: `${categoryLabel}: ${message}`.slice(0, 180),
          url: '/admin',
          tag: `site-feedback-${data.id}`,
        }, undefined, 'moderation')
      } catch (pushError) {
        // The feedback report is already saved; a push failure must not make
        // the visitor submit the same report again.
        console.error('Unable to send site feedback push', pushError instanceof Error ? pushError.message : pushError)
      }

      return json({ ok: true, id: data.id })
    }

    if (body.action !== 'list' && body.action !== 'status' && body.action !== 'delete') {
      return json({ message: 'Неизвестное действие' }, 400)
    }

    if (!await isAdministrator(request, admin)) {
      return json({ message: 'Требуется вход администратора' }, 403)
    }

    if (body.action === 'list') {
      const { data, error } = await admin
        .from('site_feedback')
        .select('id, category, message, page_path, status, created_at, resolved_at')
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) {
        console.error('Unable to load site feedback', error.message)
        return json({ message: 'Не удалось загрузить сообщения об ошибках' }, 500)
      }
      return json({ items: data ?? [] })
    }

    const id = typeof body.id === 'string' ? body.id : ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return json({ message: 'Неверный идентификатор сообщения' }, 400)
    }

    if (body.action === 'status') {
      const status = body.status
      if (status !== 'new' && status !== 'resolved') {
        return json({ message: 'Неизвестный статус сообщения' }, 400)
      }
      const { data, error } = await admin
        .from('site_feedback')
        .update({
          status: status as FeedbackStatus,
          resolved_at: status === 'resolved' ? new Date().toISOString() : null,
        })
        .eq('id', id)
        .select('id')
        .maybeSingle()
      if (error) {
        console.error('Unable to update site feedback status', error.message)
        return json({ message: 'Не удалось изменить статус сообщения' }, 500)
      }
      if (!data) return json({ message: 'Сообщение не найдено' }, 404)
      return json({ ok: true })
    }

    const { data, error } = await admin
      .from('site_feedback')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle()
    if (error) {
      console.error('Unable to delete site feedback', error.message)
      return json({ message: 'Не удалось удалить сообщение' }, 500)
    }
    if (!data) return json({ message: 'Сообщение не найдено' }, 404)
    return json({ ok: true })
  } catch (error) {
    console.error('site-feedback failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис обратной связи временно недоступен' }, 500)
  }
})
