import { useEffect, useState } from 'react'
import { BadgeCheck, BookOpen, Bug, CalendarDays, Check, History, KeyRound, LogOut, Newspaper, Pencil, Pin, Plus, RefreshCw, ShieldCheck, Trash2, Users, X } from 'lucide-react'
import { createFileRoute } from '@tanstack/react-router'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { NewsImagePicker } from '@/components/news/news-image-picker'
import {
  clearAdminSession,
  createHomework,
  deleteSubmission,
  editSubmission,
  getAdminQueue,
  hasAdminSession,
  isSupabaseConfigured,
  reviewSubmission,
  type AdminSubmission,
} from '@/lib/submissions'
import {
  deleteNews,
  editNews,
  getAdminNewsQueue,
  removeNewsImage,
  reviewNews,
  setNewsPinned,
  uploadNewsImage,
  type AdminNewsSubmission,
} from '@/lib/news-submissions'
import {
  createSiteUpdate,
  deleteSiteUpdate,
  getSiteUpdates,
  type SiteUpdate,
} from '@/lib/site-updates'
import {
  getMyAccount,
  listAccountsForAdmin,
  resetAccountPassword,
  setAccountVerified,
  signInAccount,
  type AdminAccount,
} from '@/lib/accounts'
import { TimetableManager } from '@/components/admin/timetable-manager'
import { announceWinterModeChange, getSiteFeatureSettings, setWinterModeEnabled } from '@/lib/site-settings'
import {
  deleteSiteFeedback,
  getAdminSiteFeedback,
  setSiteFeedbackStatus,
  type SiteFeedback as SiteFeedbackReport,
  type SiteFeedbackStatus,
} from '@/lib/site-feedback'

