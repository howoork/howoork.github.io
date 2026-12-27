import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { CalendarDays, Copy, RefreshCw, Search, Sparkles, Star, X } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { HomeworkCard } from '@/components/homework/homework-card'
import { SubmissionControls } from '@/components/homework/submission-controls'
import { capitalize, subjectStyle } from '@/components/homework/subjects'
import { useDone } from '@/components/homework/use-done'
import { useFavorites } from '@/components/homework/use-favorites'
import { getHomework } from '@/lib/homework.functions'
import {
  SCHOOL_TIMEZONE,
  daysBetween,
  doneKey,
  todayIso,
  type HomeworkItem,
} from '@/lib/homework'
import { copyTextToClipboard } from '@/lib/copy-to-clipboard'
import { cn } from '@/lib/utils'

const AUTO_REFRESH_MS = 2 * 60 * 1000

export const Route = createFileRoute('/homework')({
  head: () => ({ meta: [{ title: 'Всё ДЗ — 5 «В»' }] }),
  loader: () => getHomework(),
  staleTime: 0,
  pendingComponent: HomeSkeleton,
  errorComponent: HomeError,
  component: Home,
})

type View = 'upcoming' | 'past' | 'all'

const VIEWS: Array<{ id: View; label: string }> = [
  { id: 'upcoming', label: 'Ближайшее' },
  { id: 'past', label: 'Прошедшее' },
  { id: 'all', label: 'Всё' },
]

type DayGroup = { key: string; date: string | null; items: HomeworkItem[] }

function groupByDay(items: HomeworkItem[], order: 'asc' | 'desc'): DayGroup[] {
  const groups = new Map<string, DayGroup>()
  for (const item of items) {
    const key = item.date ?? 'no-date'
    const group = groups.get(key) ?? { key, date: item.date, items: [] }
    group.items.push(item)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => {
    if (!a.date) return 1
    if (!b.date) return -1
    return order === 'asc' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)
  })
}

function relativeDay(date: string, today: string): string {
  const diff = daysBetween(today, date)
  if (diff === 0) return 'сегодня'
  if (diff === 1) return 'завтра'
  if (diff === 2) return 'послезавтра'
  if (diff === -1) return 'вчера'
  if (diff > 0) return `через ${diff} ${plural(diff, 'день', 'дня', 'дней')}`
  return `${-diff} ${plural(-diff, 'день', 'дня', 'дней')} назад`
}

function normalizeSearchText(value: string): string {
  return value
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

const dayFormat = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: SCHOOL_TIMEZONE,
})

