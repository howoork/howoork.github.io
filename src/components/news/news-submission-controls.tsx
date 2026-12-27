import { useEffect, useState } from 'react'
import { BadgeCheck, Clock3, Plus, Send, ShieldCheck } from 'lucide-react'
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
import { isSupabaseConfigured, type SubmissionStatus } from '@/lib/submissions'
import { notifyXpUpdated } from '@/lib/gamification'
import {
  createTrackingToken,
  getTrackedNewsStatus,
  readTrackedNews,
  saveTrackedNews,
  submitNews,
  uploadNewsSubmissionImage,
  type TrackedNewsSubmission,
} from '@/lib/news-submissions'
import { todayIso } from '@/lib/homework'
import { NewsImagePicker } from '@/components/news/news-image-picker'

const STATUS_LABELS: Record<SubmissionStatus, string> = {
  pending: 'На проверке',
  approved: 'Опубликовано',
  rejected: 'Отклонено',
}

function statusClass(status: SubmissionStatus): string {
  if (status === 'approved') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  if (status === 'rejected') return 'border-destructive/30 bg-destructive/10 text-destructive'
  return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${value}T00:00:00Z`))
}

export function NewsSubmissionControls() {
  const [formOpen, setFormOpen] = useState(false)
  const [trackingOpen, setTrackingOpen] = useState(false)
  const [authorName, setAuthorName] = useState('')
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [newsDate, setNewsDate] = useState(todayIso())
  const [type, setType] = useState('Объявление')
  const [customType, setCustomType] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [link, setLink] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [website, setWebsite] = useState('')
  const [sending, setSending] = useState(false)
  const [tracked, setTracked] = useState<TrackedNewsSubmission[]>([])
  const [loadingStatuses, setLoadingStatuses] = useState(false)
  const resolvedType = type === '__other__' ? customType.trim() : type

  useEffect(() => {
    setTracked(readTrackedNews())
    void refreshStatuses()
    // Initial status refresh only; manual refresh remains available in the dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function refreshStatuses() {
    const saved = readTrackedNews()
    setTracked(saved)
    if (!saved.length || !isSupabaseConfigured()) return
    setLoadingStatuses(true)
    try {
      const previouslyApproved = new Set(saved.filter((item) => item.status === 'approved').map((item) => item.id))
      const updates = await getTrackedNewsStatus(saved)
      const byId = new Map(updates.map((item) => [item.id, item]))
      const next = saved.map((item) => {
        const update = byId.get(item.id)
        return update ? { ...item, title: update.title, status: update.status, reviewedAt: update.reviewedAt } : item
      })
      if (next.some((item) => item.status === 'approved' && !previouslyApproved.has(item.id))) {
        notifyXpUpdated()
      }
      setTracked(next)
      localStorage.setItem('news-submission-tracking-v1', JSON.stringify(next))
    } catch {
      // Do not block browsing news if the optional status endpoint is unavailable.
    } finally {
      setLoadingStatuses(false)
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ((!isAnonymous && !authorName.trim()) || !newsDate || !resolvedType || !title.trim() || !body.trim()) {
      toast.error(isAnonymous ? 'Заполни дату, тип, заголовок и текст новости' : 'Заполни имя, дату, тип, заголовок и текст новости')
      return
    }
    if ((!isAnonymous && authorName.trim().length > 60) || resolvedType.length > 50 || title.trim().length > 140 || body.trim().length > 5000 || link.trim().length > 500) {
      toast.error('Проверь длину введённых данных')
      return
    }
    if (link.trim()) {
      try {
        const parsed = new URL(link.trim())
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('invalid protocol')
      } catch {
        toast.error('Ссылка должна начинаться с https:// или http://')
        return
      }
    }

    if (imageFile) {
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
      if (!allowedTypes.includes(imageFile.type)) {
        toast.error('Выбери изображение JPG, PNG, WEBP или GIF')
        return
      }
      if (imageFile.size === 0 || imageFile.size > 5 * 1024 * 1024) {
        toast.error('Размер фотографии не должен превышать 5 МБ')
        return
      }
    }

    setSending(true)
    const trackingToken = createTrackingToken()
    const resolvedAuthorName = isAnonymous ? 'Анонимно' : authorName.trim()
    try {
      const imageUrl = imageFile
        ? await uploadNewsSubmissionImage(imageFile, {
            authorName: resolvedAuthorName,
            isAnonymous,
            newsDate,
            type: resolvedType,
            title: title.trim(),
            body: body.trim(),
            link: link.trim(),
            trackingToken,
            website,
          })
        : undefined
      const result = await submitNews({
        authorName: resolvedAuthorName,
        isAnonymous,
        newsDate,
        type: resolvedType,
        title: title.trim(),
        body: body.trim(),
        link: link.trim(),
        trackingToken,
        website,
        imageUrl,
      })
      try {
        const next = saveTrackedNews({
          id: result.id,
          token: trackingToken,
          title: title.trim(),
          createdAt: new Date().toISOString(),
          status: 'pending',
        })
        setTracked(next)
        toast.success('Новость отправлена на проверку')
      } catch {
        toast.success('Новость отправлена, но браузер не сохранил историю предложений')
      }
      setAuthorName('')
      setIsAnonymous(false)
      setNewsDate(todayIso())
      setType('Объявление')
      setCustomType('')
      setTitle('')
      setBody('')
      setLink('')
      setImageFile(null)
      setWebsite('')
      setFormOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось отправить новость')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="bg-card">
            <Plus />
            Предложить новость
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Предложить новость</DialogTitle>
            <DialogDescription>Новость появится в общей ленте только после проверки администратором. Если ты вошёл в аккаунт, после публикации получишь +10 XP.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/30 p-3">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(event) => setIsAnonymous(event.target.checked)}
                disabled={sending}
                className="mt-1 size-4 accent-primary"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Отправить анонимно</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Имя не будет показано рядом с опубликованной новостью.
                </span>
              </span>
            </label>
            {!isAnonymous && (
              <div className="space-y-2">
                <Label htmlFor="news-submission-author">Твоё имя</Label>
                <Input id="news-submission-author" value={authorName} onChange={(event) => setAuthorName(event.target.value)} maxLength={60} autoComplete="name" placeholder="Например, Константин" required />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="news-submission-date">Дата новости</Label>
              <Input id="news-submission-date" type="date" value={newsDate} onChange={(event) => setNewsDate(event.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="news-submission-type">Тип новости</Label>
              <select id="news-submission-type" value={type} onChange={(event) => setType(event.target.value)} className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <option>Объявление</option>
                <option>Важная информация</option>
                <option>Событие</option>
                <option>Поздравление</option>
                <option>Другое</option>
                <option value="__other__">Свой тип</option>
              </select>
              {type === '__other__' && <Input value={customType} onChange={(event) => setCustomType(event.target.value)} maxLength={50} placeholder="Например, Конкурс" required />}
            </div>
            <div className="space-y-2">
              <Label htmlFor="news-submission-title">Заголовок</Label>
              <Input id="news-submission-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={140} placeholder="Краткий заголовок новости" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="news-submission-body">Текст новости</Label>
              <Textarea id="news-submission-body" value={body} onChange={(event) => setBody(event.target.value)} maxLength={5000} rows={5} placeholder="Расскажи подробнее..." required />
              <p className="text-right text-xs text-muted-foreground">{body.length}/5000</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="news-submission-link">Ссылка (необязательно)</Label>
              <Input id="news-submission-link" type="url" value={link} onChange={(event) => setLink(event.target.value)} maxLength={500} placeholder="https://..." />
            </div>
            <div className="space-y-2">
              <Label htmlFor="news-submission-image">Фотография (необязательно)</Label>
              <NewsImagePicker
                id="news-submission-image"
                file={imageFile}
                onFileChange={setImageFile}
                disabled={sending}
              />
              <p className="text-xs text-muted-foreground">JPG, PNG, WEBP или GIF · до 5 МБ. Фото отправится на проверку вместе с новостью.</p>
            </div>
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
              <Label htmlFor="news-submission-website">Не заполняй это поле</Label>
              <Input id="news-submission-website" value={website} onChange={(event) => setWebsite(event.target.value)} tabIndex={-1} autoComplete="off" />
            </div>
            {!isSupabaseConfigured() && <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">Подключение отправки новостей пока не настроено.</p>}
            <Button type="submit" className="w-full" disabled={sending || !isSupabaseConfigured()}>
              <Send />
              {sending ? 'Отправляем…' : 'Отправить на проверку'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={trackingOpen} onOpenChange={(open) => { setTrackingOpen(open); if (open) void refreshStatuses() }}>
        <DialogTrigger asChild>
          <Button variant="ghost" className="text-muted-foreground">
            <Clock3 />
            Мои предложения
            {tracked.length > 0 && <span className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-xs">{tracked.length}</span>}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[85dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Мои предложения новостей</DialogTitle>
            <DialogDescription>История хранится только в этом браузере. После очистки данных сайта она может пропасть.</DialogDescription>
          </DialogHeader>
          {tracked.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Ты пока не отправлял новости.</div>
          ) : (
            <div className="space-y-3">
              {tracked.map((item) => (
                <div key={item.id} className="rounded-lg border bg-card p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 break-words font-bold">{item.title}</p>
                    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold ${statusClass(item.status)}`}>
                      {item.status === 'approved' ? <BadgeCheck className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                      {STATUS_LABELS[item.status]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Отправлено: {formatDate(item.createdAt.slice(0, 10))}</p>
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
