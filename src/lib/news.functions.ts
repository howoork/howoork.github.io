import { NEWS_SHEET_CSV_URL, parseNews } from '@/lib/news'

export async function getNews() {
  let response: Response
  try {
    response = await fetch(NEWS_SHEET_CSV_URL, { cache: 'no-store' })
  } catch {
    throw new Error('Не удалось связаться с Google Таблицей новостей')
  }
  if (!response.ok) throw new Error('Google Таблица новостей недоступна')
  const text = await response.text()
  if (text.trimStart().startsWith('<')) throw new Error('Таблица новостей закрыта: откройте доступ по ссылке')
  return { items: parseNews(text), fetchedAt: new Date().toISOString() }
}