export const Route = createFileRoute('/admin')({
  head: () => ({
    meta: [
      { title: 'Панель администратора — 5 «В»' },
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

type AdminList = 'pending' | 'approved'
type AdminContent = 'homework' | 'news' | 'updates' | 'users' | 'feedback' | 'timetable'

function AdminPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [signedIn, setSignedIn] = useState(false)
  const [activeList, setActiveList] = useState<AdminList>('pending')
  const [activeContent, setActiveContent] = useState<AdminContent>('homework')
  const [items, setItems] = useState<AdminSubmission[]>([])
  const [newsItems, setNewsItems] = useState<AdminNewsSubmission[]>([])
  const [siteUpdates, setSiteUpdates] = useState<SiteUpdate[]>([])
  const [accounts, setAccounts] = useState<AdminAccount[]>([])
  const [feedbackItems, setFeedbackItems] = useState<SiteFeedbackReport[]>([])
  const [resettingAccount, setResettingAccount] = useState<AdminAccount | null>(null)
  const [newAccountPassword, setNewAccountPassword] = useState('')
  const [savingAccountPassword, setSavingAccountPassword] = useState(false)
  const [updateTitle, setUpdateTitle] = useState('')
  const [updateDescription, setUpdateDescription] = useState('')
  const [savingUpdate, setSavingUpdate] = useState(false)
  const [winterModeEnabled, setWinterModeEnabledState] = useState(true)
  const [winterModeSettingsLoading, setWinterModeSettingsLoading] = useState(false)
  const [winterModeSaving, setWinterModeSaving] = useState(false)
  const [selectedNewsImages, setSelectedNewsImages] = useState<Record<string, File | null>>({})
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<AdminSubmission | null>(null)
  const [editAuthor, setEditAuthor] = useState('')
  const [editSubject, setEditSubject] = useState('')
  const [editDate, setEditDate] = useState('')
  const [editTask, setEditTask] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [addingHomework, setAddingHomework] = useState(false)
  const [newHomeworkSubject, setNewHomeworkSubject] = useState('')
  const [newHomeworkDate, setNewHomeworkDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [newHomeworkTask, setNewHomeworkTask] = useState('')
  const [savingNewHomework, setSavingNewHomework] = useState(false)
  const [editingNews, setEditingNews] = useState<AdminNewsSubmission | null>(null)
  const [editNewsAuthor, setEditNewsAuthor] = useState('')
  const [editNewsDate, setEditNewsDate] = useState('')
  const [editNewsType, setEditNewsType] = useState('')
  const [editNewsTitle, setEditNewsTitle] = useState('')
  const [editNewsBody, setEditNewsBody] = useState('')
  const [editNewsLink, setEditNewsLink] = useState('')
  const [savingNewsEdit, setSavingNewsEdit] = useState(false)

  async function loadQueue(list: AdminList = activeList, content: AdminContent = activeContent): Promise<boolean> {
    setLoading(true)
    setError('')
    try {
      if (content === 'timetable') {
        // The timetable editor loads its own public schedule and handles its saves.
      } else if (content === 'feedback') {
        const feedback = await getAdminSiteFeedback()
        setFeedbackItems(feedback)
      } else if (content === 'users') {
        const users = await listAccountsForAdmin()
        setAccounts(users)
      } else if (content === 'news') {
        const queue = await getAdminNewsQueue(list)
        setNewsItems(queue)
      } else if (content === 'updates') {
        setWinterModeSettingsLoading(true)
        const [updates, featureSettings] = await Promise.all([
          getSiteUpdates(),
          getSiteFeatureSettings().catch(() => null),
        ])
        setSiteUpdates(updates)
        if (featureSettings) setWinterModeEnabledState(featureSettings.winterModeEnabled)
      } else {
        const queue = await getAdminQueue(list)
        setItems(queue)
      }
      setSignedIn(true)
      return true
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : 'Не удалось загрузить список заданий'
      setError(message)
      if (message.includes('Войдите') || message.includes('Сессия истекла')) {
        clearAdminSession()
        setSignedIn(false)
      }
      return false
    } finally {
      setLoading(false)
      setWinterModeSettingsLoading(false)
    }
  }

  useEffect(() => {
    if (hasAdminSession()) void loadQueue('pending')
    // The session is read once after hydration; subsequent requests are user-driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function onLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      await signInAccount(username.trim(), password)
      const session = await getMyAccount()
      if (!session.isAdmin) {
        setError('У этого аккаунта пока нет галочки администратора.')
        return
      }
      setPassword('')
      const loaded = await loadQueue('pending')
      if (loaded) toast.success('Вход выполнен')
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Не удалось войти')
    } finally {
      setLoading(false)
    }
  }

  async function onChangeList(value: string) {
    if (value !== 'pending' && value !== 'approved') return
    setActiveList(value)
    await loadQueue(value, activeContent)
  }

  async function onChangeContent(value: string) {
    if (value !== 'homework' && value !== 'news' && value !== 'updates' && value !== 'users' && value !== 'feedback' && value !== 'timetable') return
    setActiveContent(value)
    await loadQueue(activeList, value)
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

  function openEdit(item: AdminSubmission) {
    setEditing(item)
    setEditAuthor(item.author_name)
    setEditSubject(item.subject)
    setEditDate(item.due_date)
    setEditTask(item.task)
  }

  async function onSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    if (!editAuthor.trim() || !editSubject.trim() || !editTask.trim() || !editDate) {
      toast.error('Заполни все поля')
      return
    }
    setSavingEdit(true)
    try {
      await editSubmission(editing.id, {
        author_name: editAuthor.trim(),
        subject: editSubject.trim(),
        task: editTask.trim(),
        due_date: editDate,
      })
      setItems((current) => current.map((item) => item.id === editing.id
        ? { ...item, author_name: editAuthor.trim(), subject: editSubject.trim(), task: editTask.trim(), due_date: editDate }
        : item))
      setEditing(null)
      toast.success('Изменения сохранены')
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Не удалось сохранить изменения')
    } finally {
      setSavingEdit(false)
    }
  }

  async function onCreateHomework(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const subject = newHomeworkSubject.trim()
    const task = newHomeworkTask.trim()
    if (!subject || !task || !newHomeworkDate) {
      toast.error('Заполни предмет, дату и задание')
      return
    }

    setSavingNewHomework(true)
    try {
      await createHomework({ subject, task, due_date: newHomeworkDate })
      setAddingHomework(false)
      setNewHomeworkSubject('')
      setNewHomeworkTask('')
      setNewHomeworkDate(new Date().toISOString().slice(0, 10))
      setActiveList('approved')
      await loadQueue('approved', 'homework')
      toast.success('ДЗ опубликовано и добавлено в историю твоего профиля')
    } catch (createError) {
      toast.error(createError instanceof Error ? createError.message : 'Не удалось добавить домашнее задание')
    } finally {
      setSavingNewHomework(false)
    }
  }

  async function onDelete(item: AdminSubmission) {
    const confirmed = window.confirm(`Удалить задание «${item.subject}»? Это действие нельзя отменить.`)
    if (!confirmed) return
    setBusyId(item.id)
    try {
      await deleteSubmission(item.id)
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      toast.success('Задание удалено')
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить задание')
    } finally {
      setBusyId(null)
    }
  }

  async function onReviewNews(item: AdminNewsSubmission, status: 'approved' | 'rejected') {
    setBusyId(item.id)
    try {
      await reviewNews(item.id, status)
      setNewsItems((current) => current.filter((entry) => entry.id !== item.id))
      toast.success(status === 'approved' ? 'Новость опубликована' : 'Новость отклонена')
    } catch (reviewError) {
      toast.error(reviewError instanceof Error ? reviewError.message : 'Не удалось проверить новость')
    } finally {
      setBusyId(null)
    }
  }

  async function onUploadNewsImage(item: AdminNewsSubmission, file: File) {
    setBusyId(item.id)
    try {
      const imageUrl = await uploadNewsImage(file)
      await editNews(item.id, {
        author_name: item.author_name,
        news_date: item.news_date,
        type: item.type,
        title: item.title,
        body: item.body,
        link: item.link ?? '',
        image_url: imageUrl,
        is_pinned: Boolean(item.is_pinned),
      })
      setNewsItems((current) => current.map((entry) => entry.id === item.id
        ? { ...entry, image_url: imageUrl }
        : entry))
      toast.success('Фото добавлено. Теперь новость можно публиковать.')
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : 'Не удалось добавить фотографию')
    } finally {
      setBusyId(null)
    }
  }

  function onSelectNewsImage(item: AdminNewsSubmission, file: File | null) {
    setSelectedNewsImages((current) => ({ ...current, [item.id]: file }))
    if (file) {
      void onUploadNewsImage(item, file).finally(() => {
        setSelectedNewsImages((current) => ({ ...current, [item.id]: null }))
      })
    }
  }

  async function onRemoveNewsImage(item: AdminNewsSubmission) {
    setBusyId(item.id)
    try {
      const cleanupFailed = await removeNewsImage(item.id)
      setNewsItems((current) => current.map((entry) => entry.id === item.id
        ? { ...entry, image_url: null }
        : entry))
      toast.success(cleanupFailed
        ? 'Фотография убрана из новости, но файл не удалось удалить из хранилища.'
        : 'Фотография удалена из новости')
    } catch (removeError) {
      toast.error(removeError instanceof Error ? removeError.message : 'Не удалось убрать фотографию')
    } finally {
      setBusyId(null)
    }
  }

  async function onTogglePinNews(item: AdminNewsSubmission) {
    const isPinned = !Boolean(item.is_pinned)
    setBusyId(item.id)
    try {
      await setNewsPinned(item.id, isPinned)
      setNewsItems((current) => current.map((entry) => entry.id === item.id
        ? { ...entry, is_pinned: isPinned }
        : entry))
      toast.success(isPinned ? 'Новость закреплена' : 'Новость откреплена')
    } catch (pinError) {
      toast.error(pinError instanceof Error ? pinError.message : 'Не удалось изменить закрепление')
    } finally {
      setBusyId(null)
    }
  }

  function openEditNews(item: AdminNewsSubmission) {
    setEditingNews(item)
    setEditNewsAuthor(item.author_name)
    setEditNewsDate(item.news_date)
    setEditNewsType(item.type)
    setEditNewsTitle(item.title)
    setEditNewsBody(item.body)
    setEditNewsLink(item.link ?? '')
  }

  async function onSaveEditNews(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingNews) return
    if (!editNewsAuthor.trim() || !editNewsDate || !editNewsType.trim() || !editNewsTitle.trim() || !editNewsBody.trim()) {
      toast.error('Заполни все обязательные поля новости')
      return
    }
    setSavingNewsEdit(true)
    try {
      const values = {
        author_name: editNewsAuthor.trim(),
        news_date: editNewsDate,
        type: editNewsType.trim(),
        title: editNewsTitle.trim(),
        body: editNewsBody.trim(),
        link: editNewsLink.trim(),
      }
      await editNews(editingNews.id, values)
      setNewsItems((current) => current.map((item) => item.id === editingNews.id ? { ...item, ...values, link: values.link || null } : item))
      setEditingNews(null)
      toast.success('Изменения новости сохранены')
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Не удалось сохранить новость')
    } finally {
      setSavingNewsEdit(false)
    }
  }

  async function onDeleteNews(item: AdminNewsSubmission) {
    if (!window.confirm(`Удалить новость «${item.title}»? Это действие нельзя отменить.`)) return
    setBusyId(item.id)
    try {
      await deleteNews(item.id)
      setNewsItems((current) => current.filter((entry) => entry.id !== item.id))
      toast.success('Новость удалена')
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить новость')
    } finally {
      setBusyId(null)
    }
  }

  async function onToggleWinterMode() {
    if (winterModeSaving || winterModeSettingsLoading) return
    const nextEnabled = !winterModeEnabled
    setWinterModeSaving(true)
    try {
      const result = await setWinterModeEnabled(nextEnabled)
      setWinterModeEnabledState(result.winterModeEnabled)
      announceWinterModeChange(result.winterModeEnabled)
      toast.success(
        result.winterModeEnabled
          ? 'Новогодний режим включён для всех посетителей'
          : 'Новогоднее оформление выключено для всех посетителей',
      )
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Не удалось изменить новогодний режим')
    } finally {
      setWinterModeSaving(false)
    }
  }

  async function onCreateSiteUpdate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = updateTitle.trim()
    const description = updateDescription.trim()
    if (!title || !description) {
      toast.error('Заполни название и описание обновления')
      return
    }
    setSavingUpdate(true)
    try {
      const created = await createSiteUpdate(title, description)
      setSiteUpdates((current) => [created, ...current])
      setUpdateTitle('')
      setUpdateDescription('')
      toast.success('Обновление опубликовано')
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Не удалось опубликовать обновление')
    } finally {
      setSavingUpdate(false)
    }
  }

  async function onDeleteSiteUpdate(item: SiteUpdate) {
    if (!window.confirm(`Удалить запись «${item.title}»? Это действие нельзя отменить.`)) return
    setBusyId(item.id)
    try {
      await deleteSiteUpdate(item.id)
      setSiteUpdates((current) => current.filter((entry) => entry.id !== item.id))
      toast.success('Запись удалена')
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить запись')
    } finally {
      setBusyId(null)
    }
  }

  async function onToggleVerification(item: AdminAccount) {
    const nextVerified = !item.is_verified
    const action = nextVerified ? 'выдать галочку и права администратора' : 'снять галочку и права администратора'
    if (!window.confirm(`Ты действительно хочешь ${action} у @${item.username}?`)) return
    setBusyId(item.id)
    try {
      const updated = await setAccountVerified(item.id, nextVerified)
      setAccounts((current) => current.map((entry) => entry.id === item.id ? updated : entry))
      toast.success(nextVerified ? 'Галочка выдана. Пользователь стал администратором.' : 'Галочка и права администратора сняты.')
    } catch (verifyError) {
      toast.error(verifyError instanceof Error ? verifyError.message : 'Не удалось изменить статус аккаунта')
    } finally {
      setBusyId(null)
    }
  }

  async function onResetAccountPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!resettingAccount) return
    setSavingAccountPassword(true)
    try {
      await resetAccountPassword(resettingAccount.id, newAccountPassword)
      setResettingAccount(null)
      setNewAccountPassword('')
      toast.success(`Пароль для @${resettingAccount.username} изменён. Передай ему новый пароль лично.`)
    } catch (resetError) {
      toast.error(resetError instanceof Error ? resetError.message : 'Не удалось изменить пароль')
    } finally {
      setSavingAccountPassword(false)
    }
  }

  async function onChangeFeedbackStatus(item: SiteFeedbackReport) {
    const status: SiteFeedbackStatus = item.status === 'new' ? 'resolved' : 'new'
    setBusyId(item.id)
    try {
      await setSiteFeedbackStatus(item.id, status)
      setFeedbackItems((current) => current.map((entry) => entry.id === item.id
        ? { ...entry, status, resolved_at: status === 'resolved' ? new Date().toISOString() : null }
        : entry))
      toast.success(status === 'resolved' ? 'Сообщение отмечено как решённое' : 'Сообщение возвращено в новые')
    } catch (statusError) {
      toast.error(statusError instanceof Error ? statusError.message : 'Не удалось изменить статус сообщения')
    } finally {
      setBusyId(null)
    }
  }

  async function onDeleteFeedback(item: SiteFeedbackReport) {
    if (!window.confirm('Удалить это сообщение? Это действие нельзя отменить.')) return
    setBusyId(item.id)
    try {
      await deleteSiteFeedback(item.id)
      setFeedbackItems((current) => current.filter((entry) => entry.id !== item.id))
      toast.success('Сообщение удалено')
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить сообщение')
    } finally {
      setBusyId(null)
    }
  }

  function onLogout() {
    clearAdminSession()
    setSignedIn(false)
    setItems([])
    setNewsItems([])
    setSiteUpdates([])
    setFeedbackItems([])
    setUpdateTitle('')
    setUpdateDescription('')
    setActiveList('pending')
    setActiveContent('homework')
    toast.success('Вы вышли из панели модерации')
  }

  const pageTitle = activeContent === 'timetable'
    ? 'Расписание уроков'
    : activeContent === 'feedback'
    ? 'Сообщения посетителей'
    : activeContent === 'users'
    ? 'Управление аккаунтами'
    : activeContent === 'updates'
      ? 'История обновлений сайта'
      : activeContent === 'news'
      ? activeList === 'pending' ? 'Новости на проверке' : 'Опубликованные новости'
      : activeList === 'pending' ? 'Ожидают проверки' : 'Опубликованные задания'
  const currentCount = activeContent === 'feedback'
    ? feedbackItems.length
    : activeContent === 'users'
    ? accounts.length
    : activeContent === 'updates'
      ? siteUpdates.length
      : activeContent === 'news' ? newsItems.length : items.length

  return (
    <div className="paper flex min-h-screen flex-col">
      <div className="admin-page-content mx-auto flex w-full max-w-content flex-1 flex-col">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">Управление сайтом</p>
            <h1 className="font-display text-2xl font-bold leading-tight text-primary sm:text-3xl">Панель администратора</h1>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Домашние задания, новости, расписание, аккаунты и сообщения</p>
          </div>
          {signedIn && (
            <div className="flex shrink-0 items-center gap-1.5">
              <Button size="sm" variant="outline" className="gap-1.5 px-2.5" aria-label="Обновить список" title="Обновить список" onClick={() => void loadQueue()} disabled={loading}>
                <RefreshCw className={loading ? 'animate-spin' : ''} />
                <span className="hidden sm:inline">Обновить</span>
              </Button>
              <Button size="sm" variant="ghost" className="gap-1.5 px-2.5" aria-label="Выйти из панели" title="Выйти из панели" onClick={onLogout}>
                <LogOut />
                <span className="hidden sm:inline">Выйти</span>
              </Button>
            </div>
          )}
        </header>

        {!isSupabaseConfigured() ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200 sm:p-5">
            Подключение Supabase ещё не настроено. Добавьте переменные окружения сайта и разверните Edge Functions.
          </div>
        ) : !signedIn ? (
          <form onSubmit={(event) => void onLogin(event)} className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
            <div className="flex items-center gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck className="size-6" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold sm:text-xl">Вход администратора</h2>
                <p className="text-sm text-muted-foreground">Войди по никнейму и паролю аккаунта с галочкой.</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-username">Никнейм</Label>
              <Input id="admin-username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required />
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
          <main className="min-w-0">
            <Tabs value={activeContent} onValueChange={(value) => void onChangeContent(value)}>
              <TabsList className="admin-content-tabs-list grid h-auto w-full grid-cols-6 gap-1 p-1 sm:inline-grid sm:w-auto sm:gap-0 sm:p-[3px]">
                <TabsTrigger value="homework" className="admin-content-tabs-trigger min-w-0 whitespace-normal">
                  <BookOpen className="size-4" />
                  <span className="sm:hidden">ДЗ</span>
                  <span className="hidden sm:inline">Домашнее задание</span>
                </TabsTrigger>
                <TabsTrigger value="news" className="admin-content-tabs-trigger min-w-0 whitespace-normal">
                  <Newspaper className="size-4" />
                  <span>Новости</span>
                </TabsTrigger>
                <TabsTrigger value="timetable" className="admin-content-tabs-trigger min-w-0 whitespace-normal">
                  <CalendarDays className="size-4" />
                  <span>Расписание</span>
                </TabsTrigger>
                <TabsTrigger value="feedback" className="admin-content-tabs-trigger min-w-0 whitespace-normal">
                  <Bug className="size-4" />
                  <span>Ошибки</span>
                </TabsTrigger>
                <TabsTrigger value="updates" className="admin-content-tabs-trigger min-w-0 whitespace-normal">
                  <History className="size-4" />
                  <span className="sm:hidden">Обновления</span>
                  <span className="hidden sm:inline">Обновления</span>
                </TabsTrigger>
                <TabsTrigger value="users" className="admin-content-tabs-trigger min-w-0 whitespace-normal">
                  <Users className="size-4" />
                  <span>Аккаунты</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {activeContent === 'timetable' ? (
              <TimetableManager />
            ) : activeContent === 'feedback' ? (
              <section className="mt-5 space-y-4">
                <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
                  <div className="flex items-center gap-2">
                    <Bug className="size-5 text-primary" />
                    <h2 className="text-xl font-bold">Сообщения от посетителей</h2>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Здесь находятся сообщения об ошибках и предложения. Этот список доступен только администраторам сайта.
                  </p>
                </div>
                {error && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
                {loading ? (
                  <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">Загружаем сообщения…</div>
                ) : feedbackItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed bg-card/70 p-6 text-center sm:p-10">
                    <Check className="mx-auto size-9 text-emerald-600" />
                    <p className="mt-3 font-display text-2xl font-bold sm:text-3xl">Новых сообщений пока нет</p>
                    <p className="mt-1 text-sm text-muted-foreground">Когда посетитель отправит сообщение, оно появится здесь.</p>
                  </div>
                ) : (
                  <div className="flex min-w-0 flex-col gap-3">
                    {feedbackItems.map((item) => (
                      <article key={item.id} className="min-w-0 rounded-xl border bg-card p-3 shadow-sm sm:p-4">
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="break-words font-bold text-primary">
                              {item.category === 'bug' ? 'Ошибка или неполадка' : item.category === 'idea' ? 'Предложение' : 'Другое'}
                            </h3>
                            <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(item.created_at)} · {item.page_path}</p>
                          </div>
                          <span className={item.status === 'new'
                            ? "shrink-0 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-200"
                            : "shrink-0 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-200"}>
                            {item.status === 'new' ? 'Новое' : 'Решено'}
                          </span>
                        </div>
                        <p className="mt-3 break-words whitespace-pre-wrap text-sm leading-relaxed">{item.message}</p>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => void onChangeFeedbackStatus(item)} disabled={busyId === item.id}>
                            <Check />{item.status === 'new' ? 'Отметить решённым' : 'Вернуть в новые'}
                          </Button>
                          <Button type="button" size="sm" variant="destructive" onClick={() => void onDeleteFeedback(item)} disabled={busyId === item.id}>
                            <Trash2 />Удалить
                          </Button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            ) : activeContent === 'users' ? (
              <section className="mt-5 space-y-4">
                <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
                  <div className="flex items-center gap-2">
                    <BadgeCheck className="size-5 fill-sky-500 text-white" />
                    <h2 className="text-xl font-bold">Подтверждённые аккаунты</h2>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Выдача синей галочки автоматически делает пользователя администратором и открывает доступ к панели.
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Главный администратор защищён от снятия галочки.
                  </p>
                </div>
                {accounts.length === 0 ? (
                  <div className="rounded-xl border border-dashed bg-card/70 p-6 text-center text-sm text-muted-foreground">
                    Аккаунтов пока нет.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {accounts.map((item) => (
                      <article key={item.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3 shadow-sm sm:p-4">
                        <div className="flex min-w-0 items-center gap-3">
                          {item.avatar_url ? (
                            <img src={item.avatar_url} alt="" className="size-11 shrink-0 rounded-full border object-cover" />
                          ) : (
                            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 font-extrabold text-primary">
                              {item.display_name.charAt(0).toLocaleUpperCase('ru-RU')}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1 break-words font-bold">
                              {item.display_name}
                              {item.is_verified && <BadgeCheck className="size-4 fill-sky-500 text-white" />}
                              {item.is_owner && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">Владелец</span>}
                            </p>
                            <p className="break-all text-xs text-muted-foreground">@{item.username}</p>
                            <p className="mt-1 text-[11px] text-muted-foreground">{item.is_admin ? 'Администратор' : 'Обычный аккаунт'}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={item.is_verified ? 'outline' : 'default'}
                            onClick={() => void onToggleVerification(item)}
                            disabled={busyId === item.id || item.is_owner}
                          >
                            <BadgeCheck className="size-4" />
                            {item.is_owner ? 'Главный администратор' : item.is_verified ? 'Снять галочку' : 'Выдать галочку'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => { setResettingAccount(item); setNewAccountPassword('') }}
                            disabled={busyId === item.id || item.is_owner}
                          >
                            <KeyRound className="size-4" />
                            Сменить пароль
                          </Button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            ) : activeContent === 'updates' ? (
              <section className="mt-5 space-y-5">
                <div className="rounded-2xl border border-sky-300/60 bg-gradient-to-br from-sky-50 via-card to-emerald-50 p-4 shadow-sm dark:border-sky-800/70 dark:from-sky-950/30 dark:via-card dark:to-emerald-950/20 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-200">
                        <History className="size-6" aria-hidden />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-lg font-extrabold">Новогоднее оформление</h2>
                        <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
                          Включает гирлянду, лёгкий снегопад, снежный низ страницы и зимние акценты для всех посетителей сайта.
                        </p>
                        <p className="mt-2 text-xs font-bold text-muted-foreground">
                          {winterModeSettingsLoading
                            ? 'Загружаем состояние…'
                            : winterModeEnabled
                              ? 'Сейчас включено для всех'
                              : 'Сейчас выключено для всех'}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs font-bold text-muted-foreground">
                        {winterModeSaving
                          ? 'Сохраняем…'
                          : winterModeEnabled
                            ? 'Вкл.'
                            : 'Выкл.'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={winterModeEnabled}
                        aria-label={winterModeEnabled ? 'Выключить новогоднее оформление для всех' : 'Включить новогоднее оформление для всех'}
                        disabled={winterModeSettingsLoading || winterModeSaving}
                        onClick={() => void onToggleWinterMode()}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 ${
                          winterModeEnabled ? 'bg-emerald-600' : 'bg-muted-foreground/35'
                        }`}
                      >
                        <span
                          className={`inline-block size-5 rounded-full bg-white shadow-sm transition-transform ${
                            winterModeEnabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                  <p className="mt-3 border-t border-sky-200/70 pt-3 text-xs leading-relaxed text-muted-foreground dark:border-sky-900/70">
                    Выключи режим после праздников — украшения исчезнут у всех. Позже сможешь включить его снова одним нажатием. Каждый посетитель также может скрыть украшения только у себя в настройках оформления.
                  </p>
                </div>

                <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
                  <div className="flex items-center gap-2">
                    <History className="size-5 text-primary" />
                    <h2 className="text-xl font-bold">Добавить обновление</h2>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Запись сразу появится в истории обновлений на странице «Информация».
                  </p>
                  <form onSubmit={(event) => void onCreateSiteUpdate(event)} className="mt-4 space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="site-update-title">Название обновления</Label>
                      <Input
                        id="site-update-title"
                        value={updateTitle}
                        onChange={(event) => setUpdateTitle(event.target.value)}
                        maxLength={120}
                        placeholder="Например: Обновление сайта 2.4"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="site-update-description">Что изменилось</Label>
                      <Textarea
                        id="site-update-description"
                        value={updateDescription}
                        onChange={(event) => setUpdateDescription(event.target.value)}
                        maxLength={1200}
                        rows={4}
                        placeholder="Опиши новые функции и исправления..."
                        required
                      />
                      <p className="text-right text-xs text-muted-foreground">{updateDescription.length}/1200</p>
                    </div>
                    <Button type="submit" disabled={savingUpdate || !updateTitle.trim() || !updateDescription.trim()}>
                      <Plus />
                      {savingUpdate ? 'Публикуем…' : 'Опубликовать обновление'}
                    </Button>
                  </form>
                </div>

                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-bold">Опубликованные записи</h3>
                    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                      {siteUpdates.length}
                    </span>
                  </div>
                  {siteUpdates.length === 0 ? (
                    <div className="rounded-xl border border-dashed bg-card/70 p-6 text-center text-sm text-muted-foreground">
                      История пока пустая. Добавь первое обновление.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {siteUpdates.map((item) => (
                        <article key={item.id} className="rounded-xl border bg-card p-3 shadow-sm sm:p-4">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="break-words font-bold text-primary">{item.title}</h4>
                              <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(item.created_at)}</p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => void onDeleteSiteUpdate(item)}
                              disabled={busyId === item.id}
                            >
                              <Trash2 />Удалить
                            </Button>
                          </div>
                          <p className="mt-3 break-words whitespace-pre-wrap text-sm">{item.description}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <>
            <div className="mt-3" />
            <Tabs value={activeList} onValueChange={(value) => void onChangeList(value)}>
              <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:inline-grid sm:w-auto sm:gap-0 sm:p-[3px]">
                <TabsTrigger value="pending" className="h-auto min-w-0 whitespace-normal px-2 py-2 text-xs leading-tight sm:px-4 sm:py-1.5 sm:text-sm">
                  На проверке
                </TabsTrigger>
                <TabsTrigger value="approved" className="h-auto min-w-0 whitespace-normal px-2 py-2 text-xs leading-tight sm:px-4 sm:py-1.5 sm:text-sm">
                  Опубликованные
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="mb-4 mt-5 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
              <div className="min-w-0">
                <h2 className="text-xl font-bold sm:text-2xl">{pageTitle}</h2>
                <p className="text-sm text-muted-foreground">{currentCount} {activeContent === 'news' ? (currentCount === 1 ? 'новость' : 'новостей') : (currentCount === 1 ? 'задание' : currentCount >= 2 && currentCount <= 4 ? 'задания' : 'заданий')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeContent === 'homework' && (
                  <Button type="button" onClick={() => setAddingHomework(true)}>
                    <Plus className="size-4" />Добавить ДЗ
                  </Button>
                )}
                <span className={`rounded-full px-3 py-1 text-xs font-bold sm:text-sm ${activeList === 'pending' ? 'bg-amber-500/10 text-amber-800 dark:text-amber-200' : 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'}`}>
                  {activeList === 'pending' ? 'На проверке' : 'Видны на сайте'}
                </span>
              </div>
            </div>
            {error && <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
            {loading ? (
              <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">Загружаем {activeContent === 'news' ? 'новости' : 'задания'}…</div>
            ) : currentCount === 0 ? (
              <div className="rounded-xl border border-dashed bg-card/70 p-6 text-center sm:p-10">
                <Check className="mx-auto size-9 text-emerald-600" />
                <p className="mt-3 font-display text-2xl font-bold sm:text-3xl">{activeList === 'pending' ? 'Всё проверено!' : `Пока нет опубликованных ${activeContent === 'news' ? 'новостей' : 'заданий'}`}</p>
                <p className="mt-1 text-sm text-muted-foreground">{activeList === 'pending' ? 'Новых предложений пока нет.' : `Одобренные ${activeContent === 'news' ? 'новости' : 'задания'} будут отображаться здесь.`}</p>
              </div>
            ) : activeContent === 'homework' ? (
              <div className="flex min-w-0 flex-col gap-3">
                {items.map((item) => (
                  <article key={item.id} className="min-w-0 rounded-xl border bg-card p-3 shadow-sm sm:p-4">
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="break-words font-extrabold uppercase tracking-wide text-primary">{item.subject}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">На {formatDate(item.due_date)}</p>
                      </div>
                      <p className="text-xs text-muted-foreground">Отправлено {formatDateTime(item.created_at)}</p>
                    </div>
                    <p className="mt-3 break-words whitespace-pre-wrap text-base">{item.task}</p>
                    <p className="mt-3 break-words text-sm font-semibold text-muted-foreground">Автор: {item.author_name}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {activeList === 'pending' && (
                        <>
                          <Button size="sm" onClick={() => void onReview(item, 'approved')} disabled={busyId === item.id}><Check />Опубликовать</Button>
                          <Button size="sm" variant="outline" onClick={() => void onReview(item, 'rejected')} disabled={busyId === item.id}><X />Отклонить</Button>
                        </>
                      )}
                      <Button size="sm" variant="outline" onClick={() => openEdit(item)} disabled={busyId === item.id}><Pencil />Изменить</Button>
                      <Button size="sm" variant="destructive" onClick={() => void onDelete(item)} disabled={busyId === item.id}><Trash2 />Удалить</Button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="flex min-w-0 flex-col gap-3">
                {newsItems.map((item) => (
                  <article key={item.id} className="min-w-0 rounded-xl border bg-card p-3 shadow-sm sm:p-4">
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="break-words font-extrabold text-primary">{item.title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">{item.type} · {formatDate(item.news_date)}</p>
                      </div>
                      <p className="text-xs text-muted-foreground">Отправлено {formatDateTime(item.created_at)}</p>
                    </div>
                    {item.image_url && (
                      <div className="mt-3 space-y-2">
                        <img
                          src={item.image_url}
                          alt={`Фотография к новости: ${item.title}`}
                          loading="lazy"
                          className="max-h-64 w-full rounded-lg border bg-muted object-contain"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void onRemoveNewsImage(item)}
                          disabled={busyId === item.id}
                        >
                          <X />Убрать фотографию
                        </Button>
                      </div>
                    )}
                    <p className="mt-3 break-words whitespace-pre-wrap text-base">{item.body}</p>
                    {item.link && <a className="mt-2 inline-block break-all text-sm text-primary underline" href={item.link} target="_blank" rel="noreferrer">{item.link}</a>}
                    <p className="mt-3 break-words text-sm font-semibold text-muted-foreground">Автор: {item.author_name}</p>
                    <div className="mt-4 space-y-3">
                      <div className="flex flex-col gap-1.5 sm:max-w-md">
                        <Label htmlFor={`news-image-${item.id}`}>Добавить или заменить фотографию</Label>
                        <NewsImagePicker
                          id={`news-image-${item.id}`}
                          file={selectedNewsImages[item.id] ?? null}
                          onFileChange={(file) => onSelectNewsImage(item, file)}
                          disabled={busyId === item.id}
                        />
                        <p className="text-xs text-muted-foreground">JPG, PNG, WEBP или GIF · до 5 МБ.</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => void onTogglePinNews(item)} disabled={busyId === item.id}>
                        <Pin />{item.is_pinned ? 'Открепить' : 'Закрепить'}
                      </Button>
                      {activeList === 'pending' && (
                        <>
                          <Button size="sm" onClick={() => void onReviewNews(item, 'approved')} disabled={busyId === item.id}><Check />Опубликовать</Button>
                          <Button size="sm" variant="outline" onClick={() => void onReviewNews(item, 'rejected')} disabled={busyId === item.id}><X />Отклонить</Button>
                        </>
                      )}
                      <Button size="sm" variant="outline" onClick={() => openEditNews(item)} disabled={busyId === item.id}><Pencil />Изменить</Button>
                      <Button size="sm" variant="destructive" onClick={() => void onDeleteNews(item)} disabled={busyId === item.id}><Trash2 />Удалить</Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
              </>
            )}
          </main>
        )}
      </div>

      <Dialog open={addingHomework} onOpenChange={(open) => { if (!open && !savingNewHomework) setAddingHomework(false) }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Добавить домашнее задание</DialogTitle>
            <DialogDescription>Задание сразу появится на сайте. Автором будет твой аккаунт, и запись отобразится в истории профиля.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void onCreateHomework(event)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-homework-subject">Предмет</Label>
              <Input id="new-homework-subject" value={newHomeworkSubject} onChange={(event) => setNewHomeworkSubject(event.target.value)} maxLength={60} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-homework-date">Дата выполнения</Label>
              <Input id="new-homework-date" type="date" value={newHomeworkDate} onChange={(event) => setNewHomeworkDate(event.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-homework-task">Текст задания</Label>
              <Textarea id="new-homework-task" value={newHomeworkTask} onChange={(event) => setNewHomeworkTask(event.target.value)} maxLength={2000} rows={5} required />
            </div>
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => setAddingHomework(false)} disabled={savingNewHomework}>Отмена</Button>
              <Button type="submit" disabled={savingNewHomework || !newHomeworkSubject.trim() || !newHomeworkTask.trim() || !newHomeworkDate}>
                {savingNewHomework ? 'Публикуем…' : 'Опубликовать ДЗ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open && !savingEdit) setEditing(null) }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Изменить задание</DialogTitle>
            <DialogDescription>Изменения сразу сохранятся в опубликованном задании или в заявке на проверке.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void onSaveEdit(event)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-homework-author">Автор</Label>
              <Input id="edit-homework-author" value={editAuthor} onChange={(event) => setEditAuthor(event.target.value)} maxLength={60} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-homework-subject">Предмет</Label>
              <Input id="edit-homework-subject" value={editSubject} onChange={(event) => setEditSubject(event.target.value)} maxLength={60} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-homework-date">Дата выполнения</Label>
              <Input id="edit-homework-date" type="date" value={editDate} onChange={(event) => setEditDate(event.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-homework-task">Текст задания</Label>
              <Textarea id="edit-homework-task" value={editTask} onChange={(event) => setEditTask(event.target.value)} maxLength={2000} rows={5} required />
            </div>
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={savingEdit}>Отмена</Button>
              <Button type="submit" disabled={savingEdit}>{savingEdit ? 'Сохраняем…' : 'Сохранить изменения'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editingNews !== null} onOpenChange={(open) => { if (!open && !savingNewsEdit) setEditingNews(null) }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Изменить новость</DialogTitle>
            <DialogDescription>Изменения сохранятся в предложении, в том числе если оно уже опубликовано.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void onSaveEditNews(event)} className="space-y-4">
            <div className="space-y-2"><Label htmlFor="edit-news-author">Автор</Label><Input id="edit-news-author" value={editNewsAuthor} onChange={(event) => setEditNewsAuthor(event.target.value)} maxLength={60} required /></div>
            <div className="space-y-2"><Label htmlFor="edit-news-date">Дата новости</Label><Input id="edit-news-date" type="date" value={editNewsDate} onChange={(event) => setEditNewsDate(event.target.value)} required /></div>
            <div className="space-y-2"><Label htmlFor="edit-news-type">Тип</Label><Input id="edit-news-type" value={editNewsType} onChange={(event) => setEditNewsType(event.target.value)} maxLength={50} required /></div>
            <div className="space-y-2"><Label htmlFor="edit-news-title">Заголовок</Label><Input id="edit-news-title" value={editNewsTitle} onChange={(event) => setEditNewsTitle(event.target.value)} maxLength={140} required /></div>
            <div className="space-y-2"><Label htmlFor="edit-news-body">Текст</Label><Textarea id="edit-news-body" value={editNewsBody} onChange={(event) => setEditNewsBody(event.target.value)} maxLength={5000} rows={6} required /></div>
            <div className="space-y-2"><Label htmlFor="edit-news-link">Ссылка (необязательно)</Label><Input id="edit-news-link" type="url" value={editNewsLink} onChange={(event) => setEditNewsLink(event.target.value)} maxLength={500} placeholder="https://..." /></div>
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => setEditingNews(null)} disabled={savingNewsEdit}>Отмена</Button>
              <Button type="submit" disabled={savingNewsEdit}>{savingNewsEdit ? 'Сохраняем…' : 'Сохранить изменения'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={resettingAccount !== null} onOpenChange={(open) => { if (!open && !savingAccountPassword) { setResettingAccount(null); setNewAccountPassword('') } }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Сменить пароль аккаунта</DialogTitle>
            <DialogDescription>
              Новый пароль будет установлен для @{resettingAccount?.username}. Передай его пользователю лично.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void onResetAccountPassword(event)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="reset-account-password">Новый временный пароль</Label>
              <Input
                id="reset-account-password"
                type="password"
                value={newAccountPassword}
                onChange={(event) => setNewAccountPassword(event.target.value)}
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                required
              />
              <p className="text-xs text-muted-foreground">Не менее 8 символов. Пользователь сможет сменить пароль в настройках аккаунта.</p>
            </div>
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => setResettingAccount(null)} disabled={savingAccountPassword}>Отмена</Button>
              <Button type="submit" disabled={savingAccountPassword || newAccountPassword.length < 8}>
                {savingAccountPassword ? 'Сохраняем…' : 'Установить пароль'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
