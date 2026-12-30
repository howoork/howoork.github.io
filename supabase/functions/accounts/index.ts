import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

function getServerKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>
    if (keys.default) return keys.default
  } catch {
    // Fall through to the explicit configuration error below.
  }
  throw new Error('Supabase server key is not configured')
}

function getPublicKey(): string {
  const key = Deno.env.get('SUPABASE_ANON_KEY')
  if (key) return key
  throw new Error('Supabase public key is not configured')
}

const supabaseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
if (!supabaseUrl) throw new Error('Supabase URL is not configured')

const serverKey = getServerKey()
const publicKey = getPublicKey()
const admin = createClient(supabaseUrl, serverKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

type Profile = {
  id: string
  username: string
  display_name: string
  bio: string
  avatar_url: string | null
  is_verified: boolean
  is_owner: boolean
  created_at: string
  secret_badges: string[]
}

type AuthSession = {
  access_token: string
  refresh_token: string
  expires_in: number
  token_type: string
}

function normalizeUsername(value: unknown): { username: string; displayName: string } | null {
  if (typeof value !== 'string') return null
  const displayName = value.trim().normalize('NFKC')
  const username = displayName.toLowerCase()
  if (
    displayName.length < 3 ||
    displayName.length > 24 ||
    !/^[\p{L}\p{N}_.-]+$/u.test(displayName) ||
    /^[_.-]|[_.-]$/.test(displayName)
  ) return null
  return { username, displayName }
}

function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 72
}

function bearerToken(request: Request): string | null {
  const authorization = request.headers.get('Authorization') ?? ''
  if (!authorization.toLowerCase().startsWith('bearer ')) return null
  const token = authorization.slice(7).trim()
  return token || null
}

async function currentUser(request: Request) {
  const token = bearerToken(request)
  // The publishable/anon key is not a user session. Do not send it to Auth
  // as though it were a bearer access token.
  if (!token || token === publicKey || token === serverKey) return null
  try {
    const { data, error } = await admin.auth.getUser(token)
    return error ? null : data.user
  } catch (error) {
    console.error('Unable to verify profile viewer session', error instanceof Error ? error.message : error)
    return null
  }
}

async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await admin
    .from('user_profiles')
    .select('id, username, display_name, bio, avatar_url, is_verified, is_owner, created_at')
    .eq('id', userId)
    .maybeSingle()
  if (error) {
    console.error('Unable to load account profile', error.message)
    throw new Error('Не удалось загрузить профиль')
  }
  if (!data) return null

  const { data: badges, error: badgesError } = await admin
    .from('user_badges')
    .select('badge_key')
    .eq('user_id', userId)
  if (badgesError) {
    console.error('Unable to load account badges', badgesError.message)
    throw new Error('Не удалось загрузить бейджи профиля')
  }
  return {
    ...data,
    secret_badges: (badges ?? []).map((badge) => badge.badge_key),
  } as Profile
}

async function isAdministrator(userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from('homework_admins')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error('Не удалось проверить права администратора')
  return Boolean(data)
}

async function createSession(email: string, password: string): Promise<AuthSession | null> {
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: publicKey,
      Authorization: `Bearer ${publicKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  })
  if (!response.ok) return null
  return await response.json() as AuthSession
}

async function createAccountResponse(userId: string, session: AuthSession) {
  const profile = await getProfile(userId)
  if (!profile) throw new Error('Профиль аккаунта не создался. Попробуй войти ещё раз.')
  return json({
    session,
    profile,
    isAdmin: await isAdministrator(userId),
  })
}

async function checkSignupRateLimit(request: Request): Promise<boolean> {
  const ip =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (!ip) return true
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${ip}:${serverKey}`),
  )
  const ipHash = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
  const { data, error } = await admin.rpc('consume_account_signup_limit', { p_ip_hash: ipHash })
  if (error) {
    console.error('Unable to check account signup rate limit', error.message)
    throw new Error('Регистрация временно недоступна. Попробуй позже.')
  }
  return data === true
}

