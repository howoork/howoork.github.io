import { createServerFn } from '@tanstack/react-start'
import { SHEET_CSV_URL, parseHomework } from '@/lib/homework'

export const getHomework = createServerFn({ method: 'GET' }).handler(async () => {
  let response: Response
  try {
    response = await fetch(SHEET_CSV_URL, {
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
      headers: { 'cache-control': 'no-cache' },
    })
  } catch {
    throw new Error('Не удалось связаться с Google Таблицей')
  }
  if (!response.ok) throw new Error('Google Таблица недоступна')

  const text = await response.text()
  // A private sheet redirects to a Google sign-in HTML page instead of CSV.
  if (text.trimStart().startsWith('<')) {
    throw new Error('Таблица закрыта: откройте доступ по ссылке')
  }

  return {
    items: parseHomework(text),
    fetchedAt: new Date().toISOString(),
  }
})
