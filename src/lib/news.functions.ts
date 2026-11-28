import { createServerFn } from '@tanstack/react-start'
import { NEWS_SHEET_CSV_URL, parseNews } from '@/lib/news'

export const getNews = createServerFn({ method: 'GET' }).handler(async () => {
  let response: Response
  try {
    response = await fetch(NEWS_SHEET_CSV_URL, {
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
      headers: { 'cache-control': 'no-cache' },
    })
  } catch {
    throw new Error('Не удалось связаться с Google Таблицей новостей')
  }
  if (!response.ok) throw new Error('Google Таблица новостей недоступна')

  const text = await response.text()
  // A private sheet redirects to a Google sign-in HTML page instead of CSV.
  if (text.trimStart().startsWith('<')) {
    throw new Error('Таблица новостей закрыта: откройте доступ по ссылке')
  }

  return {
    items: parseNews(text),
    fetchedAt: new Date().toISOString(),
  }
})
