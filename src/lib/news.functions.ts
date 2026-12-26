import { NEWS_SHEET_CSV_URL, parseNews } from '@/lib/news'
import { getApprovedNewsSubmissions } from '@/lib/news-submissions'
import { parseDate, todayIso } from '@/lib/homework'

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

  const existingItems = parseNews(text)
  let studentItems = [] as ReturnType<typeof parseNews>
  let submissionsLoadError = false

  try {
    const approved = await getApprovedNewsSubmissions()
    studentItems = approved.map((item) => ({
      id: `student-news-${item.id}`,
      date: parseDate(item.news_date, todayIso()),
      publishedAt: item.created_at,
      rawDate: item.news_date,
      type: item.type,
      title: item.title,
      text: item.body,
      link: item.link ?? '',
      authorName: item.is_anonymous ? undefined : item.profile?.display_name ?? item.author_name,
      authorUsername: item.is_anonymous ? undefined : item.profile?.username,
      authorIsVerified: item.is_anonymous ? false : item.profile?.is_verified ?? false,
      imageUrl: item.image_url ?? null,
      isPinned: item.is_pinned ?? false,
      source: 'student' as const,
    }))
  } catch {
    // Keep the existing news feed visible while Supabase is temporarily unavailable.
    submissionsLoadError = true
  }

  const items = [...existingItems, ...studentItems].sort((a, b) => {
    const pinOrder = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned))
    if (pinOrder !== 0) return pinOrder
    if (a.date && b.date && a.date !== b.date) return b.date.localeCompare(a.date)
    if (a.date && !b.date) return -1
    if (!a.date && b.date) return 1
    // Preserve the established feed order when dates match.
    return 0
  })

  return { items, fetchedAt: new Date().toISOString(), submissionsLoadError }
}
