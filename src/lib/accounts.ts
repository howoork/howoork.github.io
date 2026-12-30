import {
  clearAdminSession,
  getAdminAccessToken,
  getCachedAccount,
  hasAccountSession,
  isSupabaseConfigured,
  saveAccountSession,
  updateCachedAccount,
} from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''

export type AccountProfile = {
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

export type AdminAccount = AccountProfile & {
  is_admin: boolean
}

export type ProfileActivity = {
  homework: Array<{
    id: string
    author_name: string
    subject: string
    task: string
    due_date: string
    status: 'pending' | 'approved' | 'rejected'
    created_at: string
  }>
  comments: Array<{
    id: string
    news_key: string
    body: string
    created_at: string
  }>
  reactions: Array<{
    id: string
    news_key: string
    reaction: string
    created_at: string
  }>
  isOwner: boolean
}

type AccountResult = {
  session?: {
    access_token: string
    refresh_token: string
    expires_in: number
    token_type: string
  }
  profile?: AccountProfile
  isAdmin?: boolean
  message?: string
}

function publicHeaders(accessToken?: string): HeadersInit {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  }
  // API keys belong in apikey, not Authorization. Only signed-in users get a bearer JWT.
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  return headers
}

async function readError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = (await response.json()) as { message?: string; error?: string; msg?: string }
    return new Error(body.message || body.error || body.msg || fallback)
  } catch {
    return new Error(fallback)
  }
}

async function accountsRequest<T>(
  action: string,
  body: Record<string, unknown> = {},
  accessToken?: string,
): Promise<T> {
  if (!isSupabaseConfigured()) throw new Error('Подключение аккаунтов пока не настроено.')
  const response = await fetch(`${SUPABASE_URL}/functions/v1/accounts`, {
    method: 'POST',
    headers: publicHeaders(accessToken),
    body: JSON.stringify({ action, ...body }),
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response, 'Не удалось выполнить действие с аккаунтом.')
  return await response.json() as T
}

function storeSession(result: AccountResult): AccountProfile {
  if (!result.session || !result.profile) {
    throw new Error(result.message || 'Аккаунт готов. Теперь войди с ником и паролем.')
  }
  saveAccountSession({
    session: result.session,
    profile: result.profile,
    isAdmin: result.isAdmin === true,
  })
  return result.profile
}

export async function registerAccount(username: string, password: string): Promise<AccountProfile> {
  const result = await accountsRequest<AccountResult>('register', { username, password })
  return storeSession(result)
}

export async function signInAccount(username: string, password: string): Promise<AccountProfile> {
  const result = await accountsRequest<AccountResult>('login', { username, password })
  return storeSession(result)
}

export function signOutAccount(): void {
  clearAdminSession()
}

export function getSignedInAccount() {
  return getCachedAccount()
}

export async function getMyAccount(): Promise<{ profile: AccountProfile; isAdmin: boolean }> {
  const token = await getAdminAccessToken()
  const result = await accountsRequest<{ profile: AccountProfile; isAdmin: boolean }>('me', {}, token)
  updateCachedAccount({
    username: result.profile.username,
    display_name: result.profile.display_name,
    avatar_url: result.profile.avatar_url,
    is_verified: result.profile.is_verified,
    is_owner: result.profile.is_owner,
    is_admin: result.isAdmin,
  })
  return result
}

export async function getProfileActivity(username: string): Promise<ProfileActivity> {
  // Activity is public, so an expired local session must not prevent the
  // public part of the profile history from loading.
  let accessToken: string | undefined
  if (hasAccountSession()) {
    try {
      accessToken = await getAdminAccessToken()
    } catch {
      // Continue as a public viewer; private pending submissions stay hidden.
      accessToken = undefined
    }
  }

  const result = await accountsRequest<{ activity: ProfileActivity }>(
    'profile-activity',
    { username },
    accessToken,
  )
  if (!result.activity) throw new Error('Сервер не вернул историю активности.')
  return result.activity
}

export async function getPublicProfile(username: string): Promise<AccountProfile | null> {
  if (!isSupabaseConfigured()) return null
  if (!/^[\p{L}\p{N}_.-]{3,24}$/u.test(username)) return null
  const query = new URLSearchParams({
    select: 'id,username,display_name,bio,avatar_url,is_verified,is_owner,created_at',
    username: `eq.${username.toLowerCase()}`,
    limit: '1',
  })
  const response = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles?${query}`, {
    headers: publicHeaders(),
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response, 'Не удалось загрузить профиль.')
  const profiles = await response.json() as AccountProfile[]
  const profile = profiles[0]
  if (!profile) return null

  const badgesQuery = new URLSearchParams({
    select: 'badge_key',
    user_id: `eq.${profile.id}`,
  })
  const badgesResponse = await fetch(`${SUPABASE_URL}/rest/v1/user_badges?${badgesQuery}`, {
    headers: publicHeaders(),
    cache: 'no-store',
  })
  if (!badgesResponse.ok) throw await readError(badgesResponse, 'Не удалось загрузить бейджи профиля.')
  const badges = await badgesResponse.json() as Array<{ badge_key: string }>
  return { ...profile, secret_badges: badges.map((badge) => badge.badge_key) }
}

export async function updateMyProfile(values: {
  display_name: string
  bio: string
}): Promise<AccountProfile> {
  const token = await getAdminAccessToken()
  const account = getCachedAccount()
  if (!account) throw new Error('Сначала войди в аккаунт.')
  const displayName = values.display_name.trim()
  const bio = values.bio.trim()
  if (!displayName || displayName.length > 40) throw new Error('Имя должно содержать от 1 до 40 символов.')
  if (bio.length > 240) throw new Error('Описание не должно превышать 240 символов.')

  const response = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles?id=eq.${encodeURIComponent(account.id)}`, {
    method: 'PATCH',
    headers: {
      ...publicHeaders(token),
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ display_name: displayName, bio, updated_at: new Date().toISOString() }),
  })
  if (!response.ok) throw await readError(response, 'Не удалось сохранить профиль.')
  const profiles = await response.json() as AccountProfile[]
  const profile = profiles[0]
  if (!profile) throw new Error('Профиль не найден.')
  updateCachedAccount({ display_name: profile.display_name })
  return profile
}

