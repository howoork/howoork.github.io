import { getHomework } from '@/lib/homework.functions'
import { getNews } from '@/lib/news.functions'
import { getSchoolTimetable } from '@/lib/school-timetable'

const SNAPSHOT_KEY = 'site-notification-snapshot-v1'

type Snapshot = {
  homework: string[] | null
  news: string[] | null
  timetable: string | null
}

export type SiteNotification = {
  title: string
  body: string
  url: string
  tag: string
}

function homeworkKey(item: {
  id: string
  subject: string
  date: string | null
  rawDate: string
  task: string
  source?: string
}): string {
  if (item.source === 'student') return `student:${item.id}`
  return [item.subject, item.date ?? item.rawDate, item.task].join('|')
}

function newsKey(item: {
  id: string
  date: string | null
  rawDate: string
  type: string
  title: string
  text: string
  link: string
  source?: string
}): string {
  if (item.source === 'student') return `student:${item.id}`
  return [item.date ?? item.rawDate, item.type, item.title, item.text, item.link].join('|')
}

async function collectSnapshot(): Promise<Snapshot> {
  const [homework, news, timetable] = await Promise.all([
    getHomework().then(({ items }) => items.map(homeworkKey).sort()).catch(() => null),
    getNews().then(({ items }) => items.map(newsKey).sort()).catch(() => null),
    getSchoolTimetable()
      .then((lessons) =>
        JSON.stringify(
          lessons
            .map((lesson) => ({
              weekday: lesson.weekday,
              lesson_number: lesson.lesson_number,
              subject: lesson.subject,
              starts_at: lesson.starts_at,
              ends_at: lesson.ends_at,
              classroom: lesson.classroom,
            }))
            .sort((a, b) => a.weekday - b.weekday || a.lesson_number - b.lesson_number),
        ),
      )
      .catch(() => null),
  ])

  return { homework, news, timetable }
}

function readSnapshot(): Snapshot | null {
  try {
    const value = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? 'null') as Snapshot | null
    if (!value || typeof value !== 'object') return null
    return {
      homework: Array.isArray(value.homework) ? value.homework.filter((item): item is string => typeof item === 'string') : null,
      news: Array.isArray(value.news) ? value.news.filter((item): item is string => typeof item === 'string') : null,
      timetable: typeof value.timetable === 'string' ? value.timetable : null,
    }
  } catch {
    return null
  }
}

function saveSnapshot(next: Snapshot, previous: Snapshot | null = null): void {
  localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({
    homework: next.homework ?? previous?.homework ?? null,
    news: next.news ?? previous?.news ?? null,
    timetable: next.timetable ?? previous?.timetable ?? null,
  } satisfies Snapshot))
}

/** Save a starting point when the visitor explicitly enables notifications. */
export async function primeSiteNotificationBaseline(): Promise<void> {
  const snapshot = await collectSnapshot()
  if (snapshot.homework === null && snapshot.news === null && snapshot.timetable === null) {
    throw new Error('Не удалось загрузить данные сайта для запуска уведомлений. Попробуй ещё раз.')
  }
  saveSnapshot(snapshot)
}

/** Compare public class data with the last visit and return only newly appeared items. */
export async function checkForSiteUpdates(): Promise<SiteNotification[]> {
  const previous = readSnapshot()
  const current = await collectSnapshot()

  if (!previous) {
    saveSnapshot(current)
    return []
  }

  const notifications: SiteNotification[] = []

  if (previous.homework && current.homework) {
    const oldKeys = new Set(previous.homework)
    const added = current.homework.filter((key) => !oldKeys.has(key))
    if (added.length > 0) {
      const currentItems = await getHomework().then(({ items }) => items).catch(() => [])
      const addedSet = new Set(added)
      const subjects = [...new Set(
        currentItems
          .filter((item) => addedSet.has(homeworkKey(item)))
          .map((item) => item.subject),
      )]
      const subjectText = subjects.slice(0, 3).join(', ')
      notifications.push({
        title: 'Новое домашнее задание',
        body: `Добавлено заданий: ${added.length}.${subjectText ? ` Предметы: ${subjectText}.` : ''}`,
        url: '/homework',
        tag: 'class-homework',
      })
    }
  }

  if (previous.news && current.news) {
    const oldKeys = new Set(previous.news)
    const added = current.news.filter((key) => !oldKeys.has(key))
    if (added.length > 0) {
      const currentNews = await getNews().then(({ items }) => items).catch(() => [])
      const addedSet = new Set(added)
      const newest = currentNews.find((item) => addedSet.has(newsKey(item)))
      notifications.push({
        title: 'Новая информация для класса',
        body: newest?.title ?? `Опубликовано новых сообщений: ${added.length}.`,
        url: '/news',
        tag: 'class-news',
      })
    }
  }

  if (previous.timetable !== null && current.timetable !== null && previous.timetable !== current.timetable) {
    notifications.push({
      title: 'Расписание изменилось',
      body: 'Администратор обновил расписание уроков. Загляни в дневник.',
      url: '/diary',
      tag: 'class-timetable',
    })
  }

  saveSnapshot(current, previous)
  return notifications
}

export async function registerSiteNotificationWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
      scope: import.meta.env.BASE_URL,
    })
  } catch {
    // The regular Notification API remains a fallback on browsers without service workers.
  }
}

export async function showSiteNotification(notification: SiteNotification): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return false
  }

  const options: NotificationOptions = {
    body: notification.body,
    icon: `${import.meta.env.BASE_URL}icon-192.png`,
    badge: `${import.meta.env.BASE_URL}favicon-32.png`,
    tag: notification.tag,
    data: { url: notification.url },
  }

  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
      if (registration) {
        await registration.showNotification(notification.title, options)
        return true
      }
    } catch {
      // Fall back to a page notification below.
    }
  }

  try {
    new Notification(notification.title, options)
    return true
  } catch {
    return false
  }
}
