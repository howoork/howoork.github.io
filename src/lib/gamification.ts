import { getSignedInAccount } from '@/lib/accounts'
import { getAdminAccessToken, isSupabaseConfigured } from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''

function headers(token?: string): HeadersInit {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token ?? SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  }
}

async function parseError(response: Response, fallback: string) {
  try {
    const data = await response.json() as { message?: string; details?: string }
    return new Error(data.message ?? data.details ?? fallback)
  } catch {
    return new Error(fallback)
  }
}

export type AchievementStats = {
  completed: number
  xp: number
  level: number
  title: string
  nextAt: number
  progress: number
  badge: string
}

const ACHIEVEMENT_TIERS = [
  { at: 300, level: 5, title: 'Чемпион', badge: '👑' },
  { at: 150, level: 4, title: 'Легенда класса', badge: '💎' },
  { at: 75, level: 3, title: 'Знаток', badge: '🏆' },
  { at: 25, level: 2, title: 'Старательный', badge: '🥈' },
  { at: 5, level: 1, title: 'Новичок', badge: '🥉' },
] as const

export function achievementStats(completed: number, xp = completed * 5): AchievementStats {
  const safeCompleted = Math.max(0, Math.trunc(completed))
  const safeXp = Math.max(0, Math.trunc(xp))
  const current = ACHIEVEMENT_TIERS.find((tier) => safeXp >= tier.at) ?? {
    at: 0,
    level: 0,
    title: 'Начинающий',
    badge: '🌱',
  }
  const next = [...ACHIEVEMENT_TIERS].reverse().find((tier) => safeXp < tier.at)
  const nextAt = next?.at ?? current.at
  const progress = next
    ? Math.min(100, Math.max(0, ((safeXp - current.at) / (next.at - current.at)) * 100))
    : 100

  return {
    completed: safeCompleted,
    xp: safeXp,
    level: current.level,
    title: current.title,
    nextAt,
    progress,
    badge: current.badge,
  }
}

export function notifyXpUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('site-xp-changed'))
  }
}

export async function recordHomeworkCompletion(homeworkKey: string, completed: boolean): Promise<void> {
  const account = getSignedInAccount()
  if (!account || !isSupabaseConfigured()) return
  const token = await getAdminAccessToken()
  const query = new URLSearchParams({ user_id: `eq.${account.id}`, homework_key: `eq.${homeworkKey}` })
  const response = await fetch(`${SUPABASE_URL}/rest/v1/homework_completion_events?${query}`, {
    method: completed ? 'POST' : 'DELETE',
    headers: { ...headers(token), ...(completed ? { Prefer: 'resolution=ignore-duplicates,return=minimal' } : {}) },
    ...(completed ? { body: JSON.stringify({ user_id: account.id, homework_key: homeworkKey }) } : {}),
  })
  if (!response.ok) throw await parseError(response, 'Не удалось сохранить очки опыта')
  notifyXpUpdated()
}

export async function getAchievementStats(userId: string): Promise<AchievementStats> {
  if (!isSupabaseConfigured()) return achievementStats(0)
  const query = new URLSearchParams({ select: 'completed,xp', user_id: `eq.${userId}` })
  const response = await fetch(`${SUPABASE_URL}/rest/v1/homework_completion_totals?${query}`, {
    headers: headers(),
    cache: 'no-store',
  })
  if (!response.ok) throw await parseError(response, 'Не удалось загрузить достижения')
  const rows = await response.json() as Array<{ completed: number; xp: number }>
  const completed = rows[0]?.completed ?? 0
  return achievementStats(completed, rows[0]?.xp ?? completed * 5)
}

export async function submitHomeworkErrorReport(input: {
  homeworkKey: string
  subject: string
  task: string
  message: string
}): Promise<void> {
  const account = getSignedInAccount()
  if (!account) throw new Error('Чтобы сообщить об ошибке, войди в аккаунт.')
  const token = await getAdminAccessToken()
  const response = await fetch(`${SUPABASE_URL}/rest/v1/homework_error_reports`, {
    method: 'POST',
    headers: { ...headers(token), Prefer: 'return=minimal' },
    body: JSON.stringify({
      user_id: account.id,
      homework_key: input.homeworkKey,
      subject: input.subject,
      task: input.task,
      message: input.message.trim(),
    }),
  })
  if (!response.ok) throw await parseError(response, 'Не удалось отправить сообщение об ошибке')
}
