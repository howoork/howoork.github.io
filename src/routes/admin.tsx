import { useEffect, useState } from 'react'
import { Check, LogOut, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { createFileRoute } from '@tanstack/react-router'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  adminSignIn,
  clearAdminSession,
  getAdminQueue,
  hasAdminSession,
  isSupabaseConfigured,
  reviewSubmission,
  type AdminSubmission,
} from '@/lib/submissions'

export const Route = createFileRoute('/admin')({
  head: () => ({
    meta: [
      { title: 'Модерация ДЗ — 5 «В»' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: AdminPage,
})

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value}T00:00:00`))
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function AdminPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signedIn, setSignedIn] = useState(false)
  const [items, setItems] = useState<AdminSubmission[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function loadQueue(): Promise<boolean> {
    setLoading(true)
    setError('')
    try {
      const queue = await getAdminQueue()
      setItems(queue)
      setSignedIn(true)
      return true
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : 'Не удалось загрузить очередь'
      setError(message)
      if (message.includes('Войдите') || message.includes('Сессия истекла')) {
        clearAdminSession()
        setSignedIn(false)
      }
      return false
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (hasAdminSession()) void loadQueue()
    // The session is read once after hydration; subsequent requests are user-driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function onLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      await adminSignIn(email.trim(), password)
      setPassword('')
      const loaded = await loadQueue()
      if (loaded) toast.success('Вход выполнен')
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Не удалось войти')
    } finally {
      setLoading(false)
    }
  }

  async function onReview(item: AdminSubmission, status: 'approved' | 'rejected') {
    setBusyId(item.id)
    try {
      await reviewSubmission(item.id, status)
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      toast.success(status === 'approved' ? 'Задание опубликовано' : 'Задание отклонено')
    } catch (reviewError) {
      toast.error(reviewError instanceof Error ? reviewError.message : 'Не удалось проверить задание')
    } finally {
      setBusyId(null)
    }
  }

  function onLogout() {
    clearAdminSession()
    setSignedIn(false)
    setItems([])
    toast.success('Вы вышли из панели модерации')
  }

  return (
    <div className="paper flex min-h-screen flex-col">
      <div className="mx-auto flex w-full max-w-content flex-1 flex-col px-4 py-8 sm:px-6">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold tracking-widest text-muted-foreground uppercase">Дневник класса</p>
            <h1 className="font-display text-5xl font-bold text-primary sm:text-6xl">Модерация</h1>
            <p className="mt-2 text-sm text-muted-foreground">Проверка заданий, предложенных учениками.</p>
          </div>
          {signedIn && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => void loadQueue()} disabled={loading}>
                <RefreshCw className={loading ? 'animate-spin' : ''} />
                Обновить
              </Button>
              <Button variant="ghost" onClick={onLogout}>
                <LogOut />
                Выйти
              </Button>
            </div>
          )}
        </header>

        {!isSupabaseConfigured() ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-900 dark:text-amber-200">
            Подключение Supabase ещё не настроено. Добавьте переменные окружения сайта и разверните Edge Functions.
          </div>
        ) : !signedIn ? (
          <form onSubmit={(event) => void onLogin(event)} className="mx-auto w-full max-w-md space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck className="size-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold">Вход администратора</h2>
                <p className="text-sm text-muted-foreground">Используй выданный администратору аккаунт.</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-email">Электронная почта</Label>
              <Input id="admin-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-password">Пароль</Label>
              <Input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </div>
            {error && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
            <Button className="w-full" type="submit" disabled={loading}>
              <ShieldCheck />
              {loading ? 'Входим…' : 'Войти'}
            </Button>
          </form>
        ) : (
          <main>
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Ожидают проверки</h2>
                <p className="text-sm text-muted-foreground">{items.length} {items.length === 1 ? 'задание' : 'заданий'}</p>
              </div>
              <span className="rounded-full bg-amber-500/10 px-3 py-1 text-sm font-bold text-amber-800 dark:text-amber-200">На проверке</span>
            </div>
            {error && <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
            {loading ? (
              <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">Загружаем очередь…</div>
            ) : items.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card/70 p-10 text-center">
                <Check className="mx-auto size-9 text-emerald-600" />
                <p className="mt-3 font-display text-3xl font-bold">Всё проверено!</p>
                <p className="mt-1 text-sm text-muted-foreground">Новых предложений пока нет.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {items.map((item) => (
                  <article key={item.id} className="rounded-xl border bg-card p-4 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-extrabold uppercase tracking-wide text-primary">{item.subject}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">На {formatDate(item.due_date)}</p>
                      </div>
                      <p className="text-xs text-muted-foreground">Отправлено {formatDateTime(item.created_at)}</p>
                    </div>
                    <p className="mt-3 whitespace-pre-wrap break-words text-base">{item.task}</p>
                    <p className="mt-3 text-sm font-semibold text-muted-foreground">Автор: {item.author_name}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button onClick={() => void onReview(item, 'approved')} disabled={busyId === item.id}>
                        <Check />
                        Опубликовать
                      </Button>
                      <Button variant="destructive" onClick={() => void onReview(item, 'rejected')} disabled={busyId === item.id}>
                        <X />
                        Отклонить
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </main>
        )}
      </div>
    </div>
  )
}
