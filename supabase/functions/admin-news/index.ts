import { getServiceClient, isIsoDate, json, corsHeaders } from '../_shared/http.ts'
import { sendClassPush } from '../_shared/web-push.ts'

function newsImageObjectPath(value: string): string | null {
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    if (!supabaseUrl) return null
    const base = new URL(supabaseUrl)
    const image = new URL(value)
    const prefix = '/storage/v1/object/public/news-images/'
    if (image.origin !== base.origin || !image.pathname.startsWith(prefix) || image.search || image.hash) {
      return null
    }
    const path = decodeURIComponent(image.pathname.slice(prefix.length))
    if (!/^(?:news\/[0-9a-f-]{36}|submissions\/[a-f0-9]{20}\/[0-9a-f-]{36})\.(?:jpg|png|webp|gif)$/i.test(path)) {
      return null
    }
    return path
  } catch {
    return null
  }
}

function isNewsImageUrl(value: string): boolean {
  return newsImageObjectPath(value) !== null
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
      author_name?: unknown
      news_date?: unknown
      type?: unknown
      title?: unknown
      body?: unknown
      link?: unknown
      image_url?: unknown
      is_pinned?: unknown
    }

    if (body.action === 'list') {
      const status = body.status === 'approved' ? 'approved' : body.status === 'pending' ? 'pending' : null
      if (!status) return json({ message: 'Неизвестный список новостей' }, 400)
      const { data, error } = await admin
        .from('news_submissions')
        .select('id, author_name, news_date, type, title, body, link, status, created_at, image_url, is_pinned')
        .eq('status', status)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: status === 'pending' })
        .limit(status === 'approved' ? 300 : 100)
      if (error) {
        console.error('Unable to load news queue', error.message)
        return json({ message: 'Не удалось загрузить список новостей' }, 500)
      }
      return json({ version: 2, status, items: data ?? [] })
    }

    if (body.action === 'remove-image') {
      const id = typeof body.id === 'string' ? body.id : ''
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ message: 'Неверный идентификатор новости' }, 400)

      const { data: current, error: readError } = await admin
        .from('news_submissions')
        .select('image_url')
        .eq('id', id)
        .maybeSingle()
      if (readError) {
        console.error('Unable to read news image before removal', readError.message)
        return json({ message: 'Не удалось получить фотографию новости' }, 500)
      }
      if (!current) return json({ message: 'Новость не найдена' }, 404)

      const { data: updated, error: updateError } = await admin
        .from('news_submissions')
        .update({ image_url: null })
        .eq('id', id)
        .select('id')
        .maybeSingle()
      if (updateError || !updated) {
        console.error('Unable to clear news image', updateError?.message)
        return json({ message: 'Не удалось убрать фотографию из новости' }, 500)
      }

      let storageCleanupFailed = false
      const objectPath = typeof current.image_url === 'string'
        ? newsImageObjectPath(current.image_url)
        : null
      if (objectPath) {
        const { error: removeError } = await admin.storage.from('news-images').remove([objectPath])
        if (removeError) {
          storageCleanupFailed = true
          console.error('News image was detached but could not be deleted from Storage', removeError.message)
        }
      }

      return json({ ok: true, storageCleanupFailed })
    }

    if (body.action === 'review') {
      const id = typeof body.id === 'string' ? body.id : ''
      const status = body.status
      if (!/^[0-9a-f-]{36}$/i.test(id) || (status !== 'approved' && status !== 'rejected')) {
        return json({ message: 'Неверные данные проверки' }, 400)
      }
      const { data, error } = await admin
        .from('news_submissions')
        .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: authData.user.id })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id, title')
        .maybeSingle()
      if (error) {
        console.error('Unable to review news', error.message)
        return json({ message: 'Не удалось сохранить решение' }, 500)
      }
      if (!data) return json({ message: 'Новость уже проверена или не найдена' }, 409)
      if (status === 'approved') {
        await sendClassPush(admin, {
          title: 'Новая информация для класса',
          body: data.title,
          url: '/news',
          tag: `news-${data.id}`,
        }, undefined, 'news')
      }
      return json({ ok: true })
    }

    if (body.action === 'pin') {
      const id = typeof body.id === 'string' ? body.id : ''
      const isPinned = body.is_pinned
      if (!/^[0-9a-f-]{36}$/i.test(id) || typeof isPinned !== 'boolean') {
        return json({ message: 'Неверные данные закрепления новости' }, 400)
      }

      const { data, error } = await admin
        .from('news_submissions')
        .update({ is_pinned: isPinned })
        .eq('id', id)
        .select('id')
        .maybeSingle()
      if (error) {
        console.error('Unable to update news pin', error.message)
        return json({ message: 'Не удалось изменить закрепление новости' }, 500)
      }
      if (!data) return json({ message: 'Новость не найдена' }, 404)
      return json({ ok: true, is_pinned: isPinned })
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

      const updates: Record<string, unknown> = {
        author_name: authorName,
        news_date: newsDate,
        type,
        title,
        body: content,
        link: link || null,
      }
      if (Object.prototype.hasOwnProperty.call(body, 'image_url')) {
        if (body.image_url === null || body.image_url === '') {
          updates.image_url = null
        } else if (
          typeof body.image_url !== 'string' ||
          body.image_url.length > 2048 ||
          !isNewsImageUrl(body.image_url)
        ) {
          return json({ message: 'Фотография должна быть загружена в хранилище новостей этого сайта' }, 400)
        } else {
          updates.image_url = body.image_url
        }
      }
      if (Object.prototype.hasOwnProperty.call(body, 'is_pinned')) {
        if (typeof body.is_pinned !== 'boolean') {
          return json({ message: 'Неверное значение закрепления новости' }, 400)
        }
        updates.is_pinned = body.is_pinned
      }

      const { data, error } = await admin
        .from('news_submissions')
        .update(updates)
        .eq('id', id)
        .select('id, status, title')
        .maybeSingle()
      if (error) {
        console.error('Unable to edit news', error.message)
        return json({ message: 'Не удалось сохранить изменения' }, 500)
      }
      if (!data) return json({ message: 'Новость не найдена' }, 404)
      if (data.status === 'approved') {
        await sendClassPush(admin, {
          title: 'Новость обновлена',
          body: data.title,
          url: '/news',
          tag: 'class-news',
        }, undefined, 'news')
      }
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
