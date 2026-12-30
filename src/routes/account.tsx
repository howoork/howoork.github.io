import { useEffect, useState, type FormEvent } from 'react'
import { BadgeCheck, Camera, Check, Gift, KeyRound, LogOut, Save, ShieldCheck, Sparkles, Trophy, UserRound } from 'lucide-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  changeAccountPassword,
  getMyAccount,
  getSignedInAccount,
  registerAccount,
  signInAccount,
  signOutAccount,
  updateMyProfile,
  uploadProfileAvatar,
  type AccountProfile,
} from '@/lib/accounts'
import { getAchievementStats, achievementStats, type AchievementStats } from '@/lib/gamification'

export const Route = createFileRoute('/account')({
  head: () => ({ meta: [{ title: 'Аккаунт — 5 «В»' }] }),
  component: AccountPage,
})

function AccountPage() {
  const [profile, setProfile] = useState<AccountProfile | null>(null)
  const [achievements, setAchievements] = useState<AchievementStats>(achievementStats(0))
  const [isAdmin, setIsAdmin] = useState(false)
  const [checking, setChecking] = useState(true)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingAvatar, setSavingAvatar] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  useEffect(() => {
    if (!getSignedInAccount()) {
      setChecking(false)
      return
    }
    void getMyAccount()
      .then(async ({ profile: current, isAdmin: admin }) => {
        setProfile(current)
        setIsAdmin(admin)
        setDisplayName(current.display_name)
        setBio(current.bio)
        setAchievements(await getAchievementStats(current.id))
      })
      .catch((loadError) => {
        toast.error(loadError instanceof Error ? loadError.message : 'Не удалось загрузить аккаунт')
      })
      .finally(() => setChecking(false))
  }, [])

  useEffect(() => {
    const refreshProfileBadges = () => {
      if (!getSignedInAccount()) return
      void getMyAccount()
        .then(({ profile: current }) => setProfile(current))
        .catch(() => undefined)
    }
    window.addEventListener('site-secret-badges-changed', refreshProfileBadges)
    return () => window.removeEventListener('site-secret-badges-changed', refreshProfileBadges)
  }, [])

  async function onAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const current = mode === 'register'
        ? await registerAccount(username.trim(), password)
        : await signInAccount(username.trim(), password)
      const session = await getMyAccount()
      setProfile(session.profile ?? current)
      setIsAdmin(session.isAdmin)
      setDisplayName(session.profile.display_name)
      setBio(session.profile.bio)
      setAchievements(await getAchievementStats(session.profile.id))
      setPassword('')
      toast.success(mode === 'register' ? 'Аккаунт создан!' : 'Ты вошёл в аккаунт')
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Не удалось войти')
    } finally {
      setBusy(false)
    }
  }

  async function onSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSavingProfile(true)
    try {
      const updated = await updateMyProfile({ display_name: displayName, bio })
      setProfile(updated)
      toast.success('Профиль сохранён')
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Не удалось сохранить профиль')
    } finally {
      setSavingProfile(false)
    }
  }

  async function onAvatarChange(file: File | null) {
    if (!file) return
    setSavingAvatar(true)
    try {
      const updated = await uploadProfileAvatar(file)
      setProfile(updated)
      toast.success('Аватар обновлён')
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : 'Не удалось загрузить аватар')
    } finally {
      setSavingAvatar(false)
    }
  }

  async function onChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSavingPassword(true)
    try {
      await changeAccountPassword(newPassword)
      setNewPassword('')
      toast.success('Пароль изменён')
    } catch (passwordError) {
      toast.error(passwordError instanceof Error ? passwordError.message : 'Не удалось изменить пароль')
    } finally {
      setSavingPassword(false)
    }
  }

  function onLogout() {
    signOutAccount()
    setProfile(null)
    setAchievements(achievementStats(0))
    setIsAdmin(false)
    setPassword('')
    setMode('login')
    toast.success('Ты вышел из аккаунта')
  }

  if (checking) {
    return <main className="paper min-h-[60vh] py-12 pr-4 pl-14 sm:pr-6 sm:pl-16"><div className="mx-auto max-w-xl rounded-2xl border bg-card p-6 text-center text-muted-foreground">Загружаем аккаунт…</div></main>
  }

  return (
    <main className="paper min-h-screen py-8 pb-16 pr-4 pl-14 sm:pr-6 sm:pl-16">
      <div className="mx-auto max-w-xl space-y-5">
        <header className="flex items-center gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UserRound className="size-6" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Личный кабинет</p>
            <h1 className="font-display text-5xl font-bold text-primary">Аккаунт</h1>
          </div>
        </header>

        {!profile ? (
          <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
              <button type="button" onClick={() => { setMode('login'); setError('') }} className={`rounded-lg px-3 py-2 text-sm font-bold ${mode === 'login' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>Войти</button>
              <button type="button" onClick={() => { setMode('register'); setError('') }} className={`rounded-lg px-3 py-2 text-sm font-bold ${mode === 'register' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>Регистрация</button>
            </div>
            <h2 className="mt-5 text-xl font-bold">{mode === 'register' ? 'Создать аккаунт' : 'С возвращением!'}</h2>
            <p className="mt-1 text-sm text-muted-foreground">Нужны только никнейм и пароль. Электронная почта не требуется.</p>
            <form onSubmit={(event) => void onAuth(event)} className="mt-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="account-username">Никнейм</Label>
                <Input id="account-username" value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={24} autoComplete="username" placeholder="Например, Kostyaniche" required />
                {mode === 'register' && <p className="text-xs text-muted-foreground">От 3 до 24 символов: буквы, цифры, точка, дефис или подчёркивание.</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="account-password">Пароль</Label>
                <Input id="account-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={72} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} placeholder="Не менее 8 символов" required />
              </div>
              {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
              <Button type="submit" className="w-full" disabled={busy || !username.trim() || password.length < 8}>
                {busy ? 'Подключаем…' : mode === 'register' ? 'Зарегистрироваться' : 'Войти'}
              </Button>
            </form>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Не используй пароль от своей электронной почты или других важных аккаунтов. Без почты восстановить забытый пароль самостоятельно нельзя.</p>
          </section>
        ) : (
          <>
            <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-start gap-4">
                {profile.avatar_url ? (
                  <img src={profile.avatar_url} alt="" className="size-20 rounded-full border object-cover" />
                ) : (
                  <div className="flex size-20 shrink-0 items-center justify-center rounded-full bg-primary/10 text-3xl font-extrabold text-primary">{profile.display_name.charAt(0).toLocaleUpperCase('ru-RU')}</div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="break-words text-2xl font-extrabold">{profile.display_name}</h2>
                    {profile.is_verified && <BadgeCheck className="size-5 fill-sky-500 text-white" aria-label="Подтверждённый аккаунт" />}
                  </div>
                  <p className="text-sm text-muted-foreground">@{profile.username}</p>
                  {profile.secret_badges?.includes('secret-gift') && (
                    <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                      <Gift className="size-3.5" /> 🎁 Секретный подарок
                    </span>
                  )}
                  {isAdmin && <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300"><ShieldCheck className="size-3.5" /> Администратор</span>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button asChild size="sm" variant="outline"><Link to="/profile/$username" params={{ username: profile.username }}>Открыть профиль</Link></Button>
                    <Button type="button" size="sm" variant="ghost" onClick={onLogout}><LogOut className="size-4" />Выйти</Button>
                  </div>
                </div>
              </div>
              <div className="mt-4">
                <Label htmlFor="profile-avatar" className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold hover:bg-muted">
                  <Camera className="size-4" />{savingAvatar ? 'Загружаем…' : 'Изменить аватар'}
                </Label>
                <input id="profile-avatar" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={savingAvatar} onChange={(event) => { void onAvatarChange(event.target.files?.[0] ?? null); event.currentTarget.value = '' }} />
                <p className="mt-1 text-xs text-muted-foreground">JPG, PNG или WEBP · до 4 МБ.</p>
              </div>
            </section>

            <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground"><Trophy className="size-4 text-amber-500" /> Игровой прогресс</p>
                  <h3 className="mt-1 text-2xl font-extrabold">{achievements.xp} XP · уровень {achievements.level}</h3>
                  <p className="text-sm text-muted-foreground">{achievements.title}</p>
                </div>
                <span className="text-4xl" aria-hidden>{achievements.badge}</span>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${achievements.progress}%` }} /></div>
              <p className="mt-2 text-xs text-muted-foreground">Выполнено заданий: {achievements.completed}. Публикация домашнего задания — 15 XP; публикация новости — 10 XP. {achievements.level >= 5 ? 'Максимальный уровень достигнут.' : `Следующий бейдж — на ${achievements.nextAt} XP.`}</p>
              {profile.secret_badges?.includes('secret-gift') && (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                  <span className="text-3xl" aria-hidden>🎁</span>
                  <div><p className="font-bold">Секретный подарок</p><p className="text-xs text-muted-foreground">Редкий бейдж, который можно найти случайно.</p></div>
                </div>
              )}
              <div className="mt-3 rounded-xl bg-muted/50 p-3 text-sm">
                <p className="flex items-center gap-2 font-bold"><Sparkles className="size-4 text-primary" /> Как получать опыт</p>
                <p className="mt-1 text-muted-foreground">За опубликованное домашнее задание начисляется 15 XP, за опубликованную новость — 10 XP. Опыт начисляется только после одобрения администратором и один раз за каждую публикацию.</p>
              </div>
              <Button asChild size="sm" variant="outline" className="mt-3"><Link to="/profile/$username" params={{ username: profile.username }}>Посмотреть бейдж в профиле</Link></Button>
            </section>

            <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
              <h3 className="text-lg font-bold">Мой профиль</h3>
              <form onSubmit={(event) => void onSaveProfile(event)} className="mt-4 space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="profile-display-name">Отображаемое имя</Label>
                  <Input id="profile-display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={40} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-bio">О себе</Label>
                  <Textarea id="profile-bio" value={bio} onChange={(event) => setBio(event.target.value)} maxLength={240} rows={3} placeholder="Расскажи немного о себе…" />
                  <p className="text-right text-xs text-muted-foreground">{bio.length}/240</p>
                </div>
                <Button type="submit" disabled={savingProfile || !displayName.trim()}><Save className="size-4" />{savingProfile ? 'Сохраняем…' : 'Сохранить профиль'}</Button>
              </form>
            </section>

            <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
              <h3 className="flex items-center gap-2 text-lg font-bold"><KeyRound className="size-5 text-primary" />Сменить пароль</h3>
              <form onSubmit={(event) => void onChangePassword(event)} className="mt-4 flex flex-col gap-3 sm:flex-row">
                <Input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} maxLength={72} autoComplete="new-password" placeholder="Новый пароль" required />
                <Button type="submit" disabled={savingPassword || newPassword.length < 8}>{savingPassword ? 'Сохраняем…' : 'Изменить'}</Button>
              </form>
            </section>
          </>
        )}
      </div>
    </main>
  )
}
