import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Smartphone } from 'lucide-react'

type InstallChoice = 'accepted' | 'dismissed'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: InstallChoice; platform: string }>
}

type NavigatorWithWebInstall = Navigator & {
  install?: () => Promise<unknown>
}

declare global {
  interface Window {
    __howorkInstallPrompt?: BeforeInstallPromptEvent | null
  }
}

const INSTALL_PROMPT_KEY = 'howork-app-install-prompt-v1'
const INSTALL_PROMPT_RESOLVED_KEY = 'howork-app-install-prompt-resolved-v1'
const INSTALL_PROMPT_PENDING_KEY = 'howork-app-install-prompt-pending-v1'
const INSTALL_PROMPT_RESOLVED_EVENT = 'howork-install-prompt-resolved'

function finishInstallPrompt() {
  try {
    window.localStorage.setItem(INSTALL_PROMPT_RESOLVED_KEY, 'done')
    window.localStorage.removeItem(INSTALL_PROMPT_PENDING_KEY)
  } catch {
    // The in-page event still releases the update announcement for this visit.
  }
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${INSTALL_PROMPT_PENDING_KEY}=; Max-Age=0; Path=/; SameSite=Lax${secure}`
  } catch {
    // The local storage marker remains the primary persistent record.
  }
  window.dispatchEvent(new Event(INSTALL_PROMPT_RESOLVED_EVENT))
}

/** A compact install shortcut and a one-time first-visit invitation. */
export function AppInstall() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [showInstructions, setShowInstructions] = useState(false)
  const [isInstalled, setIsInstalled] = useState(false)
  const [isIOS, setIsIOS] = useState(false)

  useEffect(() => {
    const standaloneNavigator = window.navigator as Navigator & { standalone?: boolean }
    const standalone =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
      standaloneNavigator.standalone === true

    setIsInstalled(standalone)
    setIsIOS(/iPad|iPhone|iPod/i.test(window.navigator.userAgent))

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      const promptEvent = event as BeforeInstallPromptEvent
      window.__howorkInstallPrompt = promptEvent
      setInstallEvent(promptEvent)
      setShowInstructions(false)
    }

    // The event can fire while the browser is still loading React. Recover the
    // prompt captured by the small early listener in index.html.
    if (window.__howorkInstallPrompt) {
      setInstallEvent(window.__howorkInstallPrompt)
    }

    const handleAppInstalled = () => {
      setIsInstalled(true)
      finishInstallPrompt()
      setDialogOpen(false)
      setInstallEvent(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    if (!standalone) {
      let alreadyShown = false
      let installChoicePending = false
      try {
        alreadyShown = window.localStorage.getItem(INSTALL_PROMPT_KEY) === 'shown'
        installChoicePending = window.localStorage.getItem(INSTALL_PROMPT_PENDING_KEY) === 'pending'
      } catch {
        // Cookie state below remains available when local storage is blocked.
      }
      try {
        const cookies = document.cookie.split(';').map((item) => item.trim())
        alreadyShown = alreadyShown || cookies.includes(`${INSTALL_PROMPT_KEY}=shown`)
        installChoicePending =
          installChoicePending || cookies.includes(`${INSTALL_PROMPT_PENDING_KEY}=pending`)
      } catch {
        // The invitation still works for this visit if cookies are blocked too.
      }

      if (alreadyShown && installChoicePending) {
        // A previous visit ended before the user chose; show the invitation again.
        setDialogOpen(true)
      } else if (alreadyShown) {
        // Existing visitors have already completed or previously dismissed the invitation.
        finishInstallPrompt()
      } else {
        try {
          window.localStorage.setItem(INSTALL_PROMPT_KEY, 'shown')
          window.localStorage.setItem(INSTALL_PROMPT_PENDING_KEY, 'pending')
        } catch {
          // The persistent cookies below remain as a fallback.
        }
        try {
          const secure = window.location.protocol === 'https:' ? '; Secure' : ''
          document.cookie = `${INSTALL_PROMPT_KEY}=shown; Max-Age=31536000; Path=/; SameSite=Lax${secure}`
          document.cookie = `${INSTALL_PROMPT_PENDING_KEY}=pending; Max-Age=31536000; Path=/; SameSite=Lax${secure}`
        } catch {
          // Keep the first-visit invitation usable when cookies are blocked.
        }
        setDialogOpen(true)
      }
    } else {
      // Installed PWA users do not need the browser install invitation.
      finishInstallPrompt()
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  const openDialog = () => {
    setShowInstructions(false)
    setDialogOpen(true)
  }

  const install = async () => {
    // Chrome/Edge 158+ provide the Web Install API on desktop. Call it directly
    // from this click handler so the browser receives the required user gesture.
    const webNavigator = window.navigator as NavigatorWithWebInstall
    if (typeof webNavigator.install === 'function') {
      try {
        await webNavigator.install()
        setIsInstalled(true)
        finishInstallPrompt()
        setDialogOpen(false)
        return
      } catch (error) {
        const errorName = error instanceof Error ? error.name : ''

        // The user may close the browser's own confirmation. Keep the site usable.
        if (errorName === 'AbortError') {
          finishInstallPrompt()
          setDialogOpen(false)
          return
        }

        // If the newer API is blocked or cannot run, try Chrome's classic prompt.
        const fallbackEvent = installEvent ?? window.__howorkInstallPrompt ?? null
        if (!fallbackEvent) {
          setShowInstructions(true)
          return
        }
      }
    }

    // Classic Chromium PWA install prompt (Chrome 76+ / Edge 79+).
    const promptEvent = installEvent ?? window.__howorkInstallPrompt ?? null
    if (promptEvent) {
      setInstallEvent(null)
      window.__howorkInstallPrompt = null
      try {
        await promptEvent.prompt()
        const choice = await promptEvent.userChoice
        finishInstallPrompt()
        setDialogOpen(false)
        if (choice.outcome === 'accepted') setIsInstalled(true)
      } catch {
        setShowInstructions(true)
      }
      return
    }

    // Safari/iOS and browsers that have not made the install prompt available
    // must use the browser's own Install/Add to Home Screen menu.
    setShowInstructions(true)
  }

  if (isInstalled) return null

  const dialog = dialogOpen ? (
    <div
      className="app-install-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          finishInstallPrompt()
          setDialogOpen(false)
        }
      }}
    >
      <section
        className="app-install-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-install-title"
      >
        <div className="app-install-icon" aria-hidden>
          <Smartphone className="size-7" />
        </div>
        <h2 id="app-install-title" className="app-install-title">
          {showInstructions ? 'Как установить приложение' : 'Установить приложение сайта?'}
        </h2>
        <p className="app-install-description">
          {showInstructions
            ? isIOS
              ? 'Откройте сайт в Safari, нажмите «Поделиться», выберите «На экран Домой» и подтвердите добавление.'
              : 'В этом браузере автоматическая установка недоступна. Откройте меню браузера и выберите «Установить приложение» или «Добавить на главный экран».'
            : 'Установите сайт на телефон или компьютер, чтобы открывать его отдельно, как обычное приложение.'}
        </p>
        <div className={`app-install-actions${showInstructions ? ' app-install-actions--single' : ''}`}>
          {showInstructions ? (
            <button
              type="button"
              className="app-install-action app-install-action--primary"
              onClick={() => {
                finishInstallPrompt()
                setDialogOpen(false)
              }}
            >
              Понятно
            </button>
          ) : (
            <>
              <button
                type="button"
                className="app-install-action app-install-action--primary"
                onClick={install}
              >
                Скачать
              </button>
              <button
                type="button"
                className="app-install-action app-install-action--secondary"
                onClick={() => {
                  finishInstallPrompt()
                  setDialogOpen(false)
                }}
              >
                Не сейчас
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  ) : null

  return (
    <>
      <button
        type="button"
        className="app-install-button"
        onClick={openDialog}
        aria-label="Скачать приложение сайта"
        title="Скачать приложение"
      >
        <Download className="size-4 shrink-0" aria-hidden />
        <span className="app-install-button-label">Скачать приложение</span>
      </button>
      {dialog && typeof document !== 'undefined' ? createPortal(dialog, document.body) : null}
    </>
  )
}
