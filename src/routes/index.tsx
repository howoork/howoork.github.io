import { useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, CalendarDays, Info, NotebookPen, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { HomeworkCard } from '@/components/homework/homework-card'
import { capitalize } from '@/components/homework/subjects'
import { useDone } from '@/components/homework/use-done'
import { NewsCard } from '@/components/news/news-card'
import { getHomework } from '@/lib/homework.functions'
import { getNews } from '@/lib/news.functions'
import { daysBetween, doneKey, todayIso } from '@/lib/homework'
import { lessonWord, tomorrowWeekday, weekdayLabel, type ScheduleLesson } from '@/lib/schedule'
import { getSchedule } from '@/lib/schedule.functions'

export const Route = createFileRoute('/')({
  // One sheet being unavailable should not break the whole home page.
  loader: async () => {
    const [homework, news] = await Promise.all([
      getHomework().catch(() => null),
      getNews().catch(() => null),
    ])
    return { homework, news }
  },
  staleTime: 0,
  pendingComponent: HomeSkeleton,
  component: Home,
})

const longDate = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

function whenLabel(date: string, today: string): string {
  const diff = daysBetween(today, date)
  if (diff === 1) return 'на завтра'
  if (diff === 2) return 'на послезавтра'
  return `на ${longDate.format(new Date(date))}`
}

function Home() {
  const { homework, news } = Route.useLoaderData()
  const [scheduleItems, setScheduleItems] = useState<ScheduleLesson[]>([])
  const [scheduleLoadError, setScheduleLoadError] = useState(false)
  const { done, toggle } = useDone()
  const today = todayIso()

  useEffect(() => {
    let active = true
    const updateSchedule = async () => {
      try {
        const latest = await getSchedule()
        if (active) {
          setScheduleItems(latest.items)
          setScheduleLoadError(false)
        }
      } catch {
        if (active) setScheduleLoadError(true)
        // Keep the last known count if the spreadsheet is temporarily unavailable.
      }
    }
    void updateSchedule()
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void updateSchedule()
    }, 2 * 60 * 1000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void updateSchedule()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const items = homework?.items ?? []
  const future = items.filter((i) => i.date && i.date > today)
  const nextDate = future.map((i) => i.date!).sort()[0]
  const nextItems = nextDate ? future.filter((i) => i.date === nextDate) : []
  const left = nextItems.filter((i) => !done[doneKey(i)]).length
  const latestNews = (news?.items ?? []).slice(0, 3)
  const tomorrow = tomorrowWeekday(today)
  const tomorrowCount =
    scheduleItems.length > 0
      ? scheduleItems.filter((item) => item.day === tomorrow).length
      : null
  const tomorrowTitle =
    tomorrowCount === null
      ? scheduleLoadError ? 'Расписание недоступно' : 'Расписание на завтра'
      : tomorrowCount === 0
        ? 'Завтра уроков нет'
        : `Завтра ${tomorrowCount} ${lessonWord(tomorrowCount)}`

  return (
    <div className="paper min-h-screen">
      <div className="mx-auto max-w-content pt-8 pb-16 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <header>
          <p className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
            Сайт класса
          </p>
          <h1 className="font-display text-7xl leading-none font-bold text-primary sm:text-8xl">
            Привет, 5 «В»!
          </h1>
          <p className="mt-2 text-xl font-semibold">
            Сегодня{' '}
            <span className="marker px-1">{longDate.format(new Date(today))}</span>
          </p>
          <p className="mt-4 max-w-reading text-lg leading-relaxed text-foreground/85">
            Здесь всё самое нужное для нашего класса: расписание, домашнее задание, весь список ДЗ
            и свежие новости.
          </p>
        </header>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <QuickLink
            to="/homework"
            icon={<NotebookPen className="size-6" aria-hidden />}
            title="Смотрите всё ДЗ"
            text="Задания по дням и предметам, с галочками «сделал»"
          />
          <QuickLink
            to="/schedule"
            icon={<CalendarDays className="size-6" aria-hidden />}
            title={tomorrowTitle}
            text={
              tomorrowCount === null
                ? scheduleLoadError
                  ? `${weekdayLabel(tomorrow)} · Проверь доступ к Google Таблице`
                  : `${weekdayLabel(tomorrow)} · Количество уроков появится после заполнения таблицы`
                : `${weekdayLabel(tomorrow)} · Расписание на всю неделю`
            }
          />
          <QuickLink
            to="/news"
            icon={<Info className="size-6" aria-hidden />}
            title="Информация"
            text="Объявления, события, контрольные и другие новости класса"
          />
        </div>

        <section className="mt-12" aria-labelledby="tomorrow-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="tomorrow-heading" className="font-display text-5xl font-bold">
              ДЗ {nextDate ? whenLabel(nextDate, today) : 'на завтра'}
            </h2>
            <Button asChild variant="ghost">
              <Link to="/homework">
                Смотрите всё ДЗ
                <ArrowRight />
              </Link>
            </Button>
          </div>

          {!homework ? (
            <Notice>Не получилось загрузить домашку. Попробуйте обновить страницу.</Notice>
          ) : nextItems.length === 0 ? (
            <div className="mt-4 flex items-center gap-4 rounded-2xl border bg-card p-6 shadow-sm">
              <Sparkles className="size-8 shrink-0 text-primary" aria-hidden />
              <p className="text-lg font-semibold">Новых заданий пока нет. Можно отдыхать!</p>
            </div>
          ) : (
            <>
              <div className="mt-4 flex flex-col gap-4 rounded-2xl bg-primary p-6 text-primary-foreground shadow-md sm:flex-row sm:items-center">
                <CalendarDays className="size-10 shrink-0 opacity-80" aria-hidden />
                <p className="flex-1 font-display text-4xl font-bold">
                  {capitalize(longDate.format(new Date(nextDate!)))}
                </p>
                <p className="text-lg font-bold">
                  {left === 0
                    ? 'Всё сделано! 🎉'
                    : `Осталось ${left} из ${nextItems.length}`}
                </p>
              </div>
              <ul className="mt-3 flex flex-col gap-3">
                {nextItems.map((item) => (
                  <HomeworkCard
                    key={item.id}
                    item={item}
                    done={!!done[doneKey(item)]}
                    onToggle={(value) => toggle(doneKey(item), value)}
                  />
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="mt-14" aria-labelledby="news-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="news-heading" className="font-display text-5xl font-bold">
              Свежие новости
            </h2>
            <Button asChild variant="ghost">
              <Link to="/news">
                Вся информация
                <ArrowRight />
              </Link>
            </Button>
          </div>
          {!news ? (
            <Notice>Не получилось загрузить новости. Попробуйте обновить страницу.</Notice>
          ) : latestNews.length === 0 ? (
            <Notice>Новостей пока нет — как только они появятся в таблице, они будут здесь.</Notice>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {latestNews.map((item) => (
                <NewsCard key={item.id} item={item} compact />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function QuickLink({
  to,
  icon,
  title,
  text,
}: {
  to: '/homework' | '/news' | '/schedule'
  icon: React.ReactNode
  title: string
  text: string
}) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-4 rounded-2xl border bg-card p-5 shadow-sm transition-colors outline-none hover:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none"
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-extrabold text-primary">{title}</span>
        <span className="block text-sm text-muted-foreground">{text}</span>
      </span>
      <ArrowRight
        className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
        aria-hidden
      />
    </Link>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed bg-card/70 p-6 text-muted-foreground">
      {children}
    </div>
  )
}

function HomeSkeleton() {
  return (
    <div className="paper min-h-screen" role="status" aria-label="Загружаем главную">
      <div className="mx-auto max-w-content pt-8 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-3 h-20 w-80" />
        <Skeleton className="mt-3 h-6 w-56" />
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="mt-12 h-12 w-64" />
        <Skeleton className="mt-4 h-24 w-full rounded-2xl" />
      </div>
    </div>
  )
}
