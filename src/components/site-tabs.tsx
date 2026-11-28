import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { House, Info, Moon, NotebookPen, Sun, type LucideIcon } from 'lucide-react'

const TABS: Array<{ to: '/' | '/homework' | '/news'; label: string; icon: LucideIcon }> = [
  { to: '/', label: 'Главная', icon: House },
  { to: '/homework', label: 'Всё ДЗ', icon: NotebookPen },
  { to: '/news', label: 'Информация', icon: Info },
]

type Theme = 'light' | 'dark'
const THEME_STORAGE_KEY = 'vclass-theme'

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.style.colorScheme = theme
}

/** Tab bar and appearance switch shown at the top of every page. */
export function SiteTabs() {
  const [theme, setTheme] = useState<Theme>('light')

  // Light is the default. Restore the visitor's last selection after hydration.
  useEffect(() => {
    let savedTheme: string | null = null
    try {
      savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
    } catch {
      // Storage can be unavailable in private or restricted browser contexts.
    }

    const initialTheme: Theme = savedTheme === 'dark' ? 'dark' : 'light'
    setTheme(initialTheme)
    applyTheme(initialTheme)
  }, [])

  function changeTheme(nextTheme: Theme) {
    setTheme(nextTheme)
    applyTheme(nextTheme)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
    } catch {
      // The switch still works for this page view when storage is unavailable.
    }
  }

  return (
    <div className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <nav
        aria-label="Разделы сайта"
        className="mx-auto flex max-w-content gap-1 px-2 py-2 sm:gap-2 sm:px-6"
      >
        {TABS.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            activeOptions={{ exact: true }}
            className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-bold text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none sm:flex-none sm:flex-row sm:gap-2 sm:px-5 sm:py-2.5 sm:text-base data-[status=active]:bg-primary data-[status=active]:text-primary-foreground data-[status=active]:shadow-sm"
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            <span>{label}</span>
          </Link>
        ))}
      </nav>

      <div className="mx-auto flex max-w-content justify-center px-2 pb-3 sm:px-6">
        <div
          role="group"
          aria-label="Тема оформления"
          className="inline-flex items-center gap-1 rounded-full border border-border bg-card/85 p-1 shadow-sm"
        >
          <button
            type="button"
            aria-pressed={theme === 'light'}
            onClick={() => changeTheme('light')}
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-4 sm:text-sm ${
              theme === 'light'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <Sun className="size-4" aria-hidden />
            Светлая
          </button>
          <button
            type="button"
            aria-pressed={theme === 'dark'}
            onClick={() => changeTheme('dark')}
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-4 sm:text-sm ${
              theme === 'dark'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <Moon className="size-4" aria-hidden />
            Тёмная
          </button>
        </div>
      </div>
    </div>
  )
}
