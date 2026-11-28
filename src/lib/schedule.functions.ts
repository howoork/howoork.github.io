import { parseSchedule, SCHEDULE_SHEET_CSV_URL } from '@/lib/schedule'

/**
 * Fetches the public Google Sheet directly from the browser.
 * Google Sheets' CSV export supports cross-origin reads when link sharing is enabled,
 * so this also works on static hosting such as GitHub Pages without a server function.
 */
export async function getSchedule() {
  let response: Response
  try {
    response = await fetch(SCHEDULE_SHEET_CSV_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new Error('Не удалось связаться с Google Таблицей расписания')
  }
  if (!response.ok) throw new Error('Google Таблица расписания недоступна')

  const text = await response.text()
  if (text.trimStart().startsWith('<')) {
    throw new Error('Таблица расписания закрыта: откройте доступ «Все, у кого есть ссылка — Читатель»')
  }

  return {
    items: parseSchedule(text),
    fetchedAt: new Date().toISOString(),
  }
}
