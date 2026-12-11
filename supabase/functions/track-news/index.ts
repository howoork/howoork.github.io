import { getServiceClient, json, sha256, corsHeaders } from '../_shared/http.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = (await request.json()) as { id?: unknown; trackingToken?: unknown }
    const id = typeof body.id === 'string' ? body.id : ''
    const trackingToken = typeof body.trackingToken === 'string' ? body.trackingToken : ''
    if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[a-f0-9]{64}$/i.test(trackingToken)) {
      return json({ message: 'Неверные данные для отслеживания' }, 400)
    }

    const admin = getServiceClient()
    const { data, error } = await admin
      .from('news_submissions')
      .select('id, title, created_at, status, reviewed_at')
      .eq('id', id)
      .eq('tracking_token_hash', await sha256(trackingToken))
      .maybeSingle()

    if (error) {
      console.error('Unable to read news submission status', error.message)
      return json({ message: 'Не удалось проверить статус новости' }, 500)
    }
    if (!data) return json({ message: 'Предложение не найдено' }, 404)

    return json({
      id: data.id,
      title: data.title,
      createdAt: data.created_at,
      status: data.status,
      reviewedAt: data.reviewed_at,
    })
  } catch (error) {
    console.error('track-news failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис проверки статуса временно недоступен' }, 500)
  }
})
