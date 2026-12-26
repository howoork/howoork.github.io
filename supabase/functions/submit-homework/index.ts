import { getServerKey, getServiceClient, isIsoDate, json, sha256, corsHeaders } from '../_shared/http.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = (await request.json()) as {
      authorName?: unknown
      subject?: unknown
      task?: unknown
      dueDate?: unknown
      trackingToken?: unknown
      website?: unknown
    }

    // Hidden honeypot field: normal visitors never fill this in.
    if (typeof body.website === 'string' && body.website.trim()) {
      return json({ id: crypto.randomUUID() }, 201)
    }

    const authorName = typeof body.authorName === 'string' ? body.authorName.trim() : ''
    const subject = typeof body.subject === 'string' ? body.subject.trim() : ''
    const task = typeof body.task === 'string' ? body.task.trim() : ''
    const dueDate = typeof body.dueDate === 'string' ? body.dueDate : ''
    const trackingToken = typeof body.trackingToken === 'string' ? body.trackingToken : ''

    if (!authorName || authorName.length > 60) return json({ message: 'Проверь имя: максимум 60 символов' }, 400)
    if (!subject || subject.length > 60) return json({ message: 'Проверь название предмета' }, 400)
    if (!task || task.length > 2000) return json({ message: 'Задание должно содержать от 1 до 2000 символов' }, 400)
    if (!isIsoDate(dueDate)) return json({ message: 'Неверная дата выполнения' }, 400)
    if (!/^[a-f0-9]{64}$/i.test(trackingToken)) return json({ message: 'Неверный ключ отслеживания' }, 400)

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
        resolvedAuthorName = profile.display_name
      }
    }
    const clientIp =
      request.headers.get('cf-connecting-ip') ??
      request.headers.get('x-real-ip') ??
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()

    // Store only a salted hash of the network address, never the raw IP.
    if (clientIp) {
      const ipHash = await sha256(`${clientIp}:${getServerKey()}`)
      const { data: allowed, error: limitError } = await admin.rpc(
        'consume_homework_submission_limit',
        { p_ip_hash: ipHash },
      )
      if (limitError) {
        console.error('Unable to check submission rate limit', limitError.message)
        return json({ message: 'Не удалось проверить частоту отправок. Попробуйте позже.' }, 503)
      }
      if (allowed !== true) {
        return json({ message: 'Слишком много отправок. Попробуйте ещё раз через 10 минут.' }, 429)
      }
    }

    const trackingTokenHash = await sha256(trackingToken)
    const { data, error } = await admin
      .from('homework_submissions')
      .insert({
        author_name: resolvedAuthorName,
        user_id: userId,
        subject,
        task,
        due_date: dueDate,
        tracking_token_hash: trackingTokenHash,
        status: 'pending',
      })
      .select('id')
      .single()

    if (error || !data) {
      console.error('Unable to create homework submission', error?.message)
      return json({ message: 'Не удалось сохранить задание. Попробуйте позже.' }, 500)
    }

    return json({ id: data.id }, 201)
  } catch (error) {
    console.error('submit-homework failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис отправки временно недоступен' }, 500)
  }
})
