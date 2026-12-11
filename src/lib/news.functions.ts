import { NEWS_SHEET_CSV_URL, parseNews } from '@/lib/news'

export async function getNews() {
  let response: Response
  try {
    response = await fetch(NEWS_SHEET_CSV_URL, { cache: 'no-store' })
  } catch {
    throw new Error('Не удалось загрузить новости')
  }
  if (!response.ok) throw new Error('Источник новостей временно недоступен')
  const text = await response.text()
  if (text.trimStart().startsWith('<')) throw new Error('Не удалось прочитать данные новостей')
  return { items: parseNews(text), fetchedAt: new Date().toISOString() }
}
