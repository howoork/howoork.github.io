import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { CalendarDays, ExternalLink, RefreshCw, School } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getSchedule } from '@/lib/schedule.functions'
import {
  SCHEDULE_SHEET_URL,
  WEEKDAYS,
  lessonWord,
  tomorrowWeekday,
  weekdayLabel,
  type WeekdayKey,
  type ScheduleLesson,
} from '@/lib/schedule'
import { SCHOOL_TIMEZONE } from '@/lib/homework'
import { cn } from '@/lib/utils'

const AUTO_REFRESH_MS = 2 * 60 * 1000

export const Route = createFileRoute('/schedule')({
  head: () => ({ meta: [{ title: 'Расписание — 5 «В»' }] }),
  component: SchedulePage,
})

const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: SCHOOL_TIMEZONE,
})

function SchedulePage() {
  const [items, setItems] = useState<ScheduleLesson[]>([])
  const [fetchedAt, setFetchedAt] = useState<string | null>(null)
  const [selectedDay, setSelectedDay] = useState<WeekdayKey>(() => tomorrowWeekday())
  const [refreshing, setRefreshing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  const lessons = useMemo(
    () => items.filter((item) => item.day === selectedDay),
    [items, selectedDay],
  )

  async function refresh() {
    setRefreshing(true)
    try {
      const latest = await getSchedule()
      setItems(latest.items)
      setFetchedAt(latest.fetchedAt)
      setLoadError(false)
      toast.success('Расписание обновлено из таблицы')
    } catch {
      setLoadError(true)
      toast.error('Не получилось обновить расписание. Проверь доступ к таблице.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    let active = true
    const update = async () => {
      try {
        const latest = await getSchedule()
        if (active) {
          setItems(latest.items)
          setFetchedAt(latest.fetchedAt)
          setLoadError(false)
        }
      } catch {
        if (active) setLoadError(true)
      } finally {
        if (active) setLoading(false)
      }
    }

    void update()
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void update()
    }, AUTO_REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void update()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return (
    <div className="paper min-h-screen">
      <div className="mx-auto max-w-content pt-8 pb-16 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
              5 «В»
            </p>
            <h1 className="font-display text-7xl leading-none font-bold text-primary sm:text-8xl">
              Расписание
            </h1>
            <p className="mt-2 text-xl font-semibold">
              <span className="marker px-1">Уроки на всю неделю</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => void refresh()} disabled={refreshing} className="bg-card">
              <RefreshCw className={cn(refreshing && 'animate-spin motion-reduce:animate-none')} />
              Обновить
            </Button>
            <Button asChild variant="ghost">
              <a href={SCHEDULE_SHEET_URL} target="_blank" rel="noreferrer">
                <ExternalLink />
                Таблица
              </a>
            </Button>
          </div>
        </header>

        <p className="mt-3 text-sm text-muted-foreground" role="status">
          {fetchedAt
            ? `Данные из Google Таблицы, обновлено в ${timeFormat.format(new Date(fetchedAt))}. `
            : loading
              ? 'Загружаем данные из Google Таблицы. '
              : 'Не удалось получить данные из Google Таблицы. '}
          Страница обновляется сама каждые 2 минуты.
        </p>

        <nav className="mt-8 flex flex-wrap gap-2" aria-label="Дни недели">
          {WEEKDAYS.map((day) => (
            <button
              key={day.key}
              type="button"
              aria-pressed={selectedDay === day.key}
              onClick={() => setSelectedDay(day.key)}
              className={cn(
                'min-w-12 rounded-xl border px-3 py-2 text-sm font-bold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none sm:px-4',
                selectedDay === day.key
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <span className="sm:hidden">{day.short}</span>
              <span className="hidden sm:inline">{day.label}</span>
            </button>
          ))}
        </nav>

        <section className="mt-8" aria-labelledby="day-heading">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
                План занятий
              </p>
              <h2 id="day-heading" className="font-display text-4xl font-bold sm:text-5xl">
                {weekdayLabel(selectedDay)}
              </h2>
            </div>
            <p className="rounded-full border bg-card px-4 py-2 text-sm font-bold text-muted-foreground">
              {lessons.length} {lessonWord(lessons.length)}
            </p>
          </div>

          {loading && items.length === 0 ? (
            <div className="flex flex-col gap-3" role="status" aria-label="Загружаем уроки">
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
            </div>
          ) : lessons.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card/80 p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                  <School className="size-6" aria-hidden />
                </span>
                <div>
                  <h3 className="text-lg font-extrabold">
                    {loadError && items.length === 0
                      ? 'Не получилось открыть таблицу'
                      : 'На этот день уроки пока не добавлены'}
                  </h3>
                  <p className="mt-1 max-w-reading text-sm leading-relaxed text-muted-foreground">
                    {loadError && items.length === 0
                      ? 'Проверь, что доступ к таблице открыт для всех, у кого есть ссылка, с правом просмотра.'
                      : 'Добавь занятия в Google Таблицу. Каждая строка — один урок; день можно указать только в первой строке группы, следующие строки продолжат этот же день.'}
                  </p>
                  <a
                    href={SCHEDULE_SHEET_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-primary underline-offset-4 hover:underline"
                  >
                    Открыть таблицу <ExternalLink className="size-4" aria-hidden />
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <ol className="flex flex-col gap-3">
              {lessons.map((lesson, index) => (
                <LessonCard key={lesson.id} lesson={lesson} displayNumber={lesson.lessonNumber ?? index + 1} />
              ))}
            </ol>
          )}
        </section>

        <div className="mt-8 flex items-start gap-3 rounded-2xl border bg-card/75 p-4 text-sm text-muted-foreground">
          <CalendarDays className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <p>
            Чтобы изменить расписание, отредактируй Google Таблицу. На сайте изменения появятся
            автоматически в течение двух минут.
          </p>
        </div>
      </div>
    </div>
  )
}

function LessonCard({ lesson, displayNumber }: { lesson: ScheduleLesson; displayNumber: number }) {
  return (
    <li className="flex gap-4 rounded-2xl border bg-card p-4 shadow-sm sm:items-center sm:gap-5 sm:p-5">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-xl font-extrabold text-primary-foreground sm:size-14">
        {displayNumber}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-lg font-extrabold leading-snug text-foreground sm:text-xl">
          {lesson.subject || 'Предмет не указан'}
        </h3>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {lesson.time && <span>{lesson.time}</span>}
          {lesson.room && <span>Кабинет: {lesson.room}</span>}
          {lesson.teacher && <span>{lesson.teacher}</span>}
        </div>
      </div>
    </li>
  )
}

