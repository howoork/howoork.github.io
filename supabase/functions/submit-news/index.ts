import { getServerKey, getServiceClient, isIsoDate, json, sha256, corsHeaders } from '../_shared/http.ts'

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
      newsDate?: unknown
      type?: unknown
      title?: unknown
      body?: unknown
      link?: unknown
      trackingToken?: unknown
      website?: unknown
    }

    if (typeof body.website === 'string' && body.website.trim()) {
      return json({ id: crypto.randomUUID() }, 201)
    }

    const authorName = typeof body.authorName === 'string' ? body.authorName.trim() : ''
    const newsDate = typeof body.newsDate === 'string' ? body.newsDate : ''
    const type = typeof body.type === 'string' ? body.type.trim() : ''
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const content = typeof body.body === 'string' ? body.body.trim() : ''
    const trackingToken = typeof body.trackingToken === 'string' ? body.trackingToken : ''
    const link = cleanOptionalLink(body.link)

    if (!authorName || authorName.length > 60) return json({ message: 'Имя должно содержать от 1 до 60 символов' }, 400)
    if (!isIsoDate(newsDate)) return json({ message: 'Укажи корректную дату новости' }, 400)
    if (!type || type.length > 50) return json({ message: 'Укажи тип новости (до 50 символов)' }, 400)
    if (!title || title.length > 140) return json({ message: 'Заголовок должен содержать от 1 до 140 символов' }, 400)
    if (!content || content.length > 5000) return json({ message: 'Текст новости должен содержать от 1 до 5000 символов' }, 400)
    if (link === false) return json({ message: 'Ссылка должна быть корректным адресом http или https (до 500 символов)' }, 400)
    if (!/^[a-f0-9]{64}$/i.test(trackingToken)) return json({ message: 'Неверный ключ отслеживания' }, 400)

    const admin = getServiceClient()
    const clientIp =
      request.headers.get('cf-connecting-ip') ??
      request.headers.get('x-real-ip') ??
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()

    if (clientIp) {
      const ipHash = await sha256(`${clientIp}:${getServerKey()}`)
      const { data: allowed, error: limitError } = await admin.rpc(
        'consume_homework_submission_limit',
        { p_ip_hash: ipHash },
      )
      if (limitError) {
        console.error('Unable to check news submission rate limit', limitError.message)
        return json({ message: 'Не удалось проверить частоту отправок. Попробуйте позже.' }, 503)
      }
      if (allowed !== true) return json({ message: 'Слишком много отправок. Попробуйте ещё раз через 10 минут.' }, 429)
    }

    const { data, error } = await admin
      .from('news_submissions')
      .insert({
        author_name: authorName,
        news_date: newsDate,
        type,
        title,
        body: content,
        link,
        tracking_token_hash: await sha256(trackingToken),
        status: 'pending',
      })
      .select('id')
      .single()

    if (error || !data) {
      console.error('Unable to create news submission', error?.message)
      return json({ message: 'Не удалось сохранить новость. Попробуйте позже.' }, 500)
    }
    return json({ id: data.id }, 201)
  } catch (error) {
    console.error('submit-news failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис отправки новостей временно недоступен' }, 500)
  }
})
