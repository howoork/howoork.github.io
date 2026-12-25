import {
  AlertTriangle,
  CalendarHeart,
  ClipboardCheck,
  ExternalLink,
  Megaphone,
  Newspaper,
  Pin,
  PartyPopper,
  Trophy,
  Bus,
  Users,
  type LucideIcon,
} from 'lucide-react'

import type { NewsItem } from '@/lib/news'
import { capitalize } from '@/components/homework/subjects'
import { cn } from '@/lib/utils'

type NewsStyle = { icon: LucideIcon; hue: number }

const TYPES: Array<[RegExp, NewsStyle]> = [
  [/важн|срочн|внимани/, { icon: AlertTriangle, hue: 25 }],
  [/объявл/, { icon: Megaphone, hue: 262 }],
  [/контрол|тест|экзам|провер|олимпиад/, { icon: ClipboardCheck, hue: 50 }],
  [/праздн|день рожд|поздрав/, { icon: PartyPopper, hue: 330 }],
  [/событ|мероприят|концерт|меропр/, { icon: CalendarHeart, hue: 300 }],
  [/экскурс|поездк|поход|выезд/, { icon: Bus, hue: 150 }],
  [/собрани|родител/, { icon: Users, hue: 210 }],
  [/спорт|соревн|достижен|побед|награ/, { icon: Trophy, hue: 85 }],
]

export function newsStyle(type: string): NewsStyle {
  const t = type.toLowerCase()
  const match = TYPES.find(([pattern]) => pattern.test(t))
  if (match) return match[1]
  let hash = 0
  for (const ch of t) hash = (hash * 31 + ch.charCodeAt(0)) % 360
  return { icon: Newspaper, hue: hash }
}

const URL_PATTERN = /(https?:\/\/[^\s]+)/g

function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_PATTERN).map((part, i) =>
        part.match(URL_PATTERN) ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noreferrer"
            className="break-all text-primary underline underline-offset-2"
          >
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  )
}

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

export function NewsCard({ item, compact = false }: { item: NewsItem; compact?: boolean }) {
  const { icon: Icon, hue } = newsStyle(item.type)
  const dateLabel = item.date ? dateFormat.format(new Date(item.date)) : item.rawDate
  return (
    <li
      className="flex gap-4 rounded-xl border bg-card p-4 shadow-sm"
      style={{ borderLeft: `6px solid oklch(0.65 0.16 ${hue})` }}
    >
      <div
        className="flex size-11 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `oklch(0.95 0.04 ${hue})`, color: `oklch(0.45 0.16 ${hue})` }}
        aria-hidden
      >
        <Icon className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        {item.imageUrl && (
          <img
            src={item.imageUrl}
            alt={`Изображение к новости: ${item.title}`}
            loading="lazy"
            decoding="async"
            className="mb-3 max-h-72 w-full rounded-lg border object-cover"
          />
        )}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-extrabold tracking-wide uppercase">
          <span style={{ color: `oklch(0.45 0.14 ${hue})` }}>{capitalize(item.type)}</span>
          {item.isPinned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[0.7rem] font-bold tracking-normal text-primary normal-case">
              <Pin className="size-3" aria-hidden /> Закреплено
            </span>
          )}
          {dateLabel && (
            <span className="font-semibold tracking-normal text-muted-foreground normal-case">
              {dateLabel}
            </span>
          )}
        </p>
        <p className="mt-1 text-lg leading-snug font-bold break-words">{item.title}</p>
        {item.text && (
          <p
            className={cn(
              'mt-1 leading-relaxed break-words whitespace-pre-line text-foreground/85',
              compact && 'line-clamp-3',
            )}
          >
            <Linkified text={item.text} />
          </p>
        )}
        {item.authorName && (
          <p className="mt-2 text-xs font-semibold text-muted-foreground">Предложил(а): {item.authorName}</p>
        )}
        {item.link && (
          <a
            href={item.link}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-2"
          >
            <ExternalLink className="size-4" aria-hidden />
            Подробнее
          </a>
        )}
      </div>
    </li>
  )
}
