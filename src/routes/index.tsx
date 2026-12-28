import { useEffect, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, ArrowUpRight, CalendarDays, Github, Globe, History, Info, NotebookPen, Quote, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { HomeworkCard } from '@/components/homework/homework-card'
import { capitalize } from '@/components/homework/subjects'
import { useDone } from '@/components/homework/use-done'
import { NewsCard } from '@/components/news/news-card'
import { getHomework } from '@/lib/homework.functions'
import { getNews } from '@/lib/news.functions'
import { daysBetween, doneKey, todayIso } from '@/lib/homework'
import { getDailyQuote } from '@/lib/daily-quotes'
import { getSiteUpdates, type SiteUpdate } from '@/lib/site-updates'

export const Route = createFileRoute('/')({
  // One sheet being unavailable should not break the whole home page.
  loader: async () => {
    const [homework, news, siteUpdates] = await Promise.all([
      getHomework().catch(() => null),
      getNews().catch(() => null),
      getSiteUpdates().catch(() => [] as SiteUpdate[]),
    ])
    return { homework, news, siteUpdates }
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
  const { homework, news, siteUpdates } = Route.useLoaderData()
  const { done, toggle } = useDone()
  const [showLatestUpdate, setShowLatestUpdate] = useState(false)
  const [installPromptResolved, setInstallPromptResolved] = useState(false)
  const latestUpdate = siteUpdates[0] ?? null
  const today = todayIso()

  useEffect(() => {
    const resolvedKey = 'howork-app-install-prompt-resolved-v1'
    try {
      if (window.localStorage.getItem(resolvedKey) === 'done') {
        setInstallPromptResolved(true)
      }
    } catch {
      // The install component will release the announcement through its event.
    }

    const handleInstallPromptResolved = () => setInstallPromptResolved(true)
    window.addEventListener('howork-install-prompt-resolved', handleInstallPromptResolved)
    return () => {
      window.removeEventListener('howork-install-prompt-resolved', handleInstallPromptResolved)
    }
  }, [])

  useEffect(() => {
    if (!installPromptResolved || !latestUpdate) return

    try {
      const seenUpdateId = window.localStorage.getItem('howork:last-seen-site-update')
      if (seenUpdateId !== latestUpdate.id) setShowLatestUpdate(true)
    } catch {
      // Storage may be unavailable in private or restricted browser modes.
      setShowLatestUpdate(true)
    }
  }, [installPromptResolved, latestUpdate?.id])

  function acknowledgeLatestUpdate() {
    if (latestUpdate) {
      try {
        window.localStorage.setItem('howork:last-seen-site-update', latestUpdate.id)
      } catch {
        // Keep the dialog usable even when browser storage is blocked.
      }
    }
    setShowLatestUpdate(false)
  }

  const items = homework?.items ?? []
  const future = items.filter((i) => i.date && i.date > today)
  const nextDate = future.map((i) => i.date!).sort()[0]
  const nextItems = nextDate ? future.filter((i) => i.date === nextDate) : []
  const left = nextItems.filter((i) => !done[doneKey(i)]).length
  const latestNews = (news?.items ?? []).slice(0, 3)

  return (
    <div className="paper min-h-screen">
      <Dialog
        open={showLatestUpdate && latestUpdate !== null}
        onOpenChange={(open) => {
          if (!open) acknowledgeLatestUpdate()
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-5 text-primary" aria-hidden />
              Что нового?
            </DialogTitle>
            <DialogDescription>Вышло обновление сайта!</DialogDescription>
          </DialogHeader>
          {latestUpdate && (
            <div className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="break-words font-bold text-primary">{latestUpdate.title}</h3>
                <time
                  className="shrink-0 text-xs text-muted-foreground"
                  dateTime={latestUpdate.created_at}
                >
                  {longDate.format(new Date(latestUpdate.created_at))}
                </time>
              </div>
              <p className="mt-2 break-words whitespace-pre-wrap text-sm leading-relaxed">
                {latestUpdate.description}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" className="w-full sm:w-auto" onClick={acknowledgeLatestUpdate}>
              ОК
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
            Здесь всё самое нужное для нашего класса: домашнее задание на завтра, весь список
            ДЗ и свежие новости.
          </p>
        </header>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <QuickLink
            to="/homework"
            icon={<NotebookPen className="size-6" aria-hidden />}
            title="Смотрите всё ДЗ"
            text="Задания по дням и предметам, с галочками «сделал»"
          />
          <QuickLink
            to="/news"
            icon={<Info className="size-6" aria-hidden />}
            title="Информация"
            text="Объявления, события, контрольные и другие новости класса"
          />
        </div>

        <section className="mt-6" aria-label="Цитата дня">
          <div className="flex items-start gap-3 rounded-xl border bg-card/85 px-4 py-3 shadow-sm sm:items-center">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
              <Quote className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[0.7rem] leading-none font-extrabold tracking-wider text-muted-foreground uppercase">
                Цитата дня
              </p>
              <p className="mt-1 text-base leading-snug font-semibold">
                «{getDailyQuote(today)}»
              </p>
            </div>
          </div>
        </section>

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
            <Notice>Новостей пока нет — новые объявления появятся здесь после публикации.</Notice>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {latestNews.map((item) => (
                <NewsCard key={item.id} item={item} compact />
              ))}
            </ul>
          )}
        </section>

        <section className="mt-14" aria-labelledby="home-site-updates-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="size-6 text-primary" aria-hidden />
              <h2 id="home-site-updates-heading" className="font-display text-4xl font-bold">
                История обновлений сайта
              </h2>
            </div>
            <Button asChild variant="ghost">
              <Link to="/news">
                Все обновления
                <ArrowRight />
              </Link>
            </Button>
          </div>
          {siteUpdates.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card/70 p-5 text-sm text-muted-foreground">
              Пока нет опубликованных обновлений.
            </div>
          ) : (
            <ol className="flex flex-col gap-3">
              {siteUpdates.slice(0, 3).map((update) => (
                <li key={update.id} className="rounded-xl border bg-card p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="break-words font-bold text-primary">{update.title}</h3>
                    <time
                      className="shrink-0 text-xs text-muted-foreground"
                      dateTime={update.created_at}
                    >
                      {longDate.format(new Date(update.created_at))}
                    </time>
                  </div>
                  <p className="mt-2 break-words whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">
                    {update.description}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="mt-10 border-t border-border/70 pt-6" aria-labelledby="useful-links-heading">
          <div className="mb-3 flex items-center gap-2">
            <h2 id="useful-links-heading" className="font-display text-3xl font-bold">
              Полезные ссылки
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="https://kostyaniche-games.github.io"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-sm font-bold text-foreground shadow-sm transition-colors hover:border-primary/50 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Globe className="size-4 shrink-0 text-primary" aria-hidden />
              <span>Мой сайт</span>
              <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </a>
            <a
              href="https://github.com/howoork/howoork.github.io"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-sm font-bold text-foreground shadow-sm transition-colors hover:border-primary/50 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Github className="size-4 shrink-0 text-primary" aria-hidden />
              <span>GitHub проекта</span>
              <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </a>
          </div>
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
  to: '/homework' | '/news'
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
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="mt-12 h-12 w-64" />
        <Skeleton className="mt-4 h-24 w-full rounded-2xl" />
      </div>
    </div>
  )
}
