import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { AppInstall } from '@/components/app-install'
import { isWinterDecorDisabled, setWinterDecorDisabled } from '@/lib/winter-decor'
import { getSiteFeatureSettings, SITE_WINTER_MODE_CHANGED_EVENT } from '@/lib/site-settings'
import { toast } from 'sonner'
import {
  disablePushNotifications,
  enablePushNotifications,
  restorePushSubscription,
  sendTestPushNotification,
  getPushNotificationPreferences,
  savePushNotificationPreferences,
  DEFAULT_PUSH_PREFERENCES,
  type PushNotificationPreferences,
} from '@/lib/site-notifications'
import { getSignedInAccount } from '@/lib/accounts'
import { achievementStats, getAchievementStats, type AchievementStats } from '@/lib/gamification'
import {
  Check,
  ChevronDown,
  ChevronUp,
  House,
  CalendarDays,
  Info,
  NotebookPen,
  Settings2,
  Star,
  UserRound,
  BadgeCheck,
  type LucideIcon,
} from 'lucide-react'

const TABS: Array<{ to: '/' | '/homework' | '/diary' | '/news'; label: string; icon: LucideIcon }> = [
  { to: '/', label: 'Главная', icon: House },
  { to: '/homework', label: 'Всё ДЗ', icon: NotebookPen },
  { to: '/diary', label: 'Дневник', icon: CalendarDays },
  { to: '/news', label: 'Информация', icon: Info },
]

type ThemeMode = 'light' | 'dark' | 'system'
type ResolvedTheme = 'light' | 'dark'
type AccentColor = 'blue' | 'green' | 'purple' | 'orange'
type TextSize = 'small' | 'normal' | 'large'

const THEME_STORAGE_KEY = 'vclass-theme'
const SETTINGS_STORAGE_KEY = 'vclass-appearance-settings'

const ACCENT_COLORS: Array<{ value: AccentColor; label: string; color: string }> = [
  { value: 'blue', label: 'Синий', color: '#3979d8' },
  { value: 'green', label: 'Зелёный', color: '#249b68' },
  { value: 'purple', label: 'Фиолетовый', color: '#9460ce' },
  { value: 'orange', label: 'Оранжевый', color: '#df8b32' },
]

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
}

function isAccentColor(value: unknown): value is AccentColor {
  return value === 'blue' || value === 'green' || value === 'purple' || value === 'orange'
}

function isTextSize(value: unknown): value is TextSize {
  return value === 'small' || value === 'normal' || value === 'large'
}

