import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { AppInstall } from '@/components/app-install'
import { getSignedInAccount } from '@/lib/accounts'
import { achievementStats, getAchievementStats, type AchievementStats } from '@/lib/gamification'
import {
  Check,
  ChevronDown,
  ChevronUp,
  House,
  CalendarDays,
  Info,
  Moon,
  NotebookPen,
  Settings2,
  Star,
  Sun,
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

/** Tab bar, theme switch and expandable appearance settings. */
export function SiteTabs() {
  const [themeMode, setThemeMode] = useState<ThemeMode>('light')
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light')
  const [accentColor, setAccentColor] = useState<AccentColor>('blue')
  const [textSize, setTextSize] = useState<TextSize>('normal')
  const [compactMode, setCompactMode] = useState(false)
  const [animationsEnabled, setAnimationsEnabled] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [menuCollapsed, setMenuCollapsed] = useState(false)
  const [settingsReady, setSettingsReady] = useState(false)
  const [account, setAccount] = useState(() => getSignedInAccount())
  const [accountAchievements, setAccountAchievements] = useState<AchievementStats>(() => achievementStats(0))

  useEffect(() => {
    const refreshAccount = () => setAccount(getSignedInAccount())
    window.addEventListener('site-account-changed', refreshAccount)
    return () => window.removeEventListener('site-account-changed', refreshAccount)
  }, [])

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
      setResolvedTheme(nextTheme)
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
        }),
      )
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode)
    } catch {
      // The settings still work for this page view when storage is unavailable.
    }
  }, [settingsReady, themeMode, accentColor, textSize, compactMode, animationsEnabled])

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
              className="group inline-flex h-11 max-w-[15rem] min-w-0 shrink-0 items-center gap-2.5 self-center rounded-full border border-border/80 bg-card/95 px-2.5 text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-3"
            >
              <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-primary ring-1 ring-border/70">
                {account?.avatar_url ? (
                  <img src={account.avatar_url} alt="" className="size-full rounded-full object-cover" />
                ) : (
                  <UserRound className="size-4" aria-hidden />
                )}
                {account?.is_verified && (
                  <BadgeCheck
                    className="absolute -bottom-1 -right-1 size-4 fill-sky-500 text-white drop-shadow-sm"
                    aria-label="Подтверждённый аккаунт"
                  />
                )}
              </span>
              <span className="max-w-24 truncate text-xs font-extrabold sm:max-w-28">
                {account ? account.username : 'Войти'}
              </span>
              {account && (
                <span
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-secondary px-2 text-xs font-extrabold text-secondary-foreground"
                  title={accountAchievements.title}
                >
                  <span className="leading-none">{accountAchievements.badge}</span>
                  <span className="tabular-nums">{accountAchievements.xp} XP</span>
                </span>
              )}
            </Link>
            <Link
              to="/admin"
              aria-label="Открыть панель администратора"
              title="Панель администратора"
              className="inline-flex size-11 shrink-0 self-center items-center justify-center rounded-full border border-border/80 bg-card/95 text-muted-foreground shadow-sm transition-colors outline-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Star className="size-4" aria-hidden />
            </Link>
          </div>
        </nav>

        <div className="mx-auto flex max-w-content items-center justify-center px-2 pb-2 sm:px-6">
          <AppInstall />
        </div>

        <div className="mx-auto flex max-w-content flex-col items-center px-2 pb-2 sm:px-6">
          <div
            role="group"
            aria-label="Тема оформления"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card/85 p-1 shadow-sm"
          >
            <button
              type="button"
              aria-pressed={resolvedTheme === 'light'}
              onClick={() => setThemeMode('light')}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-4 sm:text-sm ${
                resolvedTheme === 'light'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Sun className="size-4" aria-hidden />
              Светлая
            </button>
            <button
              type="button"
              aria-pressed={resolvedTheme === 'dark'}
              onClick={() => setThemeMode('dark')}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-4 sm:text-sm ${
                resolvedTheme === 'dark'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Moon className="size-4" aria-hidden />
              Тёмная
            </button>
            <button
              type="button"
              aria-label="Дополнительные настройки оформления"
              aria-expanded={settingsOpen}
              aria-controls="appearance-settings"
              title="Дополнительные настройки"
              onClick={() => setSettingsOpen((open) => !open)}
              className={`ml-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                settingsOpen
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Settings2 className="size-4" aria-hidden />
            </button>
          </div>

          {settingsOpen && (
            <section
              id="appearance-settings"
              aria-label="Дополнительные настройки оформления"
              className="mt-3 w-full max-w-2xl rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-lg sm:p-5"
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
                </div>
              </div>
            </section>
          )}
        </div>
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
}: {
  label: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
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
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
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
