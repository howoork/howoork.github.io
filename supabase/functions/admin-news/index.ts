import { getServiceClient, isIsoDate, json, corsHeaders } from '../_shared/http.ts'

function isAllowedNewsImageUrl(value: string): boolean {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  if (!supabaseUrl) return false
  try {
    const parsed = new URL(value)
    const base = new URL(supabaseUrl)
    return parsed.origin === base.origin && parsed.pathname.startsWith('/storage/v1/object/public/news-images/')
  } catch {
    return false
  }
}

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
      is_pinned?: unknown
      image_url?: unknown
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
      const queryLimit = status === 'approved' ? 300 : 100
      const withExtras = await admin
        .from('news_submissions')
        .select('id, author_name, news_date, type, title, body, link, status, created_at, image_url, is_pinned')
        .eq('status', status)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: status === 'pending' })
        .limit(queryLimit)

      if (!withExtras.error) {
        return json({
          version: 2,
          status,
          newsFeaturesAvailable: true,
          items: withExtras.data ?? [],
        })
      }

      // Keep moderation usable if the database migration for image_url/is_pinned
      // has not been applied yet. Old news fields are still sufficient to render
      // and moderate submissions.
      console.warn('News image/pin columns unavailable; using legacy queue:', withExtras.error.message)
      const legacy = await admin
        .from('news_submissions')
        .select('id, author_name, news_date, type, title, body, link, status, created_at')
        .eq('status', status)
        .order('created_at', { ascending: status === 'pending' })
        .limit(queryLimit)
      if (legacy.error) {
        console.error('Unable to load news queue', legacy.error.message)
        return json({ message: 'Не удалось загрузить список новостей' }, 500)
      }
      return json({
        version: 2,
        status,
        newsFeaturesAvailable: false,
        items: (legacy.data ?? []).map((item) => ({ ...item, image_url: null, is_pinned: false })),
      })
    }

    if (body.action === 'review') {
      const id = typeof body.id === 'string' ? body.id : ''
      const status = body.status
      const isPinned = body.is_pinned === true
      const imageUrl = typeof body.image_url === 'string' ? body.image_url.trim() : ''
      if (!/^[0-9a-f-]{36}$/i.test(id) || (status !== 'approved' && status !== 'rejected')) {
        return json({ message: 'Неверные данные проверки' }, 400)
      }
      if (imageUrl && !isAllowedNewsImageUrl(imageUrl)) {
        return json({ message: 'Изображение должно быть загружено в хранилище новостей сайта' }, 400)
      }
      const reviewValues = {
        status,
        image_url: imageUrl || null,
        is_pinned: status === 'approved' && isPinned,
        reviewed_at: new Date().toISOString(),
        reviewed_by: authData.user.id,
      }
      let reviewed = await admin
        .from('news_submissions')
        .update(reviewValues)
        .eq('id', id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()

      if (reviewed.error && !imageUrl && !isPinned) {
        // Legacy-schema fallback: approval/rejection must continue to work even
        // before optional image/pin columns have been added.
        reviewed = await admin
          .from('news_submissions')
          .update({
            status,
            reviewed_at: reviewValues.reviewed_at,
            reviewed_by: reviewValues.reviewed_by,
          })
          .eq('id', id)
          .eq('status', 'pending')
          .select('id')
          .maybeSingle()
      }
      const { data, error } = reviewed
      if (error) {
        console.error('Unable to review news', error.message)
        return json({ message: imageUrl || isPinned
          ? 'Сначала примени миграцию изображений и закрепления новостей в Supabase.'
          : 'Не удалось сохранить решение' }, 500)
      }
      if (!data) return json({ message: 'Новость уже проверена или не найдена' }, 409)
      return json({ ok: true })
    }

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
        return json({ message: 'Не удалось изменить закрепление. Проверь, что миграция новостей применена в Supabase.' }, 500)
      }
      if (!data) return json({ message: 'Опубликованная новость не найдена' }, 404)
      return json({ ok: true })
    }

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

      const update: Record<string, unknown> = {
        author_name: authorName,
        news_date: newsDate,
        type,
        title,
        body: content,
        link: link || null,
      }
      let imageUrl = ''
      if (Object.prototype.hasOwnProperty.call(body, 'image_url')) {
        imageUrl = typeof body.image_url === 'string' ? body.image_url.trim() : ''
        if (imageUrl && !isAllowedNewsImageUrl(imageUrl)) {
          return json({ message: 'Изображение должно быть загружено в хранилище новостей сайта' }, 400)
        }
        update.image_url = imageUrl || null
      }

      let edited = await admin
        .from('news_submissions')
        .update(update)
        .eq('id', id)
        .select('id')
        .maybeSingle()

      if (edited.error && !imageUrl && Object.prototype.hasOwnProperty.call(update, 'image_url')) {
        // Legacy-schema fallback for text-only edits.
        const legacyUpdate = {
          author_name: update.author_name,
          news_date: update.news_date,
          type: update.type,
          title: update.title,
          body: update.body,
          link: update.link,
        }
        edited = await admin
          .from('news_submissions')
          .update(legacyUpdate)
          .eq('id', id)
          .select('id')
          .maybeSingle()
      }
      const { data, error } = edited
      if (error) {
        console.error('Unable to edit news', error.message)
        return json({ message: imageUrl
          ? 'Сначала примени миграцию изображений новостей в Supabase.'
          : 'Не удалось сохранить изменения' }, 500)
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
