import { BadgeCheck, Copy, Star } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'

import { Checkbox } from '@/components/ui/checkbox'
import type { HomeworkItem } from '@/lib/homework'
import { cn } from '@/lib/utils'
import { capitalize, subjectStyle } from './subjects'

const URL_PATTERN = /(https?:\/\/[^\s]+)/g

function TaskText({ text }: { text: string }) {
  if (!text) return <span className="text-muted-foreground italic">Задание не указано</span>
  return (
    <>
      {text.split(URL_PATTERN).map((part, i) =>
        part.match(URL_PATTERN) ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline underline-offset-2 break-all"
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

export function HomeworkCard({
  item,
  done,
  favorite = false,
  onToggle,
  onToggleFavorite,
  highlightTomorrow,
}: {
  item: HomeworkItem
  done: boolean
  favorite?: boolean
  highlightTomorrow: boolean
  onToggle: (done: boolean) => void
  onToggleFavorite?: (favorite: boolean) => void
}) {
  const { icon: Icon, hue } = subjectStyle(item.subject)
  const checkboxId = `done-${item.id}`
  const taskText = typeof item.task === 'string' ? item.task : ''

  async function copyTask() {
    if (!taskText.trim()) return

    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        toast.error('Копирование недоступно в этом браузере')
        return
      }
      await navigator.clipboard.writeText(taskText)
      toast.success('Задание скопировано')
    } catch {
      toast.error('Не удалось скопировать задание')
    }
  }

  return (
    <li
      className={cn(
        'group relative flex gap-4 rounded-xl border bg-card p-4 shadow-sm transition-opacity motion-reduce:transition-none',
        highlightTomorrow && 'border-2 border-primary shadow-md',
        done && 'opacity-60',
      )}
      style={{ borderLeft: `6px solid oklch(0.65 0.16 ${hue})` }}
    >
      <div
        className="flex size-11 shrink-0 items-center justify-center rounded-lg"
        style={{
          backgroundColor: `oklch(0.95 0.04 ${hue})`,
          color: `oklch(0.45 0.16 ${hue})`,
        }}
        aria-hidden
      >
        <Icon className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p
            className="text-sm font-extrabold tracking-wide uppercase"
            style={{ color: `oklch(0.45 0.14 ${hue})` }}
          >
            {capitalize(item.subject)}
          </p>
          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => onToggleFavorite(!favorite)}
              title={favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
              aria-label={favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
              aria-pressed={favorite}
              className={cn(
                'inline-flex size-7 items-center justify-center rounded-md transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none',
                favorite ? 'text-amber-500' : 'text-muted-foreground/65 hover:text-foreground',
              )}
            >
              <Star className={cn('size-3.5', favorite && 'fill-current')} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void copyTask()}
            disabled={!taskText.trim()}
            title="Скопировать задание"
            aria-label={`Скопировать задание: ${item.subject}`}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground/65 transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-30 motion-reduce:transition-none"
          >
            <Copy className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <p
          className={cn(
            'mt-1 text-lg leading-snug whitespace-pre-line break-words',
            done && 'line-through decoration-2',
          )}
        >
          <TaskText text={item.task} />
        </p>
        {item.authorName && (
          <p className="mt-2 flex flex-wrap items-center gap-1 text-xs font-semibold text-muted-foreground">
            Предложил(а):
            {item.authorUsername ? (
              <Link
                to="/profile/$username"
                params={{ username: item.authorUsername }}
                className="hover:text-primary hover:underline"
              >
                {item.authorName}
              </Link>
            ) : (
              item.authorName
            )}
            {item.authorIsVerified && (
              <BadgeCheck className="size-3.5 fill-sky-500 text-white" aria-label="Подтверждённый аккаунт" />
            )}
          </p>
        )}
      </div>
      <label
        htmlFor={checkboxId}
        className="flex w-12 shrink-0 cursor-pointer flex-col items-center gap-1 self-start text-center text-xs font-semibold text-muted-foreground"
      >
        <Checkbox
          id={checkboxId}
          checked={done}
          onCheckedChange={(value) => onToggle(value === true)}
          className="size-6 min-h-6 min-w-6 max-h-6 max-w-6 shrink-0 rounded-md p-0"
          style={{ width: 24, height: 24, minWidth: 24, minHeight: 24, maxWidth: 24, maxHeight: 24, flex: '0 0 24px', aspectRatio: '1 / 1' }}
          aria-label={`Сделано: ${item.subject}`}
        />
        <span aria-hidden>{done ? 'готово' : 'сделал'}</span>
      </label>
    </li>
  )
}
