import { Link } from '@tanstack/react-router'
import { House, Info, NotebookPen, type LucideIcon } from 'lucide-react'

const TABS: Array<{ to: '/' | '/homework' | '/news'; label: string; icon: LucideIcon }> = [
  { to: '/', label: 'Главная', icon: House },
  { to: '/homework', label: 'Всё ДЗ', icon: NotebookPen },
  { to: '/news', label: 'Информация', icon: Info },
]

/** Tab bar at the top of every page. */
export function SiteTabs() {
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
    </div>
  )
}
