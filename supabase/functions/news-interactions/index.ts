import { getServerKey, getServiceClient, json, sha256, corsHeaders } from '../_shared/http.ts'

const ALLOWED_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'] as const
function validNewsKey(value: unknown): value is string {
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 200 &&
    !/[\u0000-\u001f\u007f]/.test(value)
}

function validVisitorToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
}

async function getSnapshot(admin: ReturnType<typeof getServiceClient>, newsKey: string, visitorHash: string) {
  const [reactionResult, commentResult] = await Promise.all([
    admin
      .from('news_reactions')
      .select('reaction, visitor_hash')
      .eq('news_key', newsKey),
    admin
      .from('news_comments')
      .select('id, author_name, body, created_at')
      .eq('news_key', newsKey)
      .order('created_at', { ascending: true })
      .limit(50),
  ])

  if (reactionResult.error || commentResult.error) {
    console.error('Unable to load news interactions', reactionResult.error?.message, commentResult.error?.message)
    throw new Error('Не удалось загрузить реакции и комментарии')
  }

  const counts: Record<(typeof ALLOWED_REACTIONS)[number], number> = {
    '👍': 0,
    '❤️': 0,
    '😂': 0,
    '😮': 0,
    '😢': 0,
    '🔥': 0,
  }
  for (const row of reactionResult.data ?? []) {
    if (ALLOWED_REACTIONS.includes(row.reaction)) counts[row.reaction as (typeof ALLOWED_REACTIONS)[number]] += 1
  }

  const ownReaction = (reactionResult.data ?? []).find((row) => row.visitor_hash === visitorHash)?.reaction
  return {
    newsKey,
    counts,
    myReaction: ALLOWED_REACTIONS.includes(ownReaction) ? ownReaction : null,
    comments: commentResult.data ?? [],
  }
}

async function isAdministrator(admin: ReturnType<typeof getServiceClient>, request: Request): Promise<boolean> {
  const authorization = request.headers.get('Authorization') ?? ''
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim()
  if (!accessToken || accessToken === authorization) return false
  const { data: authData, error: authError } = await admin.auth.getUser(accessToken)
  if (authError || !authData.user) return false
  const { data: adminRow, error: adminError } = await admin
    .from('homework_admins')
    .select('user_id')
    .eq('user_id', authData.user.id)
    .maybeSingle()
  return !adminError && Boolean(adminRow)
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
    const visitorToken = validVisitorToken(body.visitorToken) ? body.visitorToken : null
    const visitorHash = visitorToken ? await sha256(`${visitorToken}:${getServerKey()}`) : ''

    if (action === 'list') {
      if (!visitorToken) return json({ message: 'Не удалось определить браузер. Обнови страницу.' }, 400)
      return json({ snapshot: await getSnapshot(admin, newsKey, visitorHash) })
    }

    if (action === 'react') {
      if (!visitorToken) return json({ message: 'Не удалось определить браузер. Обнови страницу.' }, 400)
      const reaction = body.reaction
      if (reaction !== null && !ALLOWED_REACTIONS.includes(reaction as (typeof ALLOWED_REACTIONS)[number])) {
        return json({ message: 'Неизвестная реакция' }, 400)
      }

      if (reaction === null) {
        const { error } = await admin
          .from('news_reactions')
          .delete()
          .eq('news_key', newsKey)
          .eq('visitor_hash', visitorHash)
        if (error) throw error
      } else {
        const { error } = await admin
          .from('news_reactions')
          .upsert(
            { news_key: newsKey, visitor_hash: visitorHash, reaction },
            { onConflict: 'news_key,visitor_hash' },
          )
        if (error) throw error
      }
      return json({ snapshot: await getSnapshot(admin, newsKey, visitorHash) })
    }

    if (action === 'comment') {
      if (!visitorToken) return json({ message: 'Не удалось определить браузер. Обнови страницу.' }, 400)
      const authorName = typeof body.authorName === 'string' ? body.authorName.trim() : ''
      const comment = typeof body.body === 'string' ? body.body.trim() : ''
      if (!authorName || authorName.length > 60) return json({ message: 'Имя должно содержать от 1 до 60 символов' }, 400)
      if (!comment || comment.length > 800) return json({ message: 'Комментарий должен содержать от 1 до 800 символов' }, 400)

      const rateLimit = await checkCommentRateLimit(admin, request)
      if (rateLimit === null) return json({ message: 'Не удалось проверить частоту комментариев. Попробуй позже.' }, 503)
      if (!rateLimit) return json({ message: 'Слишком много комментариев. Попробуй ещё раз через 10 минут.' }, 429)

      const { error } = await admin.from('news_comments').insert({
        news_key: newsKey,
        author_name: authorName,
        body: comment,
      })
      if (error) {
        console.error('Unable to create news comment', error.message)
        return json({ message: 'Не удалось сохранить комментарий' }, 500)
      }
      return json({ snapshot: await getSnapshot(admin, newsKey, visitorHash) }, 201)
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
      return json({ snapshot: await getSnapshot(admin, newsKey, visitorHash) })
    }

    return json({ message: 'Неизвестное действие' }, 400)
  } catch (error) {
    console.error('news-interactions failed', error instanceof Error ? error.message : error)
    return json({ message: error instanceof Error ? error.message : 'Обсуждения временно недоступны' }, 500)
  }
})
