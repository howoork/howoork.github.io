import { useEffect, useState } from 'react'
import {
  BadgeCheck,
  BookOpen,
  CalendarDays,
  Clock3,
  MessageCircle,
  ShieldCheck,
  Smile,
  UserRound,
} from 'lucide-react'
import { Link, createFileRoute } from '@tanstack/react-router'

import { Button } from '@/components/ui/button'
import { getProfileActivity, getPublicProfile } from '@/lib/accounts'
import { achievementStats, getAchievementStats } from '@/lib/gamification'

export const Route = createFileRoute('/profile/$username')({
  loader: async ({ params }) => {
    const profile = await getPublicProfile(params.username)
    if (!profile) return { profile: null, activity: null, activityError: false }

    try {
      const [activity, achievements] = await Promise.all([
        getProfileActivity(profile.username),
        getAchievementStats(profile.id),
      ])
      return { profile, activity, achievements, activityError: false }
    } catch {
      return {
        profile,
        activity: { homework: [], comments: [], reactions: [], isOwner: false },
        achievements: achievementStats(0),
        activityError: true,
      }
    }
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData?.profile ? `${loaderData.profile.display_name} — профиль` : 'Профиль не найден' }],
  }),
  component: PublicProfilePage,
})

const activityDateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const homeworkDateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

function formatActivityDate(value: string) {
  return activityDateFormat.format(new Date(value))
}

function formatHomeworkDate(value: string) {
  return homeworkDateFormat.format(new Date(`${value}T00:00:00.000Z`))
}

function statusLabel(status: 'pending' | 'approved' | 'rejected') {
  if (status === 'approved') return 'Опубликовано'
  if (status === 'pending') return 'На проверке'
  return 'Отклонено'
}

function statusClass(status: 'pending' | 'approved' | 'rejected') {
  if (status === 'approved') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  if (status === 'pending') return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  return 'bg-muted text-muted-foreground'
}

