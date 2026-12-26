import { createClient } from 'npm:@supabase/supabase-js@2'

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

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const ALLOWED_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'] as const

type NewsReaction = (typeof ALLOWED_REACTIONS)[number]

function validNewsKey(value: unknown): value is string {
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 200 &&
    !/[\u0000-\u001f\u007f]/.test(value)
}

function validVisitorToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
}

async function currentUser(admin: ReturnType<typeof getServiceClient>, request: Request) {
  const authorization = request.headers.get('Authorization') ?? ''
  if (!authorization.toLowerCase().startsWith('bearer ')) return null
  const accessToken = authorization.slice(7).trim()
  if (!accessToken) return null
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (anonKey && accessToken === anonKey) return null
  const { data, error } = await admin.auth.getUser(accessToken)
  return error ? null : data.user
}

async function getSnapshot(
  admin: ReturnType<typeof getServiceClient>,
  newsKey: string,
  identityHash: string,
  userId: string | null,
) {
  const [reactionResult, commentResult] = await Promise.all([
    admin
      .from('news_reactions')
      .select('reaction, visitor_hash, user_id')
      .eq('news_key', newsKey),
    admin
      .from('news_comments')
      .select('id, author_name, body, created_at, user_id')
      .eq('news_key', newsKey)
      .order('created_at', { ascending: true })
      .limit(50),
  ])

  if (reactionResult.error || commentResult.error) {
    console.error('Unable to load news interactions', reactionResult.error?.message, commentResult.error?.message)
    throw new Error('Не удалось загрузить реакции и комментарии')
  }

  const counts: Record<NewsReaction, number> = {
    '👍': 0,
    '❤️': 0,
    '😂': 0,
    '😮': 0,
    '😢': 0,
    '🔥': 0,
  }
  for (const row of reactionResult.data ?? []) {
    if (ALLOWED_REACTIONS.includes(row.reaction)) counts[row.reaction as NewsReaction] += 1
  }

  const ownReaction = (reactionResult.data ?? []).find((row) =>
    userId ? row.user_id === userId : row.visitor_hash === identityHash
  )?.reaction

  const userIds = Array.from(new Set(
    (commentResult.data ?? [])
      .map((comment) => comment.user_id)
      .filter((id): id is string => typeof id === 'string'),
  ))
  const profileMap = new Map<string, {
    username: string
    display_name: string
    avatar_url: string | null
    is_verified: boolean
  }>()
  if (userIds.length > 0) {
    const { data: profiles, error: profilesError } = await admin
      .from('user_profiles')
      .select('id, username, display_name, avatar_url, is_verified')
      .in('id', userIds)
    if (profilesError) {
      console.error('Unable to load comment author profiles', profilesError.message)
    } else {
      for (const profile of profiles ?? []) profileMap.set(profile.id, profile)
    }
  }

  const xpMap = new Map<string, number>()
  if (userIds.length > 0) {
    const { data: totals, error: totalsError } = await admin
      .from('homework_completion_totals')
      .select('user_id, xp')
      .in('user_id', userIds)
    if (totalsError) {
      console.error('Unable to load comment author XP totals', totalsError.message)
    } else {
      for (const row of totals ?? []) xpMap.set(row.user_id, row.xp ?? 0)
    }
  }

  const comments = (commentResult.data ?? []).map((comment) => {
    const profile = comment.user_id ? profileMap.get(comment.user_id) : null
    return {
      ...comment,
      username: profile?.username ?? null,
      display_name: profile?.display_name ?? null,
      avatar_url: profile?.avatar_url ?? null,
      is_verified: profile?.is_verified ?? false,
      xp: comment.user_id ? xpMap.get(comment.user_id) ?? 0 : 0,
    }
  })

  return {
    newsKey,
    counts,
    myReaction: ALLOWED_REACTIONS.includes(ownReaction) ? ownReaction : null,
    comments,
  }
}

async function linkGuestReactionToAccount(
  admin: ReturnType<typeof getServiceClient>,
  newsKey: string,
  visitorToken: string,
  accountHash: string,
  userId: string,
): Promise<void> {
  const guestHash = await sha256(`${visitorToken}:${getServerKey()}`)
  if (guestHash === accountHash) return

  const { data: guestReaction, error: guestError } = await admin
    .from('news_reactions')
    .select('reaction')
    .eq('news_key', newsKey)
    .eq('visitor_hash', guestHash)
    .maybeSingle()
  if (guestError) throw guestError
  if (!guestReaction) return

  const { data: accountReaction, error: accountError } = await admin
    .from('news_reactions')
    .select('reaction')
    .eq('news_key', newsKey)
    .eq('visitor_hash', accountHash)
    .maybeSingle()
  if (accountError) throw accountError

  if (accountReaction) {
    const { error } = await admin
      .from('news_reactions')
      .delete()
      .eq('news_key', newsKey)
      .eq('visitor_hash', guestHash)
    if (error) throw error
  } else {
    const { error } = await admin
      .from('news_reactions')
      .update({ visitor_hash: accountHash, user_id: userId })
      .eq('news_key', newsKey)
      .eq('visitor_hash', guestHash)
    if (error) throw error
  }
}

