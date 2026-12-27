import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendClassPush } from '../_shared/web-push.ts'

const HOMEWORK_CSV_URL = 'https://docs.google.com/spreadsheets/d/1ht-qb9jXQtvBrnK20bvT8Q4Y2-dY424dJ1RhGKNSzFI/export?format=csv'
const NEWS_CSV_URL = 'https://docs.google.com/spreadsheets/d/1Pz-lUVMtmK_wi6f_wctApS_q2Qtj0hBr0fUt79WqVUI/export?format=csv'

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

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function fetchCsv(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.1' },
    signal: AbortSignal.timeout(20_000),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Google Sheets returned HTTP ${response.status}`)
  const text = await response.text()
  if (!text.trim() || text.trimStart().replace(/^\uFEFF/, '').startsWith('<')) {
    throw new Error('Google Sheets did not return CSV content')
  }
  return text
}

async function checkSource(
  admin: ReturnType<typeof getServiceClient>,
  sourceKey: 'homework_sheet' | 'news_sheet',
  url: string,
  notification: {
    title: string
    body: string
    url: '/homework' | '/news'
    tag: string
  },
): Promise<{ changed: boolean; delivered: number }> {
  const csv = await fetchCsv(url)
  const hash = await sha256(csv)

  const { data: previous, error: readError } = await admin
    .from('web_push_source_snapshots')
    .select('content_hash')
    .eq('source_key', sourceKey)
    .maybeSingle()

  if (readError) throw readError

  if (!previous) {
    const { error: insertError } = await admin
      .from('web_push_source_snapshots')
      .insert({ source_key: sourceKey, content_hash: hash })
    if (insertError && insertError.code !== '23505') throw insertError
    return { changed: false, delivered: 0 }
  }

  if (previous.content_hash === hash) return { changed: false, delivered: 0 }

  const { data: updated, error: updateError } = await admin
    .from('web_push_source_snapshots')
    .update({ content_hash: hash, updated_at: new Date().toISOString() })
    .eq('source_key', sourceKey)
    .eq('content_hash', previous.content_hash)
    .select('source_key')
    .maybeSingle()

  // Compare-and-swap prevents overlapping cron runs from sending duplicates.
  if (updateError) throw updateError
  if (!updated) return { changed: false, delivered: 0 }

  const category = sourceKey === 'homework_sheet' ? 'homework' : 'news'
  const delivered = await sendClassPush(admin, {
    ...notification,
    tag: `${notification.tag}-${hash.slice(0, 12)}`,
  }, undefined, category)
  return { changed: true, delivered }
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return Response.json({ message: 'Method not allowed' }, { status: 405 })

  try {
    const admin = getServiceClient()
    const { data: cronSecret, error: secretError } = await admin.rpc('get_web_push_cron_secret')
    if (secretError || typeof cronSecret !== 'string' || !cronSecret) {
      console.error('Unable to read Google Sheets cron secret', secretError?.message)
      return Response.json({ message: 'Cron secret is not configured' }, { status: 503 })
    }

    const suppliedSecret = request.headers.get('x-cron-secret') ?? ''
    if (!suppliedSecret || suppliedSecret !== cronSecret) {
      return Response.json({ message: 'Unauthorized' }, { status: 401 })
    }

    const [homeworkResult, newsResult] = await Promise.allSettled([
      checkSource(admin, 'homework_sheet', HOMEWORK_CSV_URL, {
        title: 'Домашнее задание обновлено',
        body: 'В таблице домашних заданий появились изменения. Загляни посмотреть.',
        url: '/homework',
        tag: 'sheet-homework',
      }),
      checkSource(admin, 'news_sheet', NEWS_CSV_URL, {
        title: 'Новая информация для класса',
        body: 'В таблице объявлений появились изменения. Загляни в новости.',
        url: '/news',
        tag: 'sheet-news',
      }),
    ])

    const failures: string[] = []
    if (homeworkResult.status === 'rejected') {
      console.error('Homework sheet push check failed', homeworkResult.reason)
      failures.push('homework_sheet')
    }
    if (newsResult.status === 'rejected') {
      console.error('News sheet push check failed', newsResult.reason)
      failures.push('news_sheet')
    }

    const homework = homeworkResult.status === 'fulfilled' ? homeworkResult.value : null
    const news = newsResult.status === 'fulfilled' ? newsResult.value : null

    return Response.json({
      ok: failures.length === 0,
      homework,
      news,
      failures,
    }, { status: failures.length === 0 ? 200 : 207 })
  } catch (error) {
    console.error('check-class-sheets failed', error instanceof Error ? error.message : error)
    return Response.json({ message: 'Unable to check class Google Sheets' }, { status: 500 })
  }
})