function PublicProfilePage() {
  const { profile, activity, achievements, activityError } = Route.useLoaderData()
  const [secretBadges, setSecretBadges] = useState(profile?.secret_badges ?? [])

  useEffect(() => {
    if (!profile) return
    setSecretBadges(profile.secret_badges ?? [])
    const refreshBadges = () => {
      void getPublicProfile(profile.username)
        .then((updated) => setSecretBadges(updated?.secret_badges ?? []))
        .catch(() => undefined)
    }
    window.addEventListener('site-secret-badges-changed', refreshBadges)
    return () => window.removeEventListener('site-secret-badges-changed', refreshBadges)
  }, [profile?.username])

  if (!profile) {
    return (
      <main className="paper grid min-h-[60vh] place-items-center py-12 pr-4 pl-14 sm:pr-6 sm:pl-16">
        <div className="max-w-md rounded-2xl border bg-card p-6 text-center shadow-sm">
          <UserRound className="mx-auto size-10 text-muted-foreground" />
          <h1 className="mt-3 text-xl font-bold">Профиль не найден</h1>
          <p className="mt-1 text-sm text-muted-foreground">Возможно, такой аккаунт не существует.</p>
          <Button asChild className="mt-4"><Link to="/">На главную</Link></Button>
        </div>
      </main>
    )
  }

  const createdLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(new Date(profile.created_at))
  const homework = activity?.homework ?? []
  const comments = activity?.comments ?? []
  const reactions = activity?.reactions ?? []

  return (
    <main className="paper min-h-screen py-8 pb-16 pr-4 pl-14 sm:pr-6 sm:pl-16">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Профиль участника</p>
          <Button asChild variant="outline" size="sm"><Link to="/account">Мой аккаунт</Link></Button>
        </div>
        <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
          <div className="flex flex-col items-center text-center sm:flex-row sm:items-start sm:text-left">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="size-28 shrink-0 rounded-full border object-cover" />
            ) : (
              <div className="flex size-28 shrink-0 items-center justify-center rounded-full bg-primary/10 text-5xl font-extrabold text-primary">{profile.display_name.charAt(0).toLocaleUpperCase('ru-RU')}</div>
            )}
            <div className="mt-4 min-w-0 sm:ml-5 sm:mt-1">
              <h1 className="flex flex-wrap items-center justify-center gap-2 break-words text-3xl font-extrabold sm:justify-start">
                {profile.display_name}
                {profile.is_verified && <BadgeCheck className="size-6 fill-sky-500 text-white" aria-label="Подтверждённый аккаунт" />}
                <span className="inline-flex items-center gap-1 rounded-full border bg-secondary px-2.5 py-1 text-xs font-extrabold" title={achievements.title}>{achievements.badge} {achievements.title}</span>
                {secretBadges.includes('secret-gift') && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-extrabold text-amber-700 dark:text-amber-300" title="Секретный бейдж">🎁 Секретный подарок</span>
                )}
              </h1>
              <p className="mt-1 text-muted-foreground">@{profile.username}</p>
              {profile.is_verified && <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300"><ShieldCheck className="size-3.5" /> Администратор</span>}
            </div>
          </div>
          <div className="mt-5 rounded-xl border bg-muted/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Уровень {achievements.level}</p><p className="text-lg font-extrabold">{achievements.xp} XP · {achievements.title}</p></div>
              <span className="text-3xl" aria-hidden>{achievements.badge}</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${achievements.progress}%` }} /></div>
            <p className="mt-2 text-xs text-muted-foreground">Выполнено заданий: {achievements.completed}. Публикация домашнего задания — 15 XP; публикация новости — 10 XP. {achievements.level >= 5 ? 'Максимальный уровень достигнут.' : `Следующий бейдж — на ${achievements.nextAt} XP.`}</p>
          </div>
          {profile.bio ? (
            <p className="mt-6 whitespace-pre-wrap break-words leading-relaxed">{profile.bio}</p>
          ) : (
            <p className="mt-6 text-sm text-muted-foreground">Пользователь пока ничего не рассказал о себе.</p>
          )}
          <div className="mt-6 flex items-center gap-2 border-t pt-4 text-sm text-muted-foreground">
            <CalendarDays className="size-4" />
            На сайте с {createdLabel}
          </div>
        </section>

        <section className="space-y-4" aria-labelledby="profile-activity-heading">
          <div>
            <h2 id="profile-activity-heading" className="text-2xl font-extrabold">Активность</h2>
            <p className="mt-1 text-sm text-muted-foreground">Задания, реакции и комментарии этого аккаунта.</p>
          </div>

          {activityError && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200" role="status">
              Историю активности сейчас не удалось загрузить. Обнови страницу чуть позже.
            </p>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border bg-card p-3 text-center">
              <BookOpen className="mx-auto size-5 text-primary" />
              <p className="mt-1 text-xl font-extrabold tabular-nums">{homework.length}</p>
              <p className="text-xs text-muted-foreground">Заданий</p>
            </div>
            <div className="rounded-xl border bg-card p-3 text-center">
              <Smile className="mx-auto size-5 text-primary" />
              <p className="mt-1 text-xl font-extrabold tabular-nums">{reactions.length}</p>
              <p className="text-xs text-muted-foreground">Реакций</p>
            </div>
            <div className="rounded-xl border bg-card p-3 text-center">
              <MessageCircle className="mx-auto size-5 text-primary" />
              <p className="mt-1 text-xl font-extrabold tabular-nums">{comments.length}</p>
              <p className="text-xs text-muted-foreground">Комментариев</p>
            </div>
          </div>

          <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-labelledby="profile-homework-heading">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 id="profile-homework-heading" className="flex items-center gap-2 text-lg font-bold"><BookOpen className="size-5 text-primary" />Добавленные ДЗ</h3>
              <span className="text-sm tabular-nums text-muted-foreground">{homework.length}</span>
            </div>
            {homework.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Пока нет домашних заданий, связанных с этим аккаунтом.</p>
            ) : (
              <div className="space-y-3">
                {homework.map((item) => (
                  <article key={item.id} className="rounded-xl border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="break-words font-bold text-primary">{item.subject}</h4>
                      <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${statusClass(item.status)}`}>{statusLabel(item.status)}</span>
                    </div>
                    <p className="mt-2 break-words whitespace-pre-wrap text-sm leading-relaxed">{item.task}</p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>Выполнить до: {formatHomeworkDate(item.due_date)}</span>
                      <span>{formatActivityDate(item.created_at)}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-labelledby="profile-reactions-heading">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 id="profile-reactions-heading" className="flex items-center gap-2 text-lg font-bold"><Smile className="size-5 text-primary" />Поставленные реакции</h3>
              <span className="text-sm tabular-nums text-muted-foreground">{reactions.length}</span>
            </div>
            {reactions.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Пока нет реакций от этого аккаунта.</p>
            ) : (
              <div className="space-y-2">
                {reactions.map((item) => (
                  <article key={item.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="text-2xl" aria-label={`Реакция ${item.reaction}`}>{item.reaction}</span>
                      <div className="min-w-0">
                        <p className="font-semibold">Реакция на новость</p>
                        <time className="text-xs text-muted-foreground" dateTime={item.created_at}>{formatActivityDate(item.created_at)}</time>
                      </div>
                    </div>
                    <a href={`/news#news-${encodeURIComponent(item.news_key)}`} className="shrink-0 text-sm font-semibold text-primary hover:underline">Открыть</a>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-labelledby="profile-comments-heading">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 id="profile-comments-heading" className="flex items-center gap-2 text-lg font-bold"><MessageCircle className="size-5 text-primary" />Написанные комментарии</h3>
              <span className="text-sm tabular-nums text-muted-foreground">{comments.length}</span>
            </div>
            {comments.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Пока нет комментариев от этого аккаунта.</p>
            ) : (
              <div className="space-y-2">
                {comments.map((item) => (
                  <article key={item.id} className="rounded-xl border p-3">
                    <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">{item.body}</p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <time dateTime={item.created_at}>{formatActivityDate(item.created_at)}</time>
                      <a href={`/news#news-${encodeURIComponent(item.news_key)}`} className="text-sm font-semibold text-primary hover:underline">Открыть новость</a>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {activity?.isOwner && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="size-3.5" />В этой истории также отображаются задания, которые ещё проверяются или были отклонены.</p>
          )}
        </section>
      </div>
    </main>
  )
}
