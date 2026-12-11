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
    const tokenHash = await sha256(trackingToken)
    const { data, error } = await admin
      .from('homework_submissions')
      .select('id, subject, due_date, created_at, status, reviewed_at')
      .eq('id', id)
      .eq('tracking_token_hash', tokenHash)
      .maybeSingle()

    if (error) {
      console.error('Unable to read submission status', error.message)
      return json({ message: 'Не удалось проверить статус' }, 500)
    }
    if (!data) return json({ message: 'Отправка не найдена' }, 404)

    return json({
      id: data.id,
      subject: data.subject,
      dueDate: data.due_date,
      createdAt: data.created_at,
      status: data.status,
      reviewedAt: data.reviewed_at,
    })
  } catch (error) {
    console.error('track-homework failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис проверки статуса временно недоступен' }, 500)
  }
})
