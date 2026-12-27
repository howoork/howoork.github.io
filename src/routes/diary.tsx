import { useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Copy, MapPin, RefreshCw, Sparkles } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { HomeworkCard } from '@/components/homework/homework-card'
import { useDone } from '@/components/homework/use-done'
import { getHomework } from '@/lib/homework.functions'
import { doneKey, todayIso, type HomeworkItem } from '@/lib/homework'
import { copyTextToClipboard } from '@/lib/copy-to-clipboard'
import { getSchoolTimetable, WEEKDAYS } from '@/lib/school-timetable'

export const Route = createFileRoute('/diary')({
  head: () => ({ meta: [{ title: 'Дневник — 5 «В»' }] }),
  loader: async () => {
    const [homeworkResult, timetableResult] = await Promise.all([
      getHomework().then((value) => ({ value, failed: false })).catch(() => ({
        value: { items: [] as HomeworkItem[], fetchedAt: new Date().toISOString(), submissionsLoadError: true },
        failed: true,
      })),
      getSchoolTimetable().then((value) => ({ value, failed: false })).catch(() => ({
        value: [],
        failed: true,
      })),
    ])
    return {
      items: homeworkResult.value.items,
      homeworkLoadError: homeworkResult.failed,
      submissionsLoadError: homeworkResult.value.submissionsLoadError,
      timetable: timetableResult.value,
      timetableLoadError: timetableResult.failed,
    }
  },
  staleTime: 0,
  pendingComponent: DiarySkeleton,
  component: DiaryPage,
})

function addDays(date: string, days: number): string {
  const value = new Date(date + 'T00:00:00.000Z')
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

function startOfWeek(date: string): string {
  const day = new Date(date + 'T00:00:00.000Z').getUTCDay()
  return addDays(date, -((day + 6) % 7))
}

function weekdayNumber(date: string): number {
  const day = new Date(date + 'T00:00:00.000Z').getUTCDay()
  return day === 0 ? 7 : day
}

const longDateFormat = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

const shortDateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})

