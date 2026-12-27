import { getSignedInAccount } from '@/lib/accounts'
import { getAdminAccessToken } from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
const SERVICE_WORKER_SCOPE = import.meta.env.BASE_URL || '/'
const VAPID_PUBLIC_KEY = 'BGQLto7c7zD5O1cIwX4Wd-inGwaRqOmyXDRFbskqzkpD7kvNSy2u7UwUqy0uFh3sRb2Zxs1gb-0POeHkKcdPqiY'

type PushSubscriptionPayload = {
  endpoint: string
  expirationTime: number | null
  keys: {
    p256dh: string
    auth: string
  }
}

async function pushRequest<T>(body: Record<string, unknown>): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Подключение уведомлений пока не настроено.')
  }
  if (!getSignedInAccount()) {
    throw new Error('Чтобы получать уведомления на телефоне и компьютере, сначала войди в аккаунт.')
  }

  const accessToken = await getAdminAccessToken()
  const response = await fetch(`${SUPABASE_URL}/functions/v1/web-push`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  })

  if (!response.ok) {
    try {
      const result = await response.json() as { message?: string; error?: string }
      throw new Error(result.message || result.error || 'Не удалось настроить push-уведомления.')
    } catch (error) {
      if (error instanceof Error && error.message !== 'Unexpected end of JSON input') throw error
      throw new Error('Не удалось настроить push-уведомления.')
    }
  }

  return await response.json() as T
}

export type PushNotificationPreferences = {
  homework: boolean
  news: boolean
  timetable: boolean
  moderationSubmissions: boolean
}

export const DEFAULT_PUSH_PREFERENCES: PushNotificationPreferences = {
  homework: true,
  news: true,
  timetable: true,
  moderationSubmissions: false,
}

export async function getPushNotificationPreferences(): Promise<PushNotificationPreferences> {
  const result = await pushRequest<{ preferences: PushNotificationPreferences }>({
    action: 'get-preferences',
  })
  return { ...DEFAULT_PUSH_PREFERENCES, ...result.preferences }
}

export async function savePushNotificationPreferences(
  preferences: PushNotificationPreferences,
): Promise<PushNotificationPreferences> {
  const result = await pushRequest<{ ok: boolean; preferences: PushNotificationPreferences }>({
    action: 'save-preferences',
    preferences,
  })
  return { ...DEFAULT_PUSH_PREFERENCES, ...result.preferences }
}

function decodeApplicationServerKey(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index)
  }
  return output
}

function serializeSubscription(subscription: PushSubscription): PushSubscriptionPayload {
  const json = subscription.toJSON()
  if (!subscription.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Браузер вернул неполную push-подписку. Попробуй обновить страницу.')
  }
  return {
    endpoint: subscription.endpoint,
    expirationTime: subscription.expirationTime,
    keys: {
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    },
  }
}

async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Этот браузер не поддерживает фоновые push-уведомления.')
  }
  const registration = await navigator.serviceWorker.register(`${SERVICE_WORKER_SCOPE}sw.js`, {
    scope: SERVICE_WORKER_SCOPE,
    updateViaCache: 'none',
  })
  await navigator.serviceWorker.ready
  return registration
}

export async function enablePushNotifications(): Promise<void> {
  if (!('Notification' in window)) {
    throw new Error('Этот браузер не поддерживает уведомления.')
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Этот браузер не поддерживает фоновые push-уведомления.')
  }

  // Ask for permission immediately from the user's click, before asynchronous setup.
  const permission = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Разреши уведомления для сайта в настройках браузера.'
      : 'Разрешение на уведомления не получено.')
  }

  const registration = await getServiceWorkerRegistration()
  const existing = await registration.pushManager.getSubscription()
  const subscription = existing ?? await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeApplicationServerKey(VAPID_PUBLIC_KEY),
  })

  try {
    await pushRequest<{ ok: boolean }>({
      action: 'subscribe',
      subscription: serializeSubscription(subscription),
    })
  } catch (error) {
    if (!existing) await subscription.unsubscribe().catch(() => false)
    throw error
  }
}

export async function restorePushSubscription(): Promise<boolean> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !getSignedInAccount()) return false

  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE)
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return false

  await pushRequest<{ ok: boolean }>({
    action: 'subscribe',
    subscription: serializeSubscription(subscription),
  })
  return true
}

export async function disablePushNotifications(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE)
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return

  try {
    await pushRequest<{ ok: boolean }>({
      action: 'unsubscribe',
      endpoint: subscription.endpoint,
    })
  } finally {
    await subscription.unsubscribe().catch(() => false)
  }
}

export async function sendTestPushNotification(): Promise<void> {
  await pushRequest<{ ok: boolean }>({ action: 'test' })
}
