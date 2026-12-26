import { BadgeCheck, CalendarDays, ShieldCheck, UserRound } from 'lucide-react'
import { Link, createFileRoute } from '@tanstack/react-router'

import { Button } from '@/components/ui/button'
import { getPublicProfile } from '@/lib/accounts'

export const Route = createFileRoute('/profile/$username')({
  loader: ({ params }) => getPublicProfile(params.username),
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.display_name} — профиль` : 'Профиль не найден' }],
  }),
  component: PublicProfilePage,
})

function PublicProfilePage() {
  const profile = Route.useLoaderData()

  if (!profile) {
    return (
      <main className="paper grid min-h-[60vh] place-items-center px-4 py-12">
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

  return (
    <main className="paper min-h-screen px-4 py-8 pb-16">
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
              </h1>
              <p className="mt-1 text-muted-foreground">@{profile.username}</p>
              {profile.is_verified && <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300"><ShieldCheck className="size-3.5" /> Администратор</span>}
            </div>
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
      </div>
    </main>
  )
}
