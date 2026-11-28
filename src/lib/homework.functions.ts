import { SHEET_CSV_URL, parseHomework } from '@/lib/homework'

export async function getHomework() {
  let response: Response
  try {
    response = await fetch(SHEET_CSV_URL, { cache: 'no-store' })
  } catch {
    throw new Error('Не удалось связаться с Google Таблицей')
  }
  if (!response.ok) throw new Error('Google Таблица недоступна')
  const text = await response.text()
  if (text.trimStart().startsWith('<')) throw new Error('Таблица закрыта: откройте доступ по ссылке')
  return { items: parseHomework(text), fetchedAt: new Date().toISOString() }
}