async function isAdministrator(admin: ReturnType<typeof getServiceClient>, request: Request): Promise<boolean> {
  const user = await currentUser(admin, request)
  if (!user) return false
  const { data, error } = await admin
    .from('homework_admins')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle()
  return !error && Boolean(data)
}

async function checkCommentRateLimit(admin: ReturnType<typeof getServiceClient>, request: Request): Promise<boolean | null> {
  const clientIp =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (!clientIp) return true
  const ipHash = await sha256(`${clientIp}:${getServerKey()}`)
  const { data: allowed, error } = await admin.rpc('consume_homework_submission_limit', { p_ip_hash: ipHash })
  if (error) {
    console.error('Unable to check comment rate limit', error.message)
    return null
  }
  return allowed === true
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = (await request.json()) as {
      action?: unknown
      newsKey?: unknown
      visitorToken?: unknown
      reaction?: unknown
      authorName?: unknown
      body?: unknown
      commentId?: unknown
    }

    const action = typeof body.action === 'string' ? body.action : ''
    const newsKey = body.newsKey
    if (!validNewsKey(newsKey)) return json({ message: 'Неверная новость' }, 400)

    const admin = getServiceClient()
    const user = await currentUser(admin, request)
    const visitorToken = validVisitorToken(body.visitorToken) ? body.visitorToken : null
    if (!visitorToken && !user) {
      return json({ message: 'Не удалось определить браузер. Обнови страницу.' }, 400)
    }

    const identityHash = user
      ? await sha256(`account:${user.id}:${getServerKey()}`)
      : visitorToken
        ? await sha256(`${visitorToken}:${getServerKey()}`)
        : ''

    if (user && visitorToken) {
      await linkGuestReactionToAccount(admin, newsKey, visitorToken, identityHash, user.id)
    }

    if (action === 'list') {
      return json({ snapshot: await getSnapshot(admin, newsKey, identityHash, user?.id ?? null) })
    }

    if (action === 'react') {
      const reaction = body.reaction
      if (reaction !== null && !ALLOWED_REACTIONS.includes(reaction as NewsReaction)) {
        return json({ message: 'Неизвестная реакция' }, 400)
      }

      if (reaction === null) {
        const { error } = await admin
          .from('news_reactions')
          .delete()
          .eq('news_key', newsKey)
          .eq('visitor_hash', identityHash)
        if (error) throw error
      } else {
        const { error } = await admin
          .from('news_reactions')
          .upsert(
            {
              news_key: newsKey,
              visitor_hash: identityHash,
              user_id: user?.id ?? null,
              reaction,
            },
            { onConflict: 'news_key,visitor_hash' },
          )
        if (error) throw error
      }
      return json({ snapshot: await getSnapshot(admin, newsKey, identityHash, user?.id ?? null) })
    }

    if (action === 'comment') {
      const comment = typeof body.body === 'string' ? body.body.trim() : ''
      if (!comment || comment.length > 800) {
        return json({ message: 'Комментарий должен содержать от 1 до 800 символов' }, 400)
      }

      let authorName = typeof body.authorName === 'string' ? body.authorName.trim() : ''
      if (user) {
        const { data: profile, error: profileError } = await admin
          .from('user_profiles')
          .select('display_name')
          .eq('id', user.id)
          .maybeSingle()
        if (profileError || !profile?.display_name) {
          return json({ message: 'Не удалось загрузить профиль для комментария.' }, 400)
        }
        authorName = profile.display_name
      }
      if (!authorName || authorName.length > 60) {
        return json({ message: 'Имя должно содержать от 1 до 60 символов' }, 400)
      }

      const rateLimit = await checkCommentRateLimit(admin, request)
      if (rateLimit === null) return json({ message: 'Не удалось проверить частоту комментариев. Попробуй позже.' }, 503)
      if (!rateLimit) return json({ message: 'Слишком много комментариев. Попробуй ещё раз через 10 минут.' }, 429)

      const { error } = await admin.from('news_comments').insert({
        news_key: newsKey,
        author_name: authorName,
        body: comment,
        user_id: user?.id ?? null,
      })
      if (error) {
        console.error('Unable to create news comment', error.message)
        return json({ message: 'Не удалось сохранить комментарий' }, 500)
      }
      return json({ snapshot: await getSnapshot(admin, newsKey, identityHash, user?.id ?? null) }, 201)
    }

    if (action === 'delete-comment') {
      const commentId = typeof body.commentId === 'string' ? body.commentId : ''
      if (!/^[0-9a-f-]{36}$/i.test(commentId)) return json({ message: 'Неверный комментарий' }, 400)
      if (!(await isAdministrator(admin, request))) {
        return json({ message: 'Удалять комментарии могут только администраторы' }, 403)
      }
      const { data, error } = await admin
        .from('news_comments')
        .delete()
        .eq('id', commentId)
        .eq('news_key', newsKey)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) return json({ message: 'Комментарий уже удалён или не найден' }, 404)
      return json({ snapshot: await getSnapshot(admin, newsKey, identityHash, user?.id ?? null) })
    }

    return json({ message: 'Неизвестное действие' }, 400)
  } catch (error) {
    console.error('news-interactions failed', error instanceof Error ? error.message : error)
    return json({ message: error instanceof Error ? error.message : 'Обсуждения временно недоступны' }, 500)
  }
})
