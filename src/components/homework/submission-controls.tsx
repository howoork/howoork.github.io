import { useEffect, useMemo, useState } from 'react'
import { BadgeCheck, Clock3, Plus, Send, ShieldCheck } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { getSignedInAccount } from '@/lib/accounts'
import { notifyXpUpdated } from '@/lib/gamification'
import {
  createTrackingToken,
  getTrackedSubmissions,
  isSupabaseConfigured,
  readTrackedSubmissions,
  saveTrackedSubmission,
  submitHomework,
  type SubmissionStatus,
  type TrackedSubmission,
} from '@/lib/submissions'

const STATUS_LABELS: Record<SubmissionStatus, string> = {
  pending: 'На проверке',
  approved: 'Опубликовано',
  rejected: 'Отклонено',
}

function statusClass(status?: SubmissionStatus): string {
  if (status === 'approved') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  if (status === 'rejected') return 'border-destructive/30 bg-destructive/10 text-destructive'
  return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
}

function dateLabel(date: string): string {
  if (!date) return 'Дата не указана'
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

export function SubmissionControls({ subjects, today }: { subjects: string[]; today: string }) {
  const [formOpen, setFormOpen] = useState(false)
  const [trackingOpen, setTrackingOpen] = useState(false)
  const [account, setAccount] = useState(() => getSignedInAccount())
  const [selectedSubject, setSelectedSubject] = useState(subjects[0] ?? '')
  const [customSubject, setCustomSubject] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [task, setTask] = useState('')
  const [website, setWebsite] = useState('')
  const [sending, setSending] = useState(false)
  const [tracked, setTracked] = useState<TrackedSubmission[]>([])
  const [loadingStatuses, setLoadingStatuses] = useState(false)

  const isOtherSubject = selectedSubject === '__other__'
  const subject = useMemo(
    () => (isOtherSubject ? customSubject.trim() : selectedSubject.trim()),
    [customSubject, isOtherSubject, selectedSubject],
  )

  useEffect(() => {
    const saved = readTrackedSubmissions()
    setTracked(saved)
    if (subjects.length && !selectedSubject) setSelectedSubject(subjects[0])
  }, [subjects, selectedSubject])

  useEffect(() => {
    const refreshAccount = () => setAccount(getSignedInAccount())
    window.addEventListener('site-account-changed', refreshAccount)
    return () => window.removeEventListener('site-account-changed', refreshAccount)
  }, [])

  async function refreshStatuses() {
    const saved = readTrackedSubmissions()
    setTracked(saved)
    if (!saved.length || !isSupabaseConfigured()) return
    setLoadingStatuses(true)
    try {
      const previouslyApproved = new Set(saved.filter((item) => item.status === 'approved').map((item) => item.id))
      const updates = await getTrackedSubmissions(saved)
      const byId = new Map(updates.map((item) => [item.id, item]))
      const next = saved.map((item) => {
        const update = byId.get(item.id)
        return update
          ? { ...item, status: update.status, reviewedAt: update.reviewedAt }
          : item
      })
      if (next.some((item) => item.status === 'approved' && !previouslyApproved.has(item.id))) {
        notifyXpUpdated()
      }
      setTracked(next)
      // Preserve the private tracking token while storing the latest status snapshot.
      localStorage.setItem('homework-submission-tracking-v1', JSON.stringify(next))
    } catch {
      // Status checking is optional; the original homework board remains usable.
    } finally {
      setLoadingStatuses(false)
    }
  }

  useEffect(() => {
    void refreshStatuses()
    // Run once on mount; the button can refresh statuses later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const currentAccount = getSignedInAccount()
    if (!currentAccount) {
      setAccount(null)
      toast.error('Чтобы предложить домашнее задание, войди или создай аккаунт.')
      return
    }
    setAccount(currentAccount)
    if (!subject || !dueDate || !task.trim()) {
      toast.error('Заполни все поля формы')
      return
    }
    if (subject.length > 60 || task.trim().length > 2000) {
      toast.error('Проверь длину введённых данных')
      return
    }

    setSending(true)
    const trackingToken = createTrackingToken()
    try {
      const result = await submitHomework({
        subject,
        task: task.trim(),
        dueDate,
        trackingToken,
        website,
      })
      try {
        const saved = saveTrackedSubmission({
          id: result.id,
          token: trackingToken,
          subject,
          dueDate,
          createdAt: new Date().toISOString(),
          status: 'pending',
        })
        setTracked(saved)
        toast.success('Задание отправлено на проверку')
      } catch {
        toast.success('Задание отправлено, но браузер не сохранил историю отправки')
      }
      setTask('')
      setCustomSubject('')
      setDueDate('')
      setWebsite('')
      setFormOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось отправить задание')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (open) setAccount(getSignedInAccount())
          setFormOpen(open)
        }}
      >
        <DialogTrigger asChild>
          <Button variant="outline" className="bg-card">
            <Plus />
            Предложить задание
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Предложить домашнее задание</DialogTitle>
            <DialogDescription>
              Предлагать домашнее задание могут только пользователи с аккаунтом. Если администратор опубликует твоё задание, ты получишь +15 XP.
            </DialogDescription>
          </DialogHeader>
          {!account ? (
            <div className="space-y-4 rounded-xl border border-dashed p-5 text-center">
              <div>
                <p className="font-bold">Сначала войди в аккаунт</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Аккаунт нужен, чтобы автор задания отображался в профиле и ты мог видеть всю свою активность.
                </p>
              </div>
              <Button asChild className="w-full">
                <Link to="/account">Войти или зарегистрироваться</Link>
              </Button>
            </div>
          ) : (
          <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
            <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-3">
              {account.avatar_url ? (
                <img src={account.avatar_url} alt="" className="size-9 rounded-full object-cover" />
              ) : (
                <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 font-bold text-primary">
                  {account.display_name.charAt(0).toLocaleUpperCase('ru-RU')}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold">Отправляешь как {account.display_name}</p>
                <p className="text-xs text-muted-foreground">@{account.username}</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="submission-subject">Предмет</Label>
              <select
                id="submission-subject"
                value={selectedSubject}
                onChange={(event) => setSelectedSubject(event.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                required
              >
                {subjects.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
                <option value="__other__">Другой предмет</option>
              </select>
              {isOtherSubject && (
                <Input
                  value={customSubject}
                  onChange={(event) => setCustomSubject(event.target.value)}
                  maxLength={60}
                  placeholder="Название предмета"
                  aria-label="Название другого предмета"
                  required
                />
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="submission-date">Дата выполнения</Label>
              <Input
                id="submission-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                min={today}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="submission-task">Домашнее задание</Label>
              <Textarea
                id="submission-task"
                value={task}
                onChange={(event) => setTask(event.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="Напиши, что задали..."
                required
              />
              <p className="text-right text-xs text-muted-foreground">{task.length}/2000</p>
            </div>
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
              <Label htmlFor="submission-website">Не заполняй это поле</Label>
              <Input
                id="submission-website"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                tabIndex={-1}
                autoComplete="off"
              />
            </div>
            {!isSupabaseConfigured() && (
              <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
                Форма подготовлена, но отправка включится после подключения Supabase.
              </p>
            )}
            <Button type="submit" className="w-full" disabled={sending || !isSupabaseConfigured()}>
              <Send />
              {sending ? 'Отправляем…' : 'Отправить на проверку'}
            </Button>
          </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={trackingOpen}
        onOpenChange={(open) => {
          setTrackingOpen(open)
          if (open) void refreshStatuses()
        }}
      >
        <DialogTrigger asChild>
          <Button variant="ghost" className="text-muted-foreground">
            <Clock3 />
            Мои отправки
            {tracked.length > 0 && (
              <span className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-xs">{tracked.length}</span>
            )}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Мои отправки</DialogTitle>
            <DialogDescription>
              История хранится только в этом браузере. После очистки данных браузера она может пропасть.
            </DialogDescription>
          </DialogHeader>
          {tracked.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Здесь пока нет отправленных заданий.
            </div>
          ) : (
            <div className="space-y-3">
              {tracked.map((item) => (
                <div key={item.id} className="rounded-lg border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">{item.subject}</p>
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold ${statusClass(item.status)}`}>
                      {item.status === 'approved' ? <BadgeCheck className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                      {STATUS_LABELS[item.status ?? 'pending']}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">На {dateLabel(item.dueDate)}</p>
                  {item.reviewedAt && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Проверено: {new Intl.DateTimeFormat('ru-RU').format(new Date(item.reviewedAt))}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
          <Button type="button" variant="outline" onClick={() => void refreshStatuses()} disabled={loadingStatuses}>
            <Clock3 className={loadingStatuses ? 'animate-spin' : ''} />
            Обновить статусы
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
