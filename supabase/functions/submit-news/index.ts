import { getServerKey, getServiceClient, isIsoDate, json, sha256, corsHeaders } from '../_shared/http.ts'
import { sendClassPush } from '../_shared/web-push.ts'

function imageExtension(contentType: unknown): string | null {
  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  }
  return typeof contentType === 'string' ? extensions[contentType] ?? null : null
}

function submissionImagePath(value: string, tokenHash: string): string | null {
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
    const expectedFolder = `submissions/${tokenHash.slice(0, 20)}/`
    if (!path.startsWith(expectedFolder)) return null
    const fileName = path.slice(expectedFolder.length)
    if (!/^[0-9a-f-]{36}\.(?:jpg|png|webp|gif)$/i.test(fileName)) return null
    return path
  } catch {
    return null
  }
}

function cleanOptionalLink(value: unknown): string | null | false {
  if (typeof value !== 'string' || !value.trim()) return null
  const link = value.trim()
  if (link.length > 500) return false
  try {
    const parsed = new URL(link)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    return parsed.toString()
  } catch {
    return false
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = (await request.json()) as {
      authorName?: unknown
      isAnonymous?: unknown
      newsDate?: unknown
      type?: unknown
      title?: unknown
      body?: unknown
      link?: unknown
      trackingToken?: unknown
      website?: unknown
      action?: unknown
      imageType?: unknown
      imageSize?: unknown
      imageUrl?: unknown
    }

    if (typeof body.website === 'string' && body.website.trim()) {
      return json({ id: crypto.randomUUID() }, 201)
    }

    const isAnonymous = body.isAnonymous === true
    const authorName = isAnonymous ? 'Анонимно' : typeof body.authorName === 'string' ? body.authorName.trim() : ''
    const newsDate = typeof body.newsDate === 'string' ? body.newsDate : ''
    const type = typeof body.type === 'string' ? body.type.trim() : ''
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const content = typeof body.body === 'string' ? body.body.trim() : ''
    const trackingToken = typeof body.trackingToken === 'string' ? body.trackingToken : ''
    const action = typeof body.action === 'string' ? body.action : 'submit'
    const imageUrl = typeof body.imageUrl === 'string' && body.imageUrl.trim() ? body.imageUrl.trim() : null
    const link = cleanOptionalLink(body.link)

    if (!authorName || authorName.length > 60) return json({ message: 'Имя должно содержать от 1 до 60 символов' }, 400)
    if (!isIsoDate(newsDate)) return json({ message: 'Укажи корректную дату новости' }, 400)
    if (!type || type.length > 50) return json({ message: 'Укажи тип новости (до 50 символов)' }, 400)
    if (!title || title.length > 140) return json({ message: 'Заголовок должен содержать от 1 до 140 символов' }, 400)
    if (!content || content.length > 5000) return json({ message: 'Текст новости должен содержать от 1 до 5000 символов' }, 400)
    if (link === false) return json({ message: 'Ссылка должна быть корректным адресом http или https (до 500 символов)' }, 400)
    if (!/^[a-f0-9]{64}$/i.test(trackingToken)) return json({ message: 'Неверный ключ отслеживания' }, 400)
    if (action !== 'submit' && action !== 'create-image-upload') {
      return json({ message: 'Неизвестное действие отправки новости' }, 400)
    }

    const admin = getServiceClient()
    let userId: string | null = null
    let resolvedAuthorName = authorName
    const authorization = request.headers.get('Authorization') ?? ''
    if (authorization.toLowerCase().startsWith('bearer ')) {
      const accessToken = authorization.slice(7).trim()
      const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
      if (accessToken && accessToken !== anonKey) {
        const { data: authData, error: authError } = await admin.auth.getUser(accessToken)
        if (authError || !authData.user) return json({ message: 'Сессия аккаунта истекла. Войди снова.' }, 401)
        const { data: profile, error: profileError } = await admin
          .from('user_profiles')
          .select('display_name')
          .eq('id', authData.user.id)
          .maybeSingle()
        if (profileError || !profile?.display_name) return json({ message: 'Не удалось загрузить профиль аккаунта.' }, 400)
        userId = authData.user.id
        if (!isAnonymous) resolvedAuthorName = profile.display_name
      }
    }
    const tokenHash = await sha256(trackingToken)
    const clientIp =
      request.headers.get('cf-connecting-ip') ??
      request.headers.get('x-real-ip') ??
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()

    async function checkRateLimit(): Promise<boolean | null> {
      if (!clientIp) return true
      const ipHash = await sha256(`${clientIp}:${getServerKey()}`)
      const { data: allowed, error: limitError } = await admin.rpc(
        'consume_homework_submission_limit',
        { p_ip_hash: ipHash },
      )
      if (limitError) {
        console.error('Unable to check news submission rate limit', limitError.message)
        return null
      }
      return allowed === true
    }

    if (action === 'create-image-upload') {
      const extension = imageExtension(body.imageType)
      const imageSize = typeof body.imageSize === 'number' ? body.imageSize : 0
      if (!extension || imageSize < 1 || imageSize > 5 * 1024 * 1024) {
        return json({ message: 'Выбери JPG, PNG, WEBP или GIF размером до 5 МБ' }, 400)
      }

      const rateLimitAllowed = await checkRateLimit()
      if (rateLimitAllowed === null) {
        return json({ message: 'Не удалось проверить частоту отправок. Попробуйте позже.' }, 503)
      }
      if (!rateLimitAllowed) {
        return json({ message: 'Слишком много отправок. Попробуйте ещё раз через 10 минут.' }, 429)
      }

      const objectPath = `submissions/${tokenHash.slice(0, 20)}/${crypto.randomUUID()}.${extension}`
      const { data: signedUpload, error: signedUploadError } = await admin.storage
        .from('news-images')
        .createSignedUploadUrl(objectPath)
      if (signedUploadError || !signedUpload) {
        console.error('Unable to create signed news image upload', signedUploadError?.message)
        return json({ message: 'Не удалось подготовить загрузку фотографии' }, 500)
      }

      const supabaseUrl = Deno.env.get('SUPABASE_URL')
      if (!supabaseUrl) return json({ message: 'Хранилище фотографий не настроено' }, 500)
      const imageUrl = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/news-images/${objectPath}`
      const signedUrl = new URL(signedUpload.signedUrl, `${supabaseUrl.replace(/\/$/, '')}/`).toString()
      return json({ signedUrl, imageUrl }, 201)
    }

    let imagePath: string | null = null
    if (imageUrl) {
      imagePath = submissionImagePath(imageUrl, tokenHash)
      if (!imagePath) return json({ message: 'Фотография не связана с этой заявкой. Выбери её ещё раз.' }, 400)

      const folder = imagePath.slice(0, imagePath.lastIndexOf('/'))
      const fileName = imagePath.slice(imagePath.lastIndexOf('/') + 1)
      const { data: storedFiles, error: storageError } = await admin.storage
        .from('news-images')
        .list(folder, { search: fileName, limit: 10 })
      if (storageError) {
        console.error('Unable to verify uploaded news image', storageError.message)
        return json({ message: 'Не удалось проверить загруженную фотографию' }, 500)
      }
      if (!storedFiles?.some((file) => file.name === fileName)) {
        return json({ message: 'Фотография ещё не загрузилась. Попробуй отправить новость ещё раз.' }, 400)
      }
    } else {
      const rateLimitAllowed = await checkRateLimit()
      if (rateLimitAllowed === null) {
        return json({ message: 'Не удалось проверить частоту отправок. Попробуйте позже.' }, 503)
      }
      if (!rateLimitAllowed) {
        return json({ message: 'Слишком много отправок. Попробуйте ещё раз через 10 минут.' }, 429)
      }
    }

    const { data, error } = await admin
      .from('news_submissions')
      .insert({
        author_name: resolvedAuthorName,
        user_id: userId,
        is_anonymous: isAnonymous,
        news_date: newsDate,
        type,
        title,
        body: content,
        link,
        image_url: imageUrl,
        tracking_token_hash: tokenHash,
        status: 'pending',
      })
      .select('id')
      .single()

    if (error || !data) {
      console.error('Unable to create news submission', error?.message)
      return json({ message: 'Не удалось сохранить новость. Попробуйте позже.' }, 500)
    }
    await sendClassPush(admin, {
      title: 'Новая новость на проверку',
      body: `${resolvedAuthorName}: ${title}`,
      url: '/news',
      tag: `pending-news-${data.id}`,
    }, undefined, 'moderation')
    return json({ id: data.id }, 201)
  } catch (error) {
    console.error('submit-news failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис отправки новостей временно недоступен' }, 500)
  }
})
