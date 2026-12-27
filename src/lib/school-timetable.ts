import { getAdminAccessToken, isSupabaseConfigured } from '@/lib/submissions'

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''

export type SchoolLesson = {
  id: string
  weekday: number
  lesson_number: number
  subject: string
  starts_at: string
  ends_at: string
  classroom: string | null
}

export const WEEKDAYS = [
  { value: 1, label: 'Понедельник', short: 'ПН' },
  { value: 2, label: 'Вторник', short: 'ВТ' },
  { value: 3, label: 'Среда', short: 'СР' },
  { value: 4, label: 'Четверг', short: 'ЧТ' },
  { value: 5, label: 'Пятница', short: 'ПТ' },
  { value: 6, label: 'Суббота', short: 'СБ' },
  { value: 7, label: 'Воскресенье', short: 'ВС' },
] as const

async function readError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = await response.json() as { message?: string; error?: string; msg?: string }
    return new Error(body.message || body.error || body.msg || fallback)
  } catch {
    return new Error(fallback)
  }
}

export async function getSchoolTimetable(): Promise<SchoolLesson[]> {
  if (!isSupabaseConfigured() || !SUPABASE_URL || !SUPABASE_ANON_KEY) return []

  const query = new URLSearchParams({
    select: 'id,weekday,lesson_number,subject,starts_at,ends_at,classroom',
    order: 'weekday.asc,lesson_number.asc',
  })
  const response = await fetch(SUPABASE_URL + '/rest/v1/school_timetable?' + query.toString(), {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
    },
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response, 'Не удалось загрузить расписание')
  return await response.json() as SchoolLesson[]
}

async function adminRequest<T>(body: Record<string, unknown>): Promise<T> {
  if (!isSupabaseConfigured() || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Подключение Supabase не настроено.')
  }
  const accessToken = await getAdminAccessToken()
  const response = await fetch(SUPABASE_URL + '/functions/v1/school-timetable', {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response, 'Не удалось изменить расписание')
  return await response.json() as T
}

export async function saveSchoolLesson(input: {
  id?: string
  weekday: number
  lesson_number: number
  subject: string
  starts_at: string
  ends_at: string
  classroom: string
}): Promise<SchoolLesson> {
  const result = await adminRequest<{ item?: SchoolLesson }>({ action: 'save', ...input })
  if (!result.item) throw new Error('Сервер не вернул сохранённый урок')
  return result.item
}

export async function deleteSchoolLesson(id: string): Promise<void> {
  await adminRequest<{ ok: boolean }>({ action: 'delete', id })
}
