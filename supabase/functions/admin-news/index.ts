import { getServiceClient, isIsoDate, json, corsHeaders } from '../_shared/http.ts'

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
      news_date?: unknown
      type?: unknown
      title?: unknown
      body?: unknown
      link?: unknown
    }

    if (body.action === 'list') {
      const status = body.status === 'approved' ? 'approved' : body.status === 'pending' ? 'pending' : null
      if (!status) return json({ message: 'Неизвестный список новостей' }, 400)
      const { data, error } = await admin
        .from('news_submissions')
<<<<<<< HEAD
        .select('id, author_name, news_date, type, title, body, link, status, created_at')
        .eq('status', status)
=======
        .select('id, author_name, news_date, type, title, body, link, status, created_at, image_url, is_pinned')
        .eq('status', status)
        .order('is_pinned', { ascending: false })
>>>>>>> parent of e495a8d (up)
        .order('created_at', { ascending: status === 'pending' })
        .limit(status === 'approved' ? 300 : 100)
      if (error) {
        console.error('Unable to load news queue', error.message)
        return json({ message: 'Не удалось загрузить список новостей' }, 500)
      }
<<<<<<< HEAD
      return json({ version: 1, status, items: data ?? [] })
=======
      return json({ version: 2, status, items: data ?? [] })
>>>>>>> parent of e495a8d (up)
    }

    if (body.action === 'review') {
      const id = typeof body.id === 'string' ? body.id : ''
      const status = body.status
      if (!/^[0-9a-f-]{36}$/i.test(id) || (status !== 'approved' && status !== 'rejected')) {
        return json({ message: 'Неверные данные проверки' }, 400)
      }
<<<<<<< HEAD
      const { data, error } = await admin
        .from('news_submissions')
        .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: authData.user.id })
=======
      if (imageUrl && !isAllowedNewsImageUrl(imageUrl)) {
        return json({ message: 'Изображение должно быть загружено в хранилище новостей сайта' }, 400)
      }
      const { data, error } = await admin
        .from('news_submissions')
        .update({
          status,
          image_url: imageUrl || null,
          is_pinned: status === 'approved' && isPinned,
          reviewed_at: new Date().toISOString(),
          reviewed_by: authData.user.id,
        })
>>>>>>> parent of e495a8d (up)
        .eq('id', id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()
      if (error) {
        console.error('Unable to review news', error.message)
        return json({ message: 'Не удалось сохранить решение' }, 500)
      }
      if (!data) return json({ message: 'Новость уже проверена или не найдена' }, 409)
      return json({ ok: true })
    }

<<<<<<< HEAD
=======
    if (body.action === 'pin') {
      const id = typeof body.id === 'string' ? body.id : ''
      if (!/^[0-9a-f-]{36}$/i.test(id) || typeof body.is_pinned !== 'boolean') {
        return json({ message: 'Неверные данные закрепления новости' }, 400)
      }
      const { data, error } = await admin
        .from('news_submissions')
        .update({ is_pinned: body.is_pinned })
        .eq('id', id)
        .eq('status', 'approved')
        .select('id')
        .maybeSingle()
      if (error) {
        console.error('Unable to pin news', error.message)
        return json({ message: 'Не удалось изменить закрепление новости' }, 500)
      }
      if (!data) return json({ message: 'Опубликованная новость не найдена' }, 404)
      return json({ ok: true })
    }

>>>>>>> parent of e495a8d (up)
    if (body.action === 'edit') {
      const id = typeof body.id === 'string' ? body.id : ''
      const authorName = typeof body.author_name === 'string' ? body.author_name.trim() : ''
      const newsDate = typeof body.news_date === 'string' ? body.news_date : ''
      const type = typeof body.type === 'string' ? body.type.trim() : ''
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      const content = typeof body.body === 'string' ? body.body.trim() : ''
      const link = typeof body.link === 'string' ? body.link.trim() : ''
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ message: 'Неверный идентификатор новости' }, 400)
      if (!authorName || authorName.length > 60) return json({ message: 'Имя должно содержать от 1 до 60 символов' }, 400)
      if (!isIsoDate(newsDate)) return json({ message: 'Неверная дата новости' }, 400)
      if (!type || type.length > 50) return json({ message: 'Проверь тип новости' }, 400)
      if (!title || title.length > 140) return json({ message: 'Заголовок должен содержать от 1 до 140 символов' }, 400)
      if (!content || content.length > 5000) return json({ message: 'Текст новости должен содержать от 1 до 5000 символов' }, 400)
      if (link.length > 500) return json({ message: 'Ссылка слишком длинная' }, 400)
      if (link) {
        try {
          const parsed = new URL(link)
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('unsupported protocol')
        } catch {
          return json({ message: 'Ссылка должна начинаться с http:// или https://' }, 400)
        }
      }

<<<<<<< HEAD
=======
      const update: Record<string, unknown> = {
        author_name: authorName,
        news_date: newsDate,
        type,
        title,
        body: content,
        link: link || null,
      }
      if (Object.prototype.hasOwnProperty.call(body, 'image_url')) {
        const imageUrl = typeof body.image_url === 'string' ? body.image_url.trim() : ''
        if (imageUrl && !isAllowedNewsImageUrl(imageUrl)) {
          return json({ message: 'Изображение должно быть загружено в хранилище новостей сайта' }, 400)
        }
        update.image_url = imageUrl || null
      }

>>>>>>> parent of e495a8d (up)
      const { data, error } = await admin
        .from('news_submissions')
        .update({ author_name: authorName, news_date: newsDate, type, title, body: content, link: link || null })
        .eq('id', id)
        .select('id')
        .maybeSingle()
      if (error) {
        console.error('Unable to edit news', error.message)
        return json({ message: 'Не удалось сохранить изменения' }, 500)
      }
      if (!data) return json({ message: 'Новость не найдена' }, 404)
      return json({ ok: true })
    }

    if (body.action === 'delete') {
      const id = typeof body.id === 'string' ? body.id : ''
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ message: 'Неверный идентификатор новости' }, 400)
      const { data, error } = await admin
        .from('news_submissions')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle()
      if (error) {
        console.error('Unable to delete news', error.message)
        return json({ message: 'Не удалось удалить новость' }, 500)
      }
      if (!data) return json({ message: 'Новость не найдена' }, 404)
      return json({ ok: true })
    }

    return json({ message: 'Неизвестное действие' }, 400)
  } catch (error) {
    console.error('admin-news failed', error instanceof Error ? error.message : error)
    return json({ message: 'Панель модерации новостей временно недоступна' }, 500)
  }
})
