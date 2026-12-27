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

function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL')
  if (!url) throw new Error('Supabase URL is not configured')

  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  let serverKey = legacy
  if (!serverKey) {
    try {
      const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>
      serverKey = keys.default
    } catch {
      // Use the explicit configuration error below.
    }
  }
  if (!serverKey) throw new Error('Supabase server key is not configured')

  return createClient(url, serverKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

function readSubscription(value: unknown): {
  endpoint: string
  p256dh: string
  auth: string
} | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as {
    endpoint?: unknown
    keys?: { p256dh?: unknown; auth?: unknown }
  }
  if (
    typeof candidate.endpoint !== 'string' ||
    candidate.endpoint.length > 2048 ||
    typeof candidate.keys?.p256dh !== 'string' ||
    typeof candidate.keys?.auth !== 'string' ||
    candidate.keys.p256dh.length < 20 ||
    candidate.keys.p256dh.length > 200 ||
    candidate.keys.auth.length < 10 ||
    candidate.keys.auth.length > 100
  ) return null

  try {
    if (new URL(candidate.endpoint).protocol !== 'https:') return null
  } catch {
    return null
  }

  return {
    endpoint: candidate.endpoint,
    p256dh: candidate.keys.p256dh,
    auth: candidate.keys.auth,
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const authorization = request.headers.get('Authorization') ?? ''
    const accessToken = authorization.replace(/^Bearer\s+/i, '').trim()
    if (!accessToken || accessToken === authorization) {
      return json({ message: 'Для настройки уведомлений нужно войти в аккаунт.' }, 401)
    }

    const admin = getServiceClient()
    const { data: authData, error: authError } = await admin.auth.getUser(accessToken)
    if (authError || !authData.user) {
      return json({ message: 'Сессия истекла. Войди в аккаунт ещё раз.' }, 401)
    }

    const body = await request.json() as {
      action?: unknown
      subscription?: unknown
      endpoint?: unknown
    }

    if (body.action === 'subscribe') {
      const subscription = readSubscription(body.subscription)
      if (!subscription) return json({ message: 'Браузер вернул некорректную push-подписку.' }, 400)

      const { error } = await admin
        .from('web_push_subscriptions')
        .upsert({
          user_id: authData.user.id,
          endpoint: subscription.endpoint,
          p256dh: subscription.p256dh,
          auth: subscription.auth,
          user_agent: (request.headers.get('user-agent') ?? '').slice(0, 300),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'endpoint' })

      if (error) {
        console.error('Unable to save Web Push subscription', error.message)
        return json({ message: 'Не удалось сохранить устройство для уведомлений.' }, 500)
      }
      return json({ ok: true })
    }

    if (body.action === 'unsubscribe') {
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint : ''
      if (!endpoint || endpoint.length > 2048) return json({ message: 'Некорректный адрес подписки.' }, 400)

      const { error } = await admin
        .from('web_push_subscriptions')
        .delete()
        .eq('user_id', authData.user.id)
        .eq('endpoint', endpoint)

      if (error) {
        console.error('Unable to remove Web Push subscription', error.message)
        return json({ message: 'Не удалось удалить подписку устройства.' }, 500)
      }
      return json({ ok: true })
    }

    if (body.action === 'test') {
      const delivered = await sendClassPush(admin, {
        title: 'Уведомления работают!',
        body: 'Это проверочное push-уведомление сайта 5 «В».',
        url: '/homework',
        tag: 'class-notification-test',
      }, authData.user.id)
      if (delivered === 0) {
        return json({ message: 'Активная подписка не найдена. Выключи и включи уведомления заново.' }, 409)
      }
      return json({ ok: true, delivered })
    }

    return json({ message: 'Неизвестное действие уведомлений.' }, 400)
  } catch (error) {
    console.error('web-push failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис push-уведомлений временно недоступен.' }, 500)
  }
})
