import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendClassPush } from '../_shared/web-push.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function getServerKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>
    if (keys.default) return keys.default
  } catch {
    // Use the explicit configuration error below.
  }
  throw new Error('Supabase server key is not configured')
}

function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL')
  if (!url) throw new Error('Supabase URL is not configured')
  return createClient(url, getServerKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = (await request.json()) as {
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

    const subject = typeof body.subject === 'string' ? body.subject.trim() : ''
    const task = typeof body.task === 'string' ? body.task.trim() : ''
    const dueDate = typeof body.dueDate === 'string' ? body.dueDate : ''
    const trackingToken = typeof body.trackingToken === 'string' ? body.trackingToken : ''

    if (!subject || subject.length > 60) return json({ message: 'Проверь название предмета' }, 400)
    if (!task || task.length > 2000) return json({ message: 'Задание должно содержать от 1 до 2000 символов' }, 400)
    if (!isIsoDate(dueDate)) return json({ message: 'Неверная дата выполнения' }, 400)
    if (!/^[a-f0-9]{64}$/i.test(trackingToken)) return json({ message: 'Неверный ключ отслеживания' }, 400)

    const admin = getServiceClient()
    const authorization = request.headers.get('Authorization') ?? ''
    if (!authorization.toLowerCase().startsWith('bearer ')) {
      return json({ message: 'Чтобы предложить домашнее задание, войди или создай аккаунт.' }, 401)
    }

    const accessToken = authorization.slice(7).trim()
    const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    if (!accessToken || accessToken === publicKey) {
      return json({ message: 'Чтобы предложить домашнее задание, войди или создай аккаунт.' }, 401)
    }

    const { data: authData, error: authError } = await admin.auth.getUser(accessToken)
    if (authError || !authData.user) {
      return json({ message: 'Сессия аккаунта истекла. Войди снова.' }, 401)
    }

    const { data: profile, error: profileError } = await admin
      .from('user_profiles')
      .select('display_name')
      .eq('id', authData.user.id)
      .maybeSingle()
    if (profileError || !profile?.display_name) {
      console.error('Unable to load homework author profile', profileError?.message)
      return json({ message: 'Не удалось загрузить профиль аккаунта.' }, 400)
    }

    const userId = authData.user.id
    const resolvedAuthorName = profile.display_name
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

    await sendClassPush(admin, {
      title: 'Новое ДЗ на проверку',
      body: `${resolvedAuthorName}: ${subject}`,
      url: '/homework',
      tag: `pending-homework-${data.id}`,
    }, undefined, 'moderation')

    return json({ id: data.id }, 201)
  } catch (error) {
    console.error('submit-homework failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис отправки временно недоступен' }, 500)
  }
})
