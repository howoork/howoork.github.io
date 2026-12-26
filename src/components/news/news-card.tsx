import { useEffect, useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import {
  AlertTriangle,
  CalendarHeart,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Megaphone,
  MessageCircle,
  Newspaper,
  PartyPopper,
  Pin,
  Send,
  Trash2,
  Trophy,
  Bus,
  Users,
  BadgeCheck,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import type { NewsItem } from '@/lib/news'
import {
  deleteNewsComment,
  getNewsInteractions,
  NEWS_REACTIONS,
  setNewsReaction,
  submitNewsComment,
  type NewsInteractionSnapshot,
  type NewsReaction,
} from '@/lib/news-interactions'
import { getSignedInAccount } from '@/lib/accounts'
import { achievementStats } from '@/lib/gamification'
import { hasAdminSession } from '@/lib/submissions'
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

const commentDateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

const COMMENT_AUTHOR_STORAGE_KEY = 'vclass-news-comment-author-v1'
const NEW_NEWS_WINDOW_MS = 3 * 24 * 60 * 60 * 1000

export function NewsCard({ item, compact = false }: { item: NewsItem; compact?: boolean }) {
  const { icon: Icon, hue } = newsStyle(item.type)
  const dateLabel = item.date ? dateFormat.format(new Date(item.date)) : item.rawDate
  const anchorId = `news-${encodeURIComponent(item.id)}`
  const publishedAt = item.publishedAt ? Date.parse(item.publishedAt) : Number.NaN
  const isNew = Number.isFinite(publishedAt) && Date.now() - publishedAt >= 0 && Date.now() - publishedAt <= NEW_NEWS_WINDOW_MS
  const shouldCollapseText = item.text.length > (compact ? 140 : 280)
  const [snapshot, setSnapshot] = useState<NewsInteractionSnapshot | null>(null)
  const [interactionError, setInteractionError] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [commentAuthor, setCommentAuthor] = useState(() => {
    if (typeof window === 'undefined') return ''
    try {
      return window.localStorage.getItem(COMMENT_AUTHOR_STORAGE_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [commentBody, setCommentBody] = useState('')
  const [sendingComment, setSendingComment] = useState(false)
  const [reacting, setReacting] = useState(false)
  const [reactionsExpanded, setReactionsExpanded] = useState(false)
  const [textExpanded, setTextExpanded] = useState(false)
  const [account, setAccount] = useState(() => getSignedInAccount())
  const isAdmin = hasAdminSession()

  useEffect(() => {
    const refreshAccount = () => setAccount(getSignedInAccount())
    window.addEventListener('site-account-changed', refreshAccount)
    return () => window.removeEventListener('site-account-changed', refreshAccount)
  }, [])

  useEffect(() => {
    let active = true
    void getNewsInteractions(item.id)
      .then((result) => {
        if (active) setSnapshot(result)
      })
      .catch(() => {
        if (active) setInteractionError(true)
      })
    return () => {
      active = false
    }
  }, [item.id])

  useEffect(() => {
    if (!commentsOpen) return
    const refreshCommentAchievements = () => {
      void getNewsInteractions(item.id).then(setSnapshot).catch(() => undefined)
    }
    window.addEventListener('site-xp-changed', refreshCommentAchievements)
    return () => window.removeEventListener('site-xp-changed', refreshCommentAchievements)
  }, [commentsOpen, item.id])

  useEffect(() => {
    try {
      if (commentAuthor.trim()) {
        window.localStorage.setItem(COMMENT_AUTHOR_STORAGE_KEY, commentAuthor.trim())
      } else {
        window.localStorage.removeItem(COMMENT_AUTHOR_STORAGE_KEY)
      }
    } catch {
      // Comments remain usable when browser storage is unavailable.
    }
  }, [commentAuthor])

  useEffect(() => {
    if (window.location.hash !== `#${anchorId}`) return
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [anchorId])

  async function onCopyLink() {
    try {
      const shareUrl = new URL('/news', window.location.origin)
      shareUrl.hash = anchorId
      await navigator.clipboard.writeText(shareUrl.toString())
      toast.success('Ссылка на новость скопирована')
    } catch {
      toast.error('Не удалось скопировать ссылку')
    }
  }

  async function onReaction(reaction: NewsReaction) {
    if (reacting) return
    setReacting(true)
    try {
      const next = await setNewsReaction(item.id, snapshot?.myReaction === reaction ? null : reaction)
      setSnapshot(next)
      setInteractionError(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось сохранить реакцию')
    } finally {
      setReacting(false)
    }
  }

  async function onComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const author = commentAuthor.trim()
    const body = commentBody.trim()
    if ((!account && !author) || !body) {
      toast.error(account ? 'Напиши комментарий' : 'Укажи имя и напиши комментарий')
      return
    }
    if ((!account && author.length > 60) || body.length > 800) {
      toast.error('Имя или комментарий слишком длинные')
      return
    }
    setSendingComment(true)
    try {
      const next = await submitNewsComment(item.id, account?.display_name ?? author, body)
      setSnapshot(next)
      setCommentBody('')
      setInteractionError(false)
      toast.success('Комментарий добавлен')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось отправить комментарий')
    } finally {
      setSendingComment(false)
    }
  }

  async function onDeleteComment(commentId: string) {
    try {
      const next = await deleteNewsComment(item.id, commentId)
      setSnapshot(next)
      toast.success('Комментарий удалён')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось удалить комментарий')
    }
  }

  return (
    <li
      id={anchorId}
      className="scroll-mt-24 flex gap-4 rounded-xl border bg-card p-4 shadow-sm"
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
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-extrabold tracking-wide uppercase">
          <span style={{ color: `oklch(0.45 0.14 ${hue})` }}>{capitalize(item.type)}</span>
          {dateLabel && (
            <span className="font-semibold tracking-normal text-muted-foreground normal-case">
              {dateLabel}
            </span>
          )}
          {item.isPinned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold tracking-normal text-primary normal-case">
              <Pin className="size-3" aria-hidden />
              Закреплено
            </span>
          )}
          {isNew && (
            <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-bold tracking-normal text-emerald-700 normal-case dark:text-emerald-300">
              Новое
            </span>
          )}
        </p>
        <p className="mt-1 text-lg leading-snug font-bold break-words">{item.title}</p>
        {item.imageUrl && (
          <img
            src={item.imageUrl}
            alt={`Фотография к новости: ${item.title}`}
            loading="lazy"
            className="mt-3 max-h-96 w-full rounded-lg border bg-muted object-contain"
          />
        )}
        {item.text && (
          <>
            <p
              className={cn(
                'mt-1 leading-relaxed break-words whitespace-pre-line text-foreground/85',
                !textExpanded && shouldCollapseText && (compact ? 'line-clamp-3' : 'line-clamp-5'),
              )}
            >
              <Linkified text={item.text} />
            </p>
            {shouldCollapseText && (
              <button
                type="button"
                aria-expanded={textExpanded}
                onClick={() => setTextExpanded((expanded) => !expanded)}
                className="mt-1 inline-flex min-h-8 items-center gap-1 text-sm font-semibold text-primary transition-colors hover:underline hover:underline-offset-4"
              >
                {textExpanded ? 'Свернуть' : 'Читать полностью'}
                {textExpanded ? (
                  <ChevronUp className="size-4" aria-hidden />
                ) : (
                  <ChevronDown className="size-4" aria-hidden />
                )}
              </button>
            )}
          </>
        )}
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

        <button
          type="button"
          onClick={() => void onCopyLink()}
          className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label="Скопировать ссылку на новость"
        >
          <Copy className="size-3.5" aria-hidden />
          Скопировать ссылку
        </button>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
          <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2">
            {(reactionsExpanded ? NEWS_REACTIONS : NEWS_REACTIONS.slice(0, 2)).map((reaction) => {
              const selected = snapshot?.myReaction === reaction
              const count = snapshot?.counts[reaction] ?? 0
              return (
                <button
                  key={reaction}
                  type="button"
                  aria-label={`Реакция ${reaction}, ${count}`}
                  aria-pressed={selected}
                  disabled={reacting || interactionError}
                  onClick={() => void onReaction(reaction)}
                  className={cn(
                    'inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-2.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                    selected ? 'border-primary bg-primary/10' : 'bg-muted/50 hover:bg-muted',
                  )}
                >
                  <span>{reaction}</span>
                  {count > 0 && <span className="text-xs font-semibold tabular-nums">{count}</span>}
                </button>
              )
            })}
            {NEWS_REACTIONS.length > 2 && (
              <button
                type="button"
                aria-label={reactionsExpanded ? 'Скрыть реакции' : 'Показать больше реакций'}
                aria-expanded={reactionsExpanded}
                onClick={() => setReactionsExpanded((expanded) => !expanded)}
                className="inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-dashed bg-background px-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {reactionsExpanded ? (
                  'Скрыть'
                ) : (
                  <>
                    <span className="sm:hidden">Ещё</span>
                    <span className="hidden sm:inline">Показать больше</span>
                  </>
                )}
              </button>
            )}
          </div>
          <button
            type="button"
            aria-expanded={commentsOpen}
            onClick={() => {
              const opening = !commentsOpen
              if (opening) {
                try {
                  const savedName = window.localStorage.getItem(COMMENT_AUTHOR_STORAGE_KEY)
                  if (savedName !== null) setCommentAuthor(savedName)
                } catch {
                  // The comment form remains usable when browser storage is unavailable.
                }
              }
              setCommentsOpen(opening)
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border bg-muted/50 px-3 text-sm font-semibold hover:bg-muted"
          >
            <MessageCircle className="size-4" />
            Комментарии
            <span className="text-xs tabular-nums">{snapshot?.comments.length ?? 0}</span>
          </button>
        </div>

        {interactionError && (
          <p className="mt-2 text-xs text-muted-foreground" role="status">
            Реакции и комментарии временно недоступны.
          </p>
        )}

        {commentsOpen && (
          <section
            className="mt-4 space-y-4 rounded-xl border border-border/70 bg-muted/20 p-3"
            aria-label="Комментарии к новости"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <MessageCircle className="size-4 text-primary" />
                <h3 className="text-sm font-bold">Комментарии</h3>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  {snapshot?.comments.length ?? 0}
                </span>
              </div>

              {snapshot?.comments.length ? (
                <div className="space-y-2">
                  {snapshot.comments.map((comment) => {
                    const commentAchievement = achievementStats(0, comment.xp ?? 0)
                    return (
                    <article
                      key={comment.id}
                      className="rounded-xl border border-border/70 bg-background p-3 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {comment.avatar_url ? (
                            <img
                              src={comment.avatar_url}
                              alt=""
                              className="size-9 shrink-0 rounded-full border object-cover"
                            />
                          ) : (
                            <span
                              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-extrabold text-primary"
                              aria-hidden
                            >
                              {comment.author_name.trim().charAt(0).toLocaleUpperCase('ru-RU') || '?'}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1 break-words text-sm font-bold">
                              {comment.username ? (
                                <Link
                                  to="/profile/$username"
                                  params={{ username: comment.username }}
                                  className="hover:text-primary hover:underline"
                                >
                                  {comment.display_name || comment.author_name}
                                </Link>
                              ) : (
                                comment.author_name
                              )}
                              {comment.is_verified && (
                                <BadgeCheck className="size-4 shrink-0 fill-sky-500 text-white" aria-label="Подтверждённый аккаунт" />
                              )}
                              {comment.username && (
                                <span
                                  className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs leading-none"
                                  title={`${commentAchievement.title} · ${commentAchievement.xp} XP`}
                                  aria-label={`${commentAchievement.title}, уровень ${commentAchievement.level}`}
                                >
                                  {commentAchievement.badge}
                                </span>
                              )}
                            </p>
                            <time className="text-xs text-muted-foreground" dateTime={comment.created_at}>
                              {commentDateFormat.format(new Date(comment.created_at))}
                            </time>
                          </div>
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void onDeleteComment(comment.id)}
                            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            aria-label="Удалить комментарий"
                            title="Удалить комментарий"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        )}
                      </div>
                      <p className="mt-2 break-words whitespace-pre-wrap text-sm">{comment.body}</p>
                    </article>
                    )
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-border bg-background/60 px-3 py-5 text-center text-sm text-muted-foreground">
                  Пока нет комментариев. Будь первым!
                </p>
              )}
            </div>

            <div className="rounded-xl border border-primary/30 bg-primary/[0.07] p-3 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Send className="size-4 text-primary" />
                <h3 className="text-sm font-bold">Оставить комментарий</h3>
              </div>

              <form onSubmit={(event) => void onComment(event)} className="space-y-2">
                {account ? (
                  <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm">
                    {account.avatar_url ? (
                      <img src={account.avatar_url} alt="" className="size-7 rounded-full object-cover" />
                    ) : (
                      <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 font-bold text-primary">
                        {account.display_name.charAt(0).toLocaleUpperCase('ru-RU')}
                      </span>
                    )}
                    <span className="text-muted-foreground">Комментируешь как</span>
                    <Link
                      to="/profile/$username"
                      params={{ username: account.username }}
                      className="font-bold text-foreground hover:text-primary hover:underline"
                    >
                      {account.display_name}
                    </Link>
                    {account.is_verified && <BadgeCheck className="size-4 fill-sky-500 text-white" aria-label="Подтверждённый аккаунт" />}
                  </div>
                ) : (
                  <input
                    value={commentAuthor}
                    onChange={(event) => setCommentAuthor(event.target.value)}
                    maxLength={60}
                    placeholder="Твоё имя"
                    aria-label="Твоё имя для комментария"
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    required
                  />
                )}
                <textarea
                  value={commentBody}
                  onChange={(event) => setCommentBody(event.target.value)}
                  maxLength={800}
                  rows={3}
                  placeholder="Написать комментарий..."
                  aria-label="Текст комментария"
                  className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  required
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">{commentBody.length}/800</span>
                  <button
                    type="submit"
                    disabled={sendingComment || (!account && !commentAuthor.trim()) || !commentBody.trim()}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="size-4" />
                    {sendingComment ? 'Отправляем…' : 'Отправить'}
                  </button>
                </div>
              </form>
            </div>
          </section>
        )}
      </div>
    </li>
  )
}