async function requireAdministrator(request: Request) {
  const user = await currentUser(request)
  if (!user) return { error: json({ message: 'Сначала войди в аккаунт' }, 401) }
  if (!(await isAdministrator(user.id))) {
    return { error: json({ message: 'У тебя нет прав администратора' }, 403) }
  }
  return { user }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = await request.json() as Record<string, unknown>
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'register') {
      const identity = normalizeUsername(body.username)
      if (!identity) {
        return json({ message: 'Ник должен содержать от 3 до 24 букв, цифр, точек, дефисов или подчёркиваний.' }, 400)
      }
      if (!validPassword(body.password)) {
        return json({ message: 'Пароль должен содержать от 8 до 72 символов.' }, 400)
      }
      if (!(await checkSignupRateLimit(request))) {
        return json({ message: 'Слишком много регистраций с этой сети. Попробуй позже.' }, 429)
      }

      const { data: existing, error: existingError } = await admin
        .from('user_profiles')
        .select('id')
        .eq('username', identity.username)
        .maybeSingle()
      if (existingError) throw existingError
      if (existing) return json({ message: 'Этот ник уже занят.' }, 409)

      const aliasHash = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(identity.username),
      )
      const aliasPart = Array.from(new Uint8Array(aliasHash), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 32)
      const internalEmail = `user-${aliasPart}@accounts.howork.invalid`

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: internalEmail,
        password: body.password,
        email_confirm: true,
        app_metadata: {
          account_managed: true,
        },
        user_metadata: {
          username: identity.username,
          display_name: identity.displayName,
        },
      })
      if (createError || !created.user) {
        console.error('Unable to create account', createError?.message)
        return json({ message: 'Не удалось создать аккаунт. Проверь ник и попробуй ещё раз.' }, 400)
      }

      // Create or repair the public profile explicitly. The Auth insert trigger
      // may run before app metadata is finalized, so it cannot be the only path.
      const { error: profileUpsertError } = await admin
        .from('user_profiles')
        .upsert({
          id: created.user.id,
          username: identity.username,
          display_name: identity.displayName,
        }, { onConflict: 'id' })
      if (profileUpsertError) {
        console.error('Unable to create account profile', profileUpsertError.message)
        return json({ message: 'Аккаунт создан, но профиль не удалось подготовить. Попробуй войти.' }, 500)
      }

      const session = await createSession(internalEmail, body.password)
      if (!session) return json({ message: 'Аккаунт создан. Теперь войди с этим ником и паролем.' }, 201)
      return await createAccountResponse(created.user.id, session)
    }

    if (action === 'login') {
      const identity = normalizeUsername(body.username)
      if (!identity || !validPassword(body.password)) {
        return json({ message: 'Неверный ник или пароль.' }, 401)
      }
      const { data: profile, error: profileError } = await admin
        .from('user_profiles')
        .select('id')
        .eq('username', identity.username)
        .maybeSingle()
      if (profileError || !profile) return json({ message: 'Неверный ник или пароль.' }, 401)

      const { data: authData, error: authError } = await admin.auth.admin.getUserById(profile.id)
      const email = authData.user?.email
      if (authError || !email) return json({ message: 'Неверный ник или пароль.' }, 401)

      const session = await createSession(email, body.password)
      if (!session) return json({ message: 'Неверный ник или пароль.' }, 401)
      return await createAccountResponse(profile.id, session)
    }

    if (action === 'claim-secret-gift') {
      const user = await currentUser(request)
      if (!user) return json({ message: 'Сначала войди в аккаунт.' }, 401)

      // Enforce the administrator's global winter-mode switch on the server,
      // not only in the browser, so an already-open gift cannot be claimed
      // after the seasonal mode has been disabled.
      const { data: winterSetting, error: winterSettingError } = await admin
        .from('site_feature_settings')
        .select('enabled')
        .eq('setting_key', 'winter_mode')
        .maybeSingle()

      if (winterSettingError) {
        console.error('Unable to verify winter mode for secret gift', winterSettingError.message)
        return json({ message: 'Не удалось проверить новогодний режим. Попробуй позже.' }, 503)
      }
      if (winterSetting?.enabled !== true) {
        return json({ message: 'Секретный подарок доступен только при включённом новогоднем режиме.' }, 403)
      }

      const { error: insertError } = await admin
        .from('user_badges')
        .insert({ user_id: user.id, badge_key: 'secret-gift' })

      if (insertError && insertError.code !== '23505') {
        console.error('Unable to grant secret gift badge', insertError.message)
        return json({ message: 'Не удалось сохранить секретный бейдж. Попробуй ещё раз.' }, 500)
      }

      return json({
        ok: true,
        granted: !insertError,
        alreadyOwned: insertError?.code === '23505',
      })
    }

    if (action === 'profile-activity') {
      const identity = normalizeUsername(body.username)
      if (!identity) return json({ message: 'Неверный никнейм профиля.' }, 400)

      const { data: targetProfile, error: targetError } = await admin
        .from('user_profiles')
        .select('id')
        .eq('username', identity.username)
        .maybeSingle()
      if (targetError) throw targetError
      if (!targetProfile) return json({ message: 'Профиль не найден.' }, 404)

      const viewer = await currentUser(request)
      const isOwner = viewer?.id === targetProfile.id
      let homeworkQuery = admin
        .from('homework_submissions')
        .select('id, author_name, subject, task, due_date, status, created_at')
        .eq('user_id', targetProfile.id)
      if (!isOwner) homeworkQuery = homeworkQuery.eq('status', 'approved')

      const [homeworkResult, commentsResult, reactionsResult] = await Promise.all([
        homeworkQuery.order('created_at', { ascending: false }).limit(100),
        admin
          .from('news_comments')
          .select('id, news_key, body, created_at')
          .eq('user_id', targetProfile.id)
          .order('created_at', { ascending: false })
          .limit(100),
        admin
          .from('news_reactions')
          .select('id, news_key, reaction, created_at')
          .eq('user_id', targetProfile.id)
          .order('created_at', { ascending: false })
          .limit(100),
      ])

      if (homeworkResult.error || commentsResult.error || reactionsResult.error) {
        console.error(
          'Unable to load profile activity',
          homeworkResult.error?.message,
          commentsResult.error?.message,
          reactionsResult.error?.message,
        )
        throw new Error('Не удалось загрузить историю активности профиля.')
      }

      return json({
        activity: {
          homework: homeworkResult.data ?? [],
          comments: commentsResult.data ?? [],
          reactions: reactionsResult.data ?? [],
          isOwner,
        },
      })
    }

    if (action === 'me') {
      const user = await currentUser(request)
      if (!user) return json({ message: 'Сессия истекла. Войди снова.' }, 401)
      const profile = await getProfile(user.id)
      if (!profile) return json({ message: 'Профиль не найден.' }, 404)
      return json({ profile, isAdmin: await isAdministrator(user.id) })
    }

    if (action === 'list-users') {
      const authorization = await requireAdministrator(request)
      if ('error' in authorization) return authorization.error
      const { data: profiles, error: profileError } = await admin
        .from('user_profiles')
        .select('id, username, display_name, bio, avatar_url, is_verified, is_owner, created_at')
        .order('created_at', { ascending: true })
        .limit(500)
      if (profileError) throw profileError
      const { data: admins, error: adminsError } = await admin
        .from('homework_admins')
        .select('user_id')
      if (adminsError) throw adminsError
      const adminIds = new Set((admins ?? []).map((item) => item.user_id))
      return json({
        users: (profiles ?? []).map((profile) => ({
          ...profile,
          is_admin: adminIds.has(profile.id),
        })),
      })
    }

    if (action === 'set-verified') {
      const authorization = await requireAdministrator(request)
      if ('error' in authorization) return authorization.error
      const userId = typeof body.userId === 'string' ? body.userId : ''
      const verified = body.verified
      if (!/^[0-9a-f-]{36}$/i.test(userId) || typeof verified !== 'boolean') {
        return json({ message: 'Неверные данные подтверждения.' }, 400)
      }
      const { error } = await admin.rpc('set_account_verified', {
        p_user_id: userId,
        p_verified: verified,
      })
      if (error) {
        if (error.message.includes('главного администратора')) {
          return json({ message: error.message }, 403)
        }
        console.error('Unable to change account verification', error.message)
        return json({ message: 'Не удалось изменить статус аккаунта.' }, 500)
      }
      const profile = await getProfile(userId)
      return json({ ok: true, profile, isAdmin: await isAdministrator(userId) })
    }

    if (action === 'reset-password') {
      const authorization = await requireAdministrator(request)
      if ('error' in authorization) return authorization.error
      const userId = typeof body.userId === 'string' ? body.userId : ''
      if (!/^[0-9a-f-]{36}$/i.test(userId) || !validPassword(body.password)) {
        return json({ message: 'Новый пароль должен содержать от 8 до 72 символов.' }, 400)
      }
      const profile = await getProfile(userId)
      if (!profile) return json({ message: 'Профиль не найден.' }, 404)
      if (profile.is_owner && authorization.user.id !== userId) {
        return json({ message: 'Пароль главного администратора может менять только он сам.' }, 403)
      }
      const { error } = await admin.auth.admin.updateUserById(userId, { password: body.password })
      if (error) {
        console.error('Unable to reset account password', error.message)
        return json({ message: 'Не удалось изменить пароль пользователя.' }, 500)
      }
      return json({ ok: true })
    }

    return json({ message: 'Неизвестное действие.' }, 400)
  } catch (error) {
    console.error('accounts failed', error instanceof Error ? error.message : error)
    return json({ message: error instanceof Error ? error.message : 'Сервис аккаунтов временно недоступен.' }, 500)
  }
})
