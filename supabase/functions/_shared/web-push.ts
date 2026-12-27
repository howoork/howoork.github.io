import webpush from 'npm:web-push@3.6.7'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

const VAPID_PUBLIC_KEY = 'BGQLto7c7zD5O1cIwX4Wd-inGwaRqOmyXDRFbskqzkpD7kvNSy2u7UwUqy0uFh3sRb2Zxs1gb-0POeHkKcdPqiY'
const VAPID_SUBJECT = 'https://howoork.github.io/'

export type ClassPushPayload = {
  title: string
  body: string
  url: '/homework' | '/news' | '/diary' | '/admin'
  tag: string
}

type PushSubscriptionRow = {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

let vapidConfigured = false

async function configureVapid(admin: SupabaseClient): Promise<boolean> {
  if (vapidConfigured) return true
  const { data, error } = await admin.rpc('get_web_push_vapid_private_key')
  if (error || typeof data !== 'string' || !data) {
    console.error('Web Push private key is unavailable', error?.message ?? 'Vault secret missing')
    return false
  }

  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, data)
    vapidConfigured = true
    return true
  } catch (error) {
    console.error('Unable to configure Web Push VAPID', error instanceof Error ? error.message : error)
    return false
  }
}

export type PushCategory = 'homework' | 'news' | 'timetable' | 'moderation' | 'test'

/** Sends one category of Web Push to subscribed accounts that allow it. */
export async function sendClassPush(
  admin: SupabaseClient,
  payload: ClassPushPayload,
  userId?: string,
  category: PushCategory = 'homework',
): Promise<number> {
  if (!(await configureVapid(admin))) return 0

  let query = admin
    .from('web_push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')
  if (userId) query = query.eq('user_id', userId)

  const { data, error } = await query.limit(500)
  if (error) {
    console.error('Unable to load Web Push subscriptions', error.message)
    return 0
  }

  let subscriptions = (data ?? []) as PushSubscriptionRow[]
  if (subscriptions.length === 0) return 0

  // Tests are addressed to the requesting account and deliberately bypass
  // category preferences so the user can verify the browser subscription.
  if (category !== 'test') {
    if (category === 'moderation') {
      const { data: admins, error: adminsError } = await admin
        .from('homework_admins')
        .select('user_id')
      if (adminsError) {
        console.error('Unable to load administrators for moderation push', adminsError.message)
        return 0
      }
      const administratorIds = new Set((admins ?? []).map((row) => row.user_id as string))
      subscriptions = subscriptions.filter((row) => administratorIds.has(row.user_id))
      if (subscriptions.length === 0) return 0
    }

    const userIds = [...new Set(subscriptions.map((row) => row.user_id))]
    const { data: preferenceRows, error: preferencesError } = await admin
      .from('web_push_preferences')
      .select('user_id, homework, news, timetable, moderation_submissions')
      .in('user_id', userIds)

    if (preferencesError) {
      console.error('Unable to load Web Push preferences', preferencesError.message)
      return 0
    }

    const preferences = new Map(
      (preferenceRows ?? []).map((row) => [row.user_id as string, row as {
        user_id: string
        homework: boolean
        news: boolean
        timetable: boolean
        moderation_submissions: boolean
      }]),
    )
    const preferenceColumn = category === 'moderation'
      ? 'moderation_submissions'
      : category

    subscriptions = subscriptions.filter((row) => {
      const accountPreferences = preferences.get(row.user_id)
      // Existing accounts without a saved row keep public update notifications.
      // Moderation alerts are always opt-in and therefore default to false.
      return accountPreferences
        ? accountPreferences[preferenceColumn]
        : category !== 'moderation'
    })
  }

  if (subscriptions.length === 0) return 0

  const message = JSON.stringify(payload)
  const results = await Promise.all(subscriptions.map(async (row) => {
    try {
      await webpush.sendNotification(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        message,
        { TTL: 60 * 60 * 24, urgency: 'normal' },
      )
      return true
    } catch (error) {
      const status = typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : 0
      if (status === 404 || status === 410) {
        const { error: deleteError } = await admin
          .from('web_push_subscriptions')
          .delete()
          .eq('id', row.id)
        if (deleteError) console.error('Unable to remove expired Web Push subscription', deleteError.message)
      } else {
        console.warn('Web Push delivery failed', { status, message: error instanceof Error ? error.message : String(error) })
      }
      return false
    }
  }))

  return results.filter(Boolean).length
}