function DiaryPage() {
  const { items, homeworkLoadError, submissionsLoadError, timetable, timetableLoadError } = Route.useLoaderData()
  const router = useRouter()
  const { done, toggle } = useDone()
  const today = todayIso()
  const [selectedDate, setSelectedDate] = useState(today)
  const [refreshing, setRefreshing] = useState(false)

  const weekStart = startOfWeek(selectedDate)
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart],
  )
  const selectedWeekday = weekdayNumber(selectedDate)
  const lessons = timetable
    .filter((lesson) => lesson.weekday === selectedWeekday)
    .sort((a, b) => a.lesson_number - b.lesson_number)
  const homework = items.filter((item) => item.date === selectedDate)

  async function copySelectedDay() {
    const dateLabel = longDateFormat.format(new Date(selectedDate + 'T00:00:00.000Z'))
    const sections = [`Расписание и домашнее задание — ${dateLabel}`, '', 'РАСПИСАНИЕ УРОКОВ']

    if (timetableLoadError) {
      sections.push('Не удалось загрузить расписание.')
    } else if (lessons.length === 0) {
      sections.push('Расписание на этот день пока не добавлено.')
    } else {
      sections.push(...lessons.map((lesson) => {
        const time = `${lesson.starts_at.slice(0, 5)}–${lesson.ends_at.slice(0, 5)}`
        const classroom = lesson.classroom ? ` · Каб. ${lesson.classroom}` : ''
        return `${lesson.lesson_number}. ${lesson.subject}\\n   ${time}${classroom}`
      }))
    }

    sections.push('', 'ДОМАШНЕЕ ЗАДАНИЕ')
    if (homeworkLoadError) {
      sections.push('Не удалось загрузить домашнее задание.')
    } else if (homework.length === 0) {
      sections.push('На эту дату домашнее задание не добавлено.')
    } else {
      sections.push(...homework.map((item, index) => {
        const task = item.task.trim()
        const formattedTask = task
          ? task.split('\\n').map((line) => `   ${line}`).join('\\n')
          : '   Задание не указано'
        return `${index + 1}. ${item.subject}\\n${formattedTask}`
      }))
    }

    try {
      await copyTextToClipboard(sections.join('\\n\\n'))
      toast.success('Расписание и домашнее задание скопированы')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось скопировать дневник.')
    }
  }

  async function refresh() {
    setRefreshing(true)
    try {
      await router.invalidate()
      toast.success('Дневник обновлён')
    } catch {
      toast.error('Не удалось обновить дневник')
    } finally {
      setRefreshing(false)
    }
  }

  const weekLabel =
    shortDateFormat.format(new Date(weekDays[0] + 'T00:00:00.000Z')) +
    ' — ' +
    shortDateFormat.format(new Date(weekDays[6] + 'T00:00:00.000Z'))

  return (
    <div className="paper flex min-h-screen flex-col">
      <div className="mx-auto flex w-full max-w-content flex-1 flex-col pt-8 pb-16 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold tracking-widest text-muted-foreground uppercase">Школьный дневник</p>
            <h1 className="font-display text-7xl leading-none font-bold text-primary sm:text-8xl">Дневник</h1>
            <p className="mt-2 text-lg font-semibold">Расписание и домашнее задание по дням</p>
          </div>
          <Button type="button" variant="outline" onClick={() => void refresh()} disabled={refreshing} className="bg-card">
            <RefreshCw className={refreshing ? 'animate-spin' : ''} />
            Обновить
          </Button>
        </header>

        <section className="mt-8 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="size-5 text-primary" />
              <h2 className="text-lg font-extrabold">Календарь</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="icon-sm" variant="outline" aria-label="Предыдущая неделя" title="Предыдущая неделя" onClick={() => setSelectedDate(addDays(selectedDate, -7))}>
                <ChevronLeft />
              </Button>
              <span className="min-w-28 text-center text-sm font-bold">{weekLabel}</span>
              <Button type="button" size="icon-sm" variant="outline" aria-label="Следующая неделя" title="Следующая неделя" onClick={() => setSelectedDate(addDays(selectedDate, 7))}>
                <ChevronRight />
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setSelectedDate(today)}>Сегодня</Button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-1.5 sm:gap-2">
            {weekDays.map((date) => {
              const dayNumber = weekdayNumber(date)
              const weekday = WEEKDAYS.find((item) => item.value === dayNumber)!
              const isSelected = selectedDate === date
              const isToday = today === date
              const homeworkCount = items.filter((item) => item.date === date).length
              const lessonCount = timetable.filter((lesson) => lesson.weekday === dayNumber).length
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => setSelectedDate(date)}
                  aria-pressed={isSelected}
                  className={
                    'flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:py-3 ' +
                    (isSelected ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'bg-background text-foreground hover:bg-muted')
                  }
                >
                  <span className={'text-[10px] font-extrabold sm:text-xs ' + (isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{weekday.short}</span>
                  <span className="text-lg font-extrabold leading-none sm:text-xl">{Number(date.slice(8, 10))}</span>
                  <span className="flex h-1.5 items-center gap-0.5">
                    {homeworkCount > 0 && <span className={'size-1.5 rounded-full ' + (isSelected ? 'bg-primary-foreground' : 'bg-amber-500')} />}
                    {lessonCount > 0 && <span className={'size-1.5 rounded-full ' + (isSelected ? 'bg-primary-foreground/65' : 'bg-primary')} />}
                  </span>
                  {isToday && <span className={'text-[9px] font-bold ' + (isSelected ? 'text-primary-foreground' : 'text-primary')}>сегодня</span>}
                </button>
              )
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Точка под датой показывает, что на этот день есть домашнее задание или уроки.</p>
        </section>

        <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-4xl font-bold text-primary sm:text-5xl">
              {longDateFormat.format(new Date(selectedDate + 'T00:00:00.000Z'))}
            </h2>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="bg-card" onClick={() => void copySelectedDay()}>
                <Copy className="size-3.5" aria-hidden />
                Копировать день
              </Button>
              {selectedDate === today && <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">Сегодня</span>}
            </div>
          </div>

          {timetableLoadError && (
            <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200" role="alert">
              Не удалось загрузить расписание. Попробуй обновить страницу.
            </p>
          )}

          <div className="mt-5">
            <div className="mb-3 flex items-center gap-2">
              <Clock className="size-5 text-primary" />
              <h3 className="text-xl font-extrabold">Расписание уроков</h3>
            </div>
            {lessons.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card/70 p-5 text-sm text-muted-foreground">
                На этот день расписание пока не добавлено.
              </div>
            ) : (
              <ol className="flex flex-col gap-2">
                {lessons.map((lesson) => (
                  <li key={lesson.id} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-3 shadow-sm sm:p-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 font-extrabold text-primary">{lesson.lesson_number}</span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-base font-extrabold">{lesson.subject}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><Clock className="size-3" />{lesson.starts_at.slice(0, 5)}–{lesson.ends_at.slice(0, 5)}</span>
                        {lesson.classroom && <span className="inline-flex items-center gap-1"><MapPin className="size-3" />Каб. {lesson.classroom}</span>}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="mt-8">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="size-5 text-primary" />
              <h3 className="text-xl font-extrabold">Домашнее задание</h3>
              <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-bold text-secondary-foreground">{homework.length}</span>
            </div>

            {homeworkLoadError ? (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
                Не удалось получить домашнее задание. Остальные части дневника продолжают работать.
              </p>
            ) : homework.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card/70 p-5 text-sm text-muted-foreground">
                На эту дату домашнее задание пока не добавлено.
              </div>
            ) : (
              <>
                {submissionsLoadError && <p className="mb-3 text-xs text-muted-foreground">Предложения учеников временно не загрузились.</p>}
                <ul className="flex flex-col gap-3">
                  {homework.map((item) => (
                    <HomeworkCard
                      key={item.id}
                      item={item}
                      done={!!done[doneKey(item)]}
                      highlightTomorrow={item.date === addDays(today, 1) && !done[doneKey(item)]}
                      onToggle={(value) => toggle(doneKey(item), value)}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        <footer className="mt-auto pt-8 text-sm text-violet-600">
          <a href="https://kostyaniche-games.github.io/" target="_blank" rel="noopener noreferrer" className="hover:underline">
            © 2026 Kostyaniche games
          </a>
        </footer>
      </div>
    </div>
  )
}

function DiarySkeleton() {
  return (
    <div className="paper min-h-screen" role="status" aria-label="Загружаем дневник">
      <div className="mx-auto max-w-content pt-8 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-16 w-52" />
        <Skeleton className="mt-7 h-36 w-full rounded-2xl" />
        <Skeleton className="mt-8 h-56 w-full rounded-2xl" />
      </div>
    </div>
  )
}
