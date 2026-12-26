import { SHEET_CSV_URL, parseHomework, type HomeworkItem } from '@/lib/homework'
import { getApprovedSubmissions, isSupabaseConfigured } from '@/lib/submissions'

export async function getHomework() {
  let response: Response
  try {
    response = await fetch(SHEET_CSV_URL, { cache: 'no-store' })
  } catch {
    throw new Error('Не удалось загрузить домашнее задание')
  }
  if (!response.ok) throw new Error('Источник домашнего задания временно недоступен')
  const text = await response.text()
  if (text.trimStart().startsWith('<')) throw new Error('Не удалось прочитать данные домашнего задания')

  const sheetItems = parseHomework(text)
  let studentItems: HomeworkItem[] = []
  let submissionsLoadError = false

  if (isSupabaseConfigured()) {
    try {
      const approved = await getApprovedSubmissions()
      studentItems = approved.map((item) => ({
        id: `student-${item.id}`,
        subject: item.subject,
        date: item.due_date,
        rawDate: item.due_date,
        task: item.task,
        authorName: item.profile?.display_name ?? item.author_name,
        authorUsername: item.profile?.username,
        authorIsVerified: item.profile?.is_verified ?? false,
        source: 'student' as const,
      }))
    } catch {
      // A Supabase outage must not hide the official homework from Google Sheets.
      submissionsLoadError = true
    }
  }

  return {
    items: [...sheetItems, ...studentItems],
    fetchedAt: new Date().toISOString(),
    submissionsLoadError,
  }
}