/** Tab bar with account shortcuts and expandable appearance settings. */
export function SiteTabs() {
  const [themeMode, setThemeMode] = useState<ThemeMode>('light')
  const [accentColor, setAccentColor] = useState<AccentColor>('blue')
  const [textSize, setTextSize] = useState<TextSize>('normal')
  const [compactMode, setCompactMode] = useState(false)
  const [animationsEnabled, setAnimationsEnabled] = useState(true)
  const [winterDecorEnabled, setWinterDecorEnabled] = useState(true)
  const [globalWinterEnabled, setGlobalWinterEnabled] = useState(false)
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [notificationBusy, setNotificationBusy] = useState(false)
  const [notificationPreferences, setNotificationPreferences] = useState<PushNotificationPreferences>(DEFAULT_PUSH_PREFERENCES)
  const [notificationPreferencesLoading, setNotificationPreferencesLoading] = useState(false)
  const [notificationPreferencesSaving, setNotificationPreferencesSaving] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [menuCollapsed, setMenuCollapsed] = useState(false)
  const [settingsReady, setSettingsReady] = useState(false)
  const [account, setAccount] = useState(() => getSignedInAccount())
  const [accountAchievements, setAccountAchievements] = useState<AchievementStats>(() => achievementStats(0))

  useEffect(() => {
    let active = true
    const refreshGlobalWinterMode = () => {
      void getSiteFeatureSettings()
        .then((settings) => {
          if (active) setGlobalWinterEnabled(settings.winterModeEnabled)
        })
        .catch(() => {
          // Keep the control hidden if the global setting cannot be confirmed.
        })
    }
    const handleGlobalWinterChange = (event: Event) => {
      const enabled = (event as CustomEvent<{ enabled?: boolean }>).detail?.enabled
      if (typeof enabled === 'boolean') setGlobalWinterEnabled(enabled)
      else refreshGlobalWinterMode()
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refreshGlobalWinterMode()
    }
    refreshGlobalWinterMode()
    const poll = window.setInterval(refreshGlobalWinterMode, 60_000)
    window.addEventListener(SITE_WINTER_MODE_CHANGED_EVENT, handleGlobalWinterChange)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      active = false
      window.clearInterval(poll)
      window.removeEventListener(SITE_WINTER_MODE_CHANGED_EVENT, handleGlobalWinterChange)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  useEffect(() => {
    const refreshAccount = () => setAccount(getSignedInAccount())
    window.addEventListener('site-account-changed', refreshAccount)
    return () => window.removeEventListener('site-account-changed', refreshAccount)
  }, [])
 
  useEffect(() => {
    let active = true
    if (!account?.id) {
      setNotificationPreferences(DEFAULT_PUSH_PREFERENCES)
      setNotificationPreferencesLoading(false)
      return
    }

    setNotificationPreferencesLoading(true)
    void getPushNotificationPreferences()
      .then((preferences) => {
        if (active) setNotificationPreferences(preferences)
      })
      .catch((error) => {
        if (active) {
          toast.error(error instanceof Error ? error.message : 'Не удалось загрузить настройки уведомлений.')
        }
      })
      .finally(() => {
        if (active) setNotificationPreferencesLoading(false)
      })

    return () => {
      active = false
    }
  }, [account?.id])

  useEffect(() => {
    let active = true
    const refreshAchievements = () => {
      if (!account) {
        setAccountAchievements(achievementStats(0))
        return
      }
      void getAchievementStats(account.id)
        .then((stats) => {
          if (active) setAccountAchievements(stats)
        })
        .catch(() => {
          if (active) setAccountAchievements(achievementStats(0))
        })
    }
    refreshAchievements()
    window.addEventListener('site-xp-changed', refreshAchievements)
    return () => {
      active = false
      window.removeEventListener('site-xp-changed', refreshAchievements)
    }
  }, [account])

  // Restore saved preferences after hydration. The old theme key is kept compatible.
  useEffect(() => {
    let saved: Record<string, unknown> = {}
    let legacyTheme: string | null = null

    try {
      const rawSettings = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
      if (rawSettings) {
        const parsed: unknown = JSON.parse(rawSettings)
        if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>
      }
      legacyTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
    } catch {
      // Settings remain usable for this visit if browser storage is unavailable.
    }

    const storedTheme = isThemeMode(saved.themeMode)
      ? saved.themeMode
      : isThemeMode(legacyTheme)
        ? legacyTheme
        : 'light'

    setThemeMode(storedTheme)
    if (isAccentColor(saved.accentColor)) setAccentColor(saved.accentColor)
    if (isTextSize(saved.textSize)) setTextSize(saved.textSize)
    if (typeof saved.compactMode === 'boolean') setCompactMode(saved.compactMode)
    if (typeof saved.animationsEnabled === 'boolean') {
      setAnimationsEnabled(saved.animationsEnabled)
    }
    setWinterDecorEnabled(
      typeof saved.winterDecorEnabled === 'boolean'
        ? saved.winterDecorEnabled
        : !isWinterDecorDisabled(),
    )
    if (saved.notificationsEnabled === true && 'Notification' in window && Notification.permission === 'granted') {
      setNotificationsEnabled(true)
    }
    setSettingsReady(true)
  }, [])

  // Apply the selected appearance. System mode tracks OS theme changes live.
  useEffect(() => {
    if (!settingsReady) return

    const root = document.documentElement
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')

    const applySettings = () => {
      const nextTheme: ResolvedTheme =
        themeMode === 'system' ? (mediaQuery.matches ? 'dark' : 'light') : themeMode

      root.classList.toggle('dark', nextTheme === 'dark')
      root.style.colorScheme = nextTheme
      root.dataset.accent = accentColor
      root.dataset.textSize = textSize
      root.classList.toggle('compact-mode', compactMode)
      root.classList.toggle('reduce-site-motion', !animationsEnabled)
    }

    applySettings()
    mediaQuery.addEventListener('change', applySettings)
    return () => mediaQuery.removeEventListener('change', applySettings)
  }, [settingsReady, themeMode, accentColor, textSize, compactMode, animationsEnabled])

  // Persist all preferences together, while retaining the legacy theme key.
  useEffect(() => {
    if (!settingsReady) return

    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({
          themeMode,
          accentColor,
          textSize,
          compactMode,
          animationsEnabled,
          winterDecorEnabled,
          notificationsEnabled,
        }),
      )
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode)
    } catch {
      // The settings still work for this page view when storage is unavailable.
    }
  }, [settingsReady, themeMode, accentColor, textSize, compactMode, animationsEnabled, winterDecorEnabled, notificationsEnabled])

  useEffect(() => {
    if (!settingsReady) return
    setWinterDecorDisabled(!winterDecorEnabled)
  }, [settingsReady, winterDecorEnabled])

  useEffect(() => {
    if (!settingsReady || !notificationsEnabled) return

    let active = true
    void restorePushSubscription()
      .then((restored) => {
        if (active && !restored) setNotificationsEnabled(false)
      })
      .catch(() => {
        // Keep the stored preference enabled during a temporary network outage.
      })

    return () => {
      active = false
    }
  }, [settingsReady, notificationsEnabled, account?.id])

  async function toggleSiteNotifications() {
    if (notificationBusy) return
    setNotificationBusy(true)
    try {
      if (notificationsEnabled) {
        try {
          await disablePushNotifications()
          toast.success('Уведомления выключены')
        } finally {
          setNotificationsEnabled(false)
        }
      } else {
        await enablePushNotifications()
        setNotificationsEnabled(true)
        toast.success('Фоновые уведомления включены')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось изменить настройки уведомлений.')
    } finally {
      setNotificationBusy(false)
    }
  }

  async function sendTestNotification() {
    try {
      await sendTestPushNotification()
      toast.success('Тестовое push-уведомление отправлено')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось отправить тестовое уведомление.')
    }
  }

  async function changeNotificationPreference(
    key: keyof PushNotificationPreferences,
    checked: boolean,
  ) {
    if (!account) {
      toast.error('Сначала войди в аккаунт, чтобы сохранять настройки уведомлений.')
      return
    }
    const previous = notificationPreferences
    const next = { ...previous, [key]: checked }
    setNotificationPreferences(next)
    setNotificationPreferencesSaving(true)
    try {
      const saved = await savePushNotificationPreferences(next)
      setNotificationPreferences(saved)
      toast.success('Настройки уведомлений сохранены')
    } catch (error) {
      setNotificationPreferences(previous)
      toast.error(error instanceof Error ? error.message : 'Не удалось сохранить настройки уведомлений.')
    } finally {
      setNotificationPreferencesSaving(false)
    }
  }

  return (
    <div
      className={`sticky top-0 z-40 transition-colors duration-300 motion-reduce:transition-none ${
        menuCollapsed
          ? 'border-b-0 bg-transparent shadow-none backdrop-blur-0'
          : 'border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75'
      }`}
    >
      {/* Everything in the top menu is inside this animated region. */}
      <div
        id="appearance-menu"
        className="w-full overflow-hidden transition-[max-height,opacity] duration-300 ease-in-out motion-reduce:transition-none"
        style={{ maxHeight: menuCollapsed ? 0 : 1000, opacity: menuCollapsed ? 0 : 1 }}
        aria-hidden={menuCollapsed}
        inert={menuCollapsed}
      >
        <nav
          aria-label="Разделы сайта"
          className="mx-auto flex w-full max-w-content flex-col gap-1 px-1.5 py-2 sm:flex-row sm:items-stretch sm:gap-2 sm:px-6"
        >
          <div className="grid grid-cols-4 items-stretch gap-1 sm:contents">
            {TABS.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: true }}
                className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-bold text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none sm:flex-none sm:flex-row sm:gap-2 sm:px-4 sm:py-2.5 sm:text-base data-[status=active]:bg-primary data-[status=active]:text-primary-foreground data-[status=active]:shadow-sm"
              >
                <Icon className="size-5 shrink-0" aria-hidden />
                <span className="whitespace-nowrap">{label}</span>
              </Link>
            ))}
          </div>
          <div className="flex items-center justify-center gap-2 py-1 sm:contents">
            <Link
              to="/account"
              aria-label={account ? `Аккаунт @${account.username}, ${accountAchievements.title}, ${accountAchievements.xp} XP` : 'Войти или зарегистрироваться'}
              title={account ? `@${account.username} · ${accountAchievements.title} · ${accountAchievements.xp} XP` : 'Аккаунт'}
              className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-2 self-center rounded-full border border-border bg-card px-3 text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-11 sm:px-3"
            >
              {account?.avatar_url ? (
                <img src={account.avatar_url} alt="" className="size-7 rounded-full object-cover" />
              ) : (
                <UserRound className="size-4" aria-hidden />
              )}
              <span className="inline max-w-24 truncate text-xs font-bold">{account ? account.username : 'Аккаунт'}</span>
              {account?.is_verified && <BadgeCheck className="size-3.5 shrink-0 fill-sky-500 text-white" aria-label="Подтверждённый аккаунт" />}
              {account && <span className="shrink-0 text-sm leading-none" title={accountAchievements.title}>{accountAchievements.badge}</span>}
            </Link>
            <Link
              to="/admin"
              aria-label="Открыть панель администратора"
              title="Панель администратора"
              className="inline-flex size-10 shrink-0 self-center items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors outline-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-11"
            >
              <Star className="size-4" aria-hidden />
            </Link>
            <button
              type="button"
              aria-label="Дополнительные настройки оформления"
              aria-expanded={settingsOpen}
              aria-controls="appearance-settings"
              title="Настройки оформления"
              onClick={() => setSettingsOpen((open) => !open)}
              className={`inline-flex size-10 shrink-0 self-center items-center justify-center rounded-full border border-border bg-card shadow-sm transition-colors outline-none hover:border-primary/40 hover:bg-primary/10 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-11 ${
                settingsOpen
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:text-primary'
              }`}
            >
              <Settings2 className="size-4" aria-hidden />
            </button>
          </div>
        </nav>

        <div className="mx-auto flex max-w-content items-center justify-center px-2 pb-2 sm:px-6">
          <AppInstall />
        </div>

          {settingsOpen && (
            <div className="mx-auto flex max-w-content justify-center px-2 pb-2 sm:px-6">
              <section
              id="appearance-settings"
              aria-label="Дополнительные настройки оформления"
              className="mt-3 max-h-[calc(100dvh_-_190px)] w-full max-w-2xl touch-pan-y overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-lg sm:max-h-none sm:overflow-visible sm:p-5"
            >
              <div className="mb-4 text-center">
                <h2 className="text-base font-extrabold">Дополнительные настройки</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Настройте внешний вид сайта под себя
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 sm:gap-x-6">
                <label className="block text-sm font-bold">
                  Режим темы
                  <select
                    value={themeMode}
                    onChange={(event) => setThemeMode(event.target.value as ThemeMode)}
                    className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm font-semibold text-foreground outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    <option value="system">Автоматически (по устройству)</option>
                    <option value="light">Всегда светлая</option>
                    <option value="dark">Всегда тёмная</option>
                  </select>
                </label>

                <label className="block text-sm font-bold">
                  Размер текста
                  <select
                    value={textSize}
                    onChange={(event) => setTextSize(event.target.value as TextSize)}
                    className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm font-semibold text-foreground outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    <option value="small">Маленький</option>
                    <option value="normal">Обычный</option>
                    <option value="large">Большой</option>
                  </select>
                </label>

                <fieldset>
                  <legend className="text-sm font-bold">Цвет оформления</legend>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {ACCENT_COLORS.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        aria-label={item.label}
                        aria-pressed={accentColor === item.value}
                        title={item.label}
                        onClick={() => setAccentColor(item.value)}
                        className={`inline-flex size-9 items-center justify-center rounded-full border-2 transition-transform outline-none hover:scale-105 focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                          accentColor === item.value
                            ? 'border-foreground ring-2 ring-ring ring-offset-2 ring-offset-card'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: item.color }}
                      >
                        {accentColor === item.value && (
                          <Check className="size-4 text-white drop-shadow" aria-hidden />
                        )}
                      </button>
                    ))}
                    <span className="ml-1 text-xs text-muted-foreground">
                      {ACCENT_COLORS.find((item) => item.value === accentColor)?.label}
                    </span>
                  </div>
                </fieldset>

                <div className="flex flex-col gap-3">
                  <PreferenceSwitch
                    label="Компактный режим"
                    description="Меньше отступов, больше информации на экране"
                    checked={compactMode}
                    onChange={setCompactMode}
                  />
                  <PreferenceSwitch
                    label="Анимации"
                    description="Можно отключить плавные эффекты"
                    checked={animationsEnabled}
                    onChange={setAnimationsEnabled}
                  />
                  {globalWinterEnabled && (
                    <PreferenceSwitch
                      label="Показывать новогоднее оформление"
                      description="Снег, гирлянда и зимние украшения только на этом устройстве"
                      checked={winterDecorEnabled}
                      onChange={setWinterDecorEnabled}
                    />
                  )}
                </div>

                <div className="sm:col-span-2 rounded-xl border border-border bg-muted/40 p-2.5 sm:p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 py-1">
                      <h3 className="text-sm font-extrabold">Уведомления</h3>
                      <p className="text-[11px] text-muted-foreground">Новые задания, новости и изменения расписания</p>
                    </div>
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="max-w-[124px] text-left text-[11px] font-bold leading-tight text-muted-foreground">
                        {notificationBusy
                          ? notificationsEnabled
                            ? 'Уведомления выключаются…'
                            : 'Уведомления включаются…'
                          : notificationsEnabled
                            ? 'Вкл.'
                            : 'Выкл.'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={notificationsEnabled}
                        aria-label={notificationsEnabled ? 'Выключить уведомления' : 'Включить уведомления'}
                        disabled={notificationBusy}
                        onClick={() => void toggleSiteNotifications()}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60 ${
                          notificationsEnabled ? 'bg-primary' : 'bg-muted-foreground/35'
                        }`}
                      >
                        <span className={`inline-block size-5 rounded-full bg-white shadow-sm transition-transform ${
                          notificationsEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`} />
                      </button>
                    </div>
                  </div>
                  <div id="notification-details" className="mt-3 space-y-3 border-t border-border/70 pt-3">
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Выбери, о каких событиях сайт будет присылать push-уведомления. Настройки сохраняются в аккаунте и действуют на всех твоих устройствах.
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <PreferenceSwitch
                          label="Домашние задания"
                          description="Когда новое ДЗ опубликовано или изменено"
                          checked={notificationPreferences.homework}
                          disabled={!account || notificationPreferencesLoading || notificationPreferencesSaving}
                          onChange={(checked) => void changeNotificationPreference('homework', checked)}
                        />
                        <PreferenceSwitch
                          label="Новости"
                          description="Когда появляется новая или обновлённая новость"
                          checked={notificationPreferences.news}
                          disabled={!account || notificationPreferencesLoading || notificationPreferencesSaving}
                          onChange={(checked) => void changeNotificationPreference('news', checked)}
                        />
                        <PreferenceSwitch
                          label="Расписание"
                          description="Когда администратор меняет расписание уроков"
                          checked={notificationPreferences.timetable}
                          disabled={!account || notificationPreferencesLoading || notificationPreferencesSaving}
                          onChange={(checked) => void changeNotificationPreference('timetable', checked)}
                        />
                        {account?.is_admin && (
                          <PreferenceSwitch
                            label="Заявки на проверку"
                            description="Уведомлять о новых ДЗ, новостях и сообщениях об ошибках или предложениях. По умолчанию выключено."
                            checked={notificationPreferences.moderationSubmissions}
                            disabled={notificationPreferencesLoading || notificationPreferencesSaving}
                            onChange={(checked) => void changeNotificationPreference('moderationSubmissions', checked)}
                          />
                        )}
                      </div>
                      {!account && (
                        <p className="text-xs text-muted-foreground">Войди в аккаунт, чтобы настроить уведомления.</p>
                      )}
                      {notificationPreferencesLoading && (
                        <p className="text-xs text-muted-foreground">Загружаем настройки…</p>
                      )}
                      {notificationsEnabled && (
                        <button
                          type="button"
                          onClick={() => void sendTestNotification()}
                          className="rounded-lg border border-border bg-card px-2.5 py-2 text-xs font-bold text-foreground hover:bg-muted"
                        >
                          Отправить тест
                        </button>
                      )}
                  </div>
                </div>
              </div>
              </section>
            </div>
          )}
      </div>

      {/* This is the only visible part when the whole menu is collapsed. */}
      <div className="mx-auto flex max-w-content justify-center px-2 sm:px-6">
        <button
          type="button"
          aria-label={menuCollapsed ? 'Развернуть меню' : 'Свернуть меню'}
          aria-expanded={!menuCollapsed}
          aria-controls="appearance-menu"
          title={menuCollapsed ? 'Развернуть меню' : 'Свернуть меню'}
          onClick={() => setMenuCollapsed((collapsed) => !collapsed)}
          className={`inline-flex h-7 w-14 items-center justify-center border border-border bg-card/95 text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none ${
            menuCollapsed
              ? 'rounded-b-xl rounded-t-none border-t-0'
              : 'mt-1 rounded-full'
          }`}
        >
          {menuCollapsed ? (
            <ChevronUp className="size-5" aria-hidden />
          ) : (
            <ChevronDown className="size-5" aria-hidden />
          )}
        </button>
      </div>
    </div>
  )
}

function PreferenceSwitch({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-bold">{label}</p>
        <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? 'bg-primary' : 'bg-muted-foreground/35'
        }`}
      >
        <span
          className={`inline-block size-4 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  )
}