function Home() {
  const { items, fetchedAt, submissionsLoadError } = Route.useLoaderData()
  const router = useRouter()
  const { done, toggle } = useDone()
  const { favorites, toggle: toggleFavorite } = useFavorites()
  const [view, setView] = useState<View>('upcoming')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [hideDone, setHideDone] = useState(false)
  const [subject, setSubject] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const today = todayIso()

  async function refresh(manual: boolean) {
    setRefreshing(true)
    try {
      await router.invalidate()
      if (manual) toast.success('Домашнее задание обновлено')
    } catch {
      if (manual) toast.error('Не получилось обновить, попробуйте ещё раз')
    } finally {
      setRefreshing(false)
    }
  }

  // Keep the homework list in sync while the page is open.
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void router.invalidate()
    }, AUTO_REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void router.invalidate()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [router])

  const subjects = useMemo(
    () => [...new Set(items.map((i) => i.subject))].sort((a, b) => a.localeCompare(b, 'ru')),
    [items],
  )

  const normalizedSearch = normalizeSearchText(searchQuery)

  const groups = useMemo(() => {
    const filtered = items.filter((item) => {
      if (subject && item.subject !== subject) return false
      const key = doneKey(item)
      if (favoritesOnly && !favorites[key]) return false
      if (hideDone && done[key]) return false

      // A search is intended to find relevant, current homework only.
      // Unknown dates and past assignments are excluded while searching.
      if (normalizedSearch) {
        if (!item.date || item.date < today) return false
        const searchableText = normalizeSearchText(`${item.subject} ${item.task}`)
        const terms = normalizedSearch.split(' ')
        return terms.every((term) => searchableText.includes(term))
      }

      if (view === 'upcoming') return !item.date || item.date >= today
      if (view === 'past') return !!item.date && item.date < today
      return true
    })
    return groupByDay(filtered, normalizedSearch || view !== 'past' ? 'asc' : 'desc')
  }, [items, subject, view, today, normalizedSearch, favoritesOnly, favorites, hideDone, done])

  const visibleCount = groups.reduce((total, group) => total + group.items.length, 0)

  // The banner shows homework for tomorrow (or the next school day after it):
  // today's homework has already been handed in.
  const upcoming = items.filter((i) => i.date && i.date > today)
  const nextDate = upcoming.map((i) => i.date!).sort()[0]
  const nextItems = nextDate ? upcoming.filter((i) => i.date === nextDate) : []
  const nextLeft = nextItems.filter((i) => !done[doneKey(i)]).length

  async function copyDayHomework(date: string) {
    const dayItems = items.filter((item) => item.date === date)
    if (dayItems.length === 0) {
      toast.error('На этот день нет заданий для копирования.')
      return
    }

    const dateLabel = capitalize(dayFormat.format(new Date(date + 'T00:00:00.000Z')))
    const taskLines = dayItems.map((item, index) => {
      const task = item.task.trim()
      const formattedTask = task
        ? task.split('\\n').map((line) => `   ${line}`).join('\\n')
        : '   Задание не указано'
      return `${index + 1}. ${capitalize(item.subject)}\\n${formattedTask}`
    })
    const text = [`Домашнее задание — ${dateLabel}`, '', ...taskLines].join('\\n\\n')

    try {
      await copyTextToClipboard(text)
      toast.success('Домашнее задание за день скопировано')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось скопировать домашнее задание.')
    }
  }

  return (
    <div className="paper flex min-h-screen flex-col">
      <div className="mx-auto flex w-full max-w-content flex-1 flex-col pt-8 pb-16 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
              Дневник класса
            </p>
            <h1 className="font-display text-7xl leading-none font-bold text-primary sm:text-8xl">
              5 «В»
            </h1>
            <p className="mt-2 text-xl font-semibold">
              <span className="marker px-1">Домашнее задание</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SubmissionControls subjects={subjects} today={todayIso()} />
            <Button
              variant="outline"
              onClick={() => void refresh(true)}
              disabled={refreshing}
              className="bg-card"
            >
              <RefreshCw className={cn(refreshing && 'animate-spin motion-reduce:animate-none')} />
              Обновить
            </Button>
          </div>
        </header>
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          Домашнее задание обновлено в {timeFormat.format(new Date(fetchedAt))}.
          Страница обновляется сама каждые 2 минуты.
        </p>
        {submissionsLoadError && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300" role="status">
            Сейчас не удалось загрузить задания, предложенные учениками. Остальные разделы сайта продолжают работать.
          </p>
        )}

        <NextUp date={nextDate} today={today} count={nextItems.length} left={nextLeft} />

        <nav className="mt-10 flex flex-col gap-4" aria-label="Фильтры">
          <div className="relative w-full max-w-xl">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <label htmlFor="homework-search" className="sr-only">
              Поиск по актуальным домашним заданиям
            </label>
            <Input
              id="homework-search"
              type="text"
              value={searchQuery}
              onChange={(event) => {
                const value = event.target.value
                setSearchQuery(value)
                if (value.trim()) setView('upcoming')
              }}
              placeholder="Найти задание"
              autoComplete="off"
              className="h-11 rounded-xl bg-card pl-10 pr-10 shadow-sm"
            />
            {searchQuery && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-1 -translate-y-1/2"
                aria-label="Очистить поиск"
                title="Очистить поиск"
              >
                <X />
              </Button>
            )}
          </div>
          {normalizedSearch && (
            <p className="text-sm text-muted-foreground" role="status">
              Поиск показывает задания на сегодня и будущие даты.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex w-fit rounded-xl border bg-card p-1 shadow-sm">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={normalizedSearch ? v.id === 'upcoming' : view === v.id}
                  disabled={!!normalizedSearch && v.id !== 'upcoming'}
                  onClick={() => setView(v.id)}
                  className={cn(
                    'rounded-lg px-4 py-2 text-sm font-bold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none',
                    view === v.id && !normalizedSearch
                      ? 'bg-primary text-primary-foreground'
                      : normalizedSearch && v.id === 'upcoming'
                        ? 'bg-primary text-primary-foreground'
                        : normalizedSearch && v.id !== 'upcoming'
                          ? 'cursor-not-allowed text-muted-foreground/50'
                          : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-pressed={favoritesOnly}
              onClick={() => setFavoritesOnly((value) => !value)}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none',
                favoritesOnly
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Star className={cn('size-4', favoritesOnly && 'fill-current')} aria-hidden />
              Избранное
            </button>
            <label
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm font-semibold shadow-sm"
              htmlFor="hide-completed-homework"
            >
              <Switch
                id="hide-completed-homework"
                checked={hideDone}
                onCheckedChange={setHideDone}
              />
              <span>Скрыть выполненное</span>
            </label>
          </div>
          {subjects.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <SubjectChip active={subject === null} onClick={() => setSubject(null)}>
                Все предметы
              </SubjectChip>
              {subjects.map((s) => (
                <SubjectChip
                  key={s}
                  active={subject === s}
                  hue={subjectStyle(s).hue}
                  onClick={() => setSubject(subject === s ? null : s)}
                >
                  {capitalize(s)}
                </SubjectChip>
              ))}
            </div>
          )}
        </nav>

        <main className="mt-8 flex-1">
          {normalizedSearch && groups.length > 0 && (
            <p
              className="mb-5 text-sm font-semibold text-muted-foreground"
              role="status"
              aria-live="polite"
            >
              Найдено {visibleCount} {plural(visibleCount, 'задание', 'задания', 'заданий')}
            </p>
          )}
          {groups.length === 0 ? (
            <EmptyState
              view={view}
              filtered={subject !== null || favoritesOnly || hideDone}
              searchQuery={searchQuery.trim()}
              favoritesOnly={favoritesOnly}
              hideDone={hideDone}
            />
          ) : (
            <div className="flex flex-col gap-10">
              {groups.map((group) => (
                <section key={group.key} aria-labelledby={`day-${group.key}`}>
                  <h2
                    id={`day-${group.key}`}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
                  >
                    <span className="font-display text-4xl font-bold">
                      {group.date
                        ? capitalize(dayFormat.format(new Date(group.date)))
                        : 'Без даты'}
                    </span>
                    {group.date && (
                      <>
                        <span
                          className={cn(
                            'rounded-full px-3 py-0.5 text-sm font-bold',
                            group.date === nextDate
                              ? 'bg-accent text-accent-foreground'
                              : 'bg-secondary text-secondary-foreground',
                          )}
                        >
                          {relativeDay(group.date, today)}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 bg-card"
                          onClick={() => void copyDayHomework(group.date!)}
                          title="Скопировать всё домашнее задание на этот день"
                          aria-label={`Скопировать всё домашнее задание на ${dayFormat.format(new Date(group.date + 'T00:00:00.000Z'))}`}
                        >
                          <Copy className="size-3.5" aria-hidden />
                          Копировать
                        </Button>
                      </>
                    )}
                  </h2>
                  <ul className="mt-3 flex flex-col gap-3">
                    {group.items.map((item) => (
                      <HomeworkCard
                        key={item.id}
                        item={item}
                        done={!!done[doneKey(item)]}
                        favorite={!!favorites[doneKey(item)]}
                        onToggleFavorite={(value) => toggleFavorite(doneKey(item), value)}
                        highlightTomorrow={
                          !!item.date &&
                          daysBetween(today, item.date) === 1 &&
                          !done[doneKey(item)]
                        }
                        onToggle={(value) => toggle(doneKey(item), value)}
                      />
                    ))}
                  </ul>
                  {!group.date && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Дата задания указана некорректно: «{group.items[0].rawDate || 'пусто'}». Лучше
                      писать так: 19.10.2026.
                    </p>
                  )}
                </section>
              ))}
            </div>
          )}
        </main>

        <footer className="mt-auto space-y-2 text-sm">
         Галочки «сделал» видны только вам.
        </footer>
        <footer className="mt-2 text-sm text-violet-600">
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

function NextUp({
  date,
  today,
  count,
  left,
}: {
  date: string | undefined
  today: string
  count: number
  left: number
}) {
  if (!date) {
    return (
      <div className="mt-8 flex items-center gap-4 rounded-2xl border bg-card p-6 shadow-sm">
        <Sparkles className="size-8 shrink-0 text-primary" aria-hidden />
        <p className="text-lg font-semibold">Новых заданий пока нет. Можно отдыхать!</p>
      </div>
    )
  }
  return (
    <div className="mt-8 flex flex-col gap-4 rounded-2xl bg-primary p-6 text-primary-foreground shadow-md sm:flex-row sm:items-center">
      <CalendarDays className="size-10 shrink-0 opacity-80" aria-hidden />
      <div className="flex-1">
        <p className="text-sm font-bold tracking-wide uppercase opacity-80">
          Ближайшее — {relativeDay(date, today)}
        </p>
        <p className="font-display text-4xl font-bold">
          {capitalize(dayFormat.format(new Date(date)))}
        </p>
      </div>
      <p className="text-lg font-bold">
        {left === 0
          ? 'Всё сделано! 🎉'
          : `Осталось ${left} из ${count} ${plural(count, 'задания', 'заданий', 'заданий')}`}
      </p>
    </div>
  )
}

function SubjectChip({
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

function EmptyState({
  view,
  filtered,
  searchQuery,
  favoritesOnly,
  hideDone,
}: {
  view: View
  filtered: boolean
  searchQuery: string
  favoritesOnly: boolean
  hideDone: boolean
}) {
  const text = searchQuery
    ? `По запросу «${searchQuery}» на сегодня и будущие даты заданий не найдено.`
    : favoritesOnly && hideDone
      ? 'В избранном нет невыполненных заданий.'
      : favoritesOnly
        ? 'В избранном пока нет заданий.'
        : hideDone
          ? 'Невыполненных заданий нет. Похоже, вы уже всё сделали!'
          : view === 'past'
            ? 'Прошедших заданий пока нет.'
            : view === 'upcoming'
              ? 'На ближайшие дни ничего не задано.'
              : 'Заданий пока нет.'
  return (
    <div className="rounded-2xl border border-dashed bg-card/70 p-10 text-center">
      <p className="font-display text-3xl font-bold">{text}</p>
      {searchQuery ? (
        <p className="mt-2 text-muted-foreground">
          Попробуйте изменить запрос или очистить поиск.
        </p>
      ) : favoritesOnly ? (
        <p className="mt-2 text-muted-foreground">
          Добавляйте задания в избранное с помощью звёздочки на карточке.
        </p>
      ) : hideDone ? (
        <p className="mt-2 text-muted-foreground">
          Выключите «Скрыть выполненное», чтобы снова увидеть выполненные задания.
        </p>
      ) : filtered ? (
        <p className="mt-2 text-muted-foreground">Попробуйте выбрать «Все предметы».</p>
      ) : null}
    </div>
  )
}

function HomeSkeleton() {
  return (
    <div className="paper min-h-screen" role="status" aria-label="Загружаем домашку">
      <div className="mx-auto max-w-content pt-8 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-20 w-48" />
        <Skeleton className="mt-3 h-6 w-56" />
        <Skeleton className="mt-8 h-28 w-full rounded-2xl" />
        <Skeleton className="mt-10 h-10 w-72 rounded-xl" />
        <div className="mt-8 flex flex-col gap-3">
          <Skeleton className="h-9 w-64" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  )
}

function HomeError({ reset }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <div className="paper flex min-h-screen items-center justify-center px-4">
      <div className="max-w-reading rounded-2xl border bg-card p-8 text-center shadow-sm">
        <h1 className="font-display text-5xl font-bold text-primary">Ой, домашка не загрузилась</h1>
        <p className="mt-3 text-muted-foreground">
          Не удалось загрузить список домашнего задания. Попробуйте ещё раз чуть позже.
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