export async function uploadProfileAvatar(file: File): Promise<AccountProfile> {
  const account = getCachedAccount()
  if (!account) throw new Error('Сначала войди в аккаунт.')
  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  }
  const extension = extensions[file.type]
  if (!extension) throw new Error('Выбери аватар в формате JPG, PNG или WEBP.')
  if (file.size === 0 || file.size > 4 * 1024 * 1024) {
    throw new Error('Размер аватара не должен превышать 4 МБ.')
  }
  const token = await getAdminAccessToken()
  const objectPath = `${account.id}/avatar.${extension}`
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/profile-avatars/${encodedPath}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type,
      'cache-control': '3600',
      'x-upsert': 'true',
    },
    body: file,
  })
  if (!response.ok) throw await readError(response, 'Не удалось загрузить аватар.')
  const avatarUrl = `${SUPABASE_URL}/storage/v1/object/public/profile-avatars/${encodedPath}?v=${Date.now()}`
  const profile = await updateAvatarUrl(avatarUrl, token, account.id)
  updateCachedAccount({ avatar_url: avatarUrl })
  return profile
}

async function updateAvatarUrl(avatarUrl: string, token: string, userId: string): Promise<AccountProfile> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: {
      ...publicHeaders(token),
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ avatar_url: avatarUrl, updated_at: new Date().toISOString() }),
  })
  if (!response.ok) throw await readError(response, 'Аватар загружен, но не удалось обновить профиль.')
  const profiles = await response.json() as AccountProfile[]
  if (!profiles[0]) throw new Error('Профиль не найден.')
  return profiles[0]
}

export async function claimSecretGift(): Promise<{ granted: boolean; alreadyOwned: boolean }> {
  const token = await getAdminAccessToken()
  const result = await accountsRequest<{ ok: boolean; granted: boolean; alreadyOwned: boolean }>(
    'claim-secret-gift',
    {},
    token,
  )
  if (!result.ok) throw new Error('Не удалось получить секретный бейдж.')
  return { granted: result.granted, alreadyOwned: result.alreadyOwned }
}

export async function changeAccountPassword(password: string): Promise<void> {
  if (password.length < 8 || password.length > 72) {
    throw new Error('Пароль должен содержать от 8 до 72 символов.')
  }
  const token = await getAdminAccessToken()
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'PUT',
    headers: publicHeaders(token),
    body: JSON.stringify({ password }),
  })
  if (!response.ok) throw await readError(response, 'Не удалось изменить пароль.')
}

export async function listAccountsForAdmin(): Promise<AdminAccount[]> {
  const token = await getAdminAccessToken()
  const result = await accountsRequest<{ users: AdminAccount[] }>('list-users', {}, token)
  return result.users
}

export async function setAccountVerified(userId: string, verified: boolean): Promise<AdminAccount> {
  const token = await getAdminAccessToken()
  const result = await accountsRequest<{ profile: AccountProfile; isAdmin: boolean }>(
    'set-verified',
    { userId, verified },
    token,
  )
  return { ...result.profile, is_admin: result.isAdmin }
}

export async function resetAccountPassword(userId: string, password: string): Promise<void> {
  if (password.length < 8 || password.length > 72) {
    throw new Error('Временный пароль должен содержать от 8 до 72 символов.')
  }
  const token = await getAdminAccessToken()
  await accountsRequest('reset-password', { userId, password }, token)
}
