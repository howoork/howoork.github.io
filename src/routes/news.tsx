import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { ExternalLink, Info, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { NewsCard, newsStyle } from '@/components/news/news-card'
import { capitalize } from '@/components/homework/subjects'
import { getNews } from '@/lib/news.functions'
import { NEWS_SHEET_URL } from '@/lib/news'
import { SCHOOL_TIMEZONE } from '@/lib/homework'
import { cn } from '@/lib/utils'

const AUTO_REFRESH_MS = 2 * 60 * 1000

export const Route = createFileRoute('/news')({
  head: () => ({ meta: [{ title: 'Информация — 5 «В»' }] }),
  loader: () => getNews(),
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

function NewsPage() {
  const { items, fetchedAt } = Route.useLoaderData()
  const router = useRouter()
  const [type, setType] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  async function refresh() {
    setRefreshing(true)
    try {
      await router.invalidate()
      toast.success('Новости обновлены из таблицы')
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
  const visible = type ? items.filter((i) => capitalize(i.type) === type) : items

  return (
    <div className="paper min-h-screen">
      <div className="mx-auto max-w-content pt-8 pb-16 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
              5 «В»
            </p>
            <h1 className="font-display text-7xl leading-none font-bold text-primary sm:text-8xl">
              Информация
            </h1>
            <p className="mt-2 text-xl font-semibold">
              <span className="marker px-1">Новости и объявления класса</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="bg-card"
            >
              <RefreshCw className={cn(refreshing && 'animate-spin motion-reduce:animate-none')} />
              Обновить
            </Button>
            <Button asChild variant="ghost">
              <a href={NEWS_SHEET_URL} target="_blank" rel="noreferrer">
                <ExternalLink />
                Таблица
              </a>
            </Button>
          </div>
        </header>
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          Данные из Google Таблицы, обновлено в {timeFormat.format(new Date(fetchedAt))}.
          Страница обновляется сама каждые 2 минуты.
        </p>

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

        <main className="mt-8">
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card/70 p-10 text-center">
              <Info className="mx-auto size-10 text-primary" aria-hidden />
              <p className="mt-3 font-display text-3xl font-bold">Новостей пока нет.</p>
              <p className="mt-2 text-muted-foreground">
                Как только в таблице появится новость, она будет здесь.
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

        <footer className="mt-16 text-sm text-muted-foreground">
          Чтобы добавить новость, впишите её строкой в{' '}
          <a
            href={NEWS_SHEET_URL}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline"
          >
            Google Таблицу
          </a>{' '}
          с колонками «Дата», «Тип», «Заголовок», «Текст» и «Ссылка» (необязательно) — на сайте
          она появится сама. Тип может быть любым: «Объявление», «Событие», «Контрольная»,
          «Экскурсия», «Праздник», «Важно»…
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
          Не получилось прочитать Google Таблицу с новостями. Проверьте, что доступ к ней открыт
          «для всех, у кого есть ссылка», и попробуйте ещё раз.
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
          <Button asChild variant="outline">
            <a href={NEWS_SHEET_URL} target="_blank" rel="noreferrer">
              <ExternalLink />
              Открыть таблицу
            </a>
          </Button>
        </div>
      </div>
    </div>
  )
}
