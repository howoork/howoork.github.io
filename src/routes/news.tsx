import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { History, Info, RefreshCw, Search } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { NewsCard, newsStyle } from '@/components/news/news-card'
import { NewsSubmissionControls } from '@/components/news/news-submission-controls'
import { capitalize } from '@/components/homework/subjects'
import { getNews } from '@/lib/news.functions'
import { SCHOOL_TIMEZONE } from '@/lib/homework'
import { cn } from '@/lib/utils'
import { getSiteUpdates, type SiteUpdate } from '@/lib/site-updates'

const AUTO_REFRESH_MS = 2 * 60 * 1000

export const Route = createFileRoute('/news')({
  head: () => ({ meta: [{ title: 'Информация — 5 «В»' }] }),
  loader: async () => {
    const [newsData, siteUpdates] = await Promise.all([
      getNews(),
      getSiteUpdates().catch(() => [] as SiteUpdate[]),
    ])
    return { ...newsData, siteUpdates }
  },
  staleTime: 0,
  pendingComponent: NewsSkeleton,
  errorComponent: NewsError,
  component: NewsPage,
})

const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: SCHOOL_TIMEZONE,
})

const updateDateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: SCHOOL_TIMEZONE,
})

function NewsPage() {
  const { items, fetchedAt, submissionsLoadError, siteUpdates } = Route.useLoaderData()
  const router = useRouter()
  const [type, setType] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  async function refresh() {
    setRefreshing(true)
    try {
      await router.invalidate()
      toast.success('Новости обновлены')
    } catch {
      toast.error('Не получилось обновить, попробуйте ещё раз')
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void router.invalidate()
    }, AUTO_REFRESH_MS)
    return () => clearInterval(interval)
  }, [router])

  const types = useMemo(
    () => [...new Set(items.map((i) => capitalize(i.type)))].sort((a, b) => a.localeCompare(b, 'ru')),
    [items],
  )
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase('ru-RU')
  const visible = items.filter((item) => {
    const matchesType = type === null || capitalize(item.type) === type
    const searchableText = [
      item.title,
      item.text,
      item.type,
      item.authorName ?? '',
      item.link,
    ]
      .join(' ')
      .toLocaleLowerCase('ru-RU')
    return matchesType && (!normalizedQuery || searchableText.includes(normalizedQuery))
  })

  return (
    <div className="paper min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-content flex-col pt-8 pb-16 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
              5 «В»
            </p>
            <h1 className="font-display text-[clamp(2.25rem,9vw,4.5rem)] leading-none font-bold text-primary sm:text-8xl">
              Информация
            </h1>
            <p className="mt-2 text-xl font-semibold">
              <span className="marker px-1">Новости и объявления класса</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NewsSubmissionControls />
            <Button
              variant="outline"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="bg-card"
            >
              <RefreshCw className={cn(refreshing && 'animate-spin motion-reduce:animate-none')} />
              Обновить
            </Button>
          </div>
        </header>
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          Обновлено в {timeFormat.format(new Date(fetchedAt))}.
          Страница обновляется сама каждые 2 минуты.
        </p>
        {submissionsLoadError && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300" role="status">
            Сейчас не удалось загрузить новости, предложенные учениками. Остальная лента доступна.
          </p>
        )}

        <div className="mt-6 max-w-2xl">
          <label htmlFor="news-search" className="sr-only">
            Поиск по новостям
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              id="news-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Поиск по новостям..."
              autoComplete="off"
              className="h-11 w-full rounded-xl border border-input bg-card pr-4 pl-10 text-sm shadow-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
        </div>

        {types.length > 1 && (
          <nav className="mt-8 flex flex-wrap gap-2" aria-label="Типы новостей">
            <TypeChip active={type === null} onClick={() => setType(null)}>
              Все новости
            </TypeChip>
            {types.map((t) => (
              <TypeChip
                key={t}
                active={type === t}
                hue={newsStyle(t).hue}
                onClick={() => setType(type === t ? null : t)}
              >
                {t}
              </TypeChip>
            ))}
          </nav>
        )}

        <main className="mt-8 flex-1">
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card/70 p-10 text-center">
              <Info className="mx-auto size-10 text-primary" aria-hidden />
              <p className="mt-3 font-display text-3xl font-bold">
                {items.length === 0 ? 'Новостей пока нет.' : 'Ничего не найдено.'}
              </p>
              <p className="mt-2 text-muted-foreground">
                {items.length === 0
                  ? 'Новые объявления появятся здесь, когда будут опубликованы.'
                  : 'Попробуйте изменить поисковый запрос или выбрать другой тип новостей.'}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {visible.map((item) => (
                <NewsCard key={item.id} item={item} />
              ))}
            </ul>
          )}
        </main>

        <section className="mt-14" aria-labelledby="site-updates-heading">
          <div className="mb-4 flex items-center gap-2">
            <History className="size-6 text-primary" aria-hidden />
            <h2 id="site-updates-heading" className="font-display text-4xl font-bold">
              История обновлений сайта
            </h2>
          </div>
          {siteUpdates.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card/70 p-5 text-sm text-muted-foreground">
              Пока нет опубликованных обновлений.
            </div>
          ) : (
            <ol className="flex flex-col gap-3">
              {siteUpdates.map((update) => (
                <li key={update.id} className="rounded-xl border bg-card p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="break-words font-bold text-primary">{update.title}</h3>
                    <time className="shrink-0 text-xs text-muted-foreground" dateTime={update.created_at}>
                      {updateDateFormat.format(new Date(update.created_at))}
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

        <footer className="mt-auto pt-2 text-sm text-violet-600">
          <a
            href="https://kostyaniche-games.github.io/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline"
          >
            
            © 2026 Kostyaniche games
          </a>
        </footer>

        
        

          
        
      </div>
    </div>
  )
}

function TypeChip({
  active,
  hue,
  onClick,
  children,
}: {
  active: boolean
  hue?: number
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none',
        active ? 'border-primary bg-secondary text-secondary-foreground' : 'hover:bg-muted',
      )}
    >
      {hue !== undefined && (
        <span
          className="size-2.5 rounded-full"
          style={{ backgroundColor: `oklch(0.65 0.16 ${hue})` }}
          aria-hidden
        />
      )}
      {children}
    </button>
  )
}

function NewsSkeleton() {
  return (
    <div className="paper min-h-screen" role="status" aria-label="Загружаем новости">
      <div className="mx-auto max-w-content pt-8 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="mt-3 h-20 w-72" />
        <Skeleton className="mt-3 h-6 w-64" />
        <div className="mt-10 flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  )
}

function NewsError({ reset }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <div className="paper flex min-h-[80vh] items-center justify-center px-4">
      <div className="max-w-reading rounded-2xl border bg-card p-8 text-center shadow-sm">
        <h1 className="font-display text-5xl font-bold text-primary">Ой, новости не загрузились</h1>
        <p className="mt-3 text-muted-foreground">
          Не удалось загрузить новости. Попробуйте ещё раз чуть позже.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              reset()
              void router.invalidate()
            }}
          >
            <RefreshCw />
            Попробовать снова
          </Button>
        </div>
      </div>
    </div>
  )
}
