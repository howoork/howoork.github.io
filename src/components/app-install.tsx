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

const INSTALL_PROMPT_KEY = 'howork-app-install-prompt-v1'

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
      setInstallEvent(event as BeforeInstallPromptEvent)
      setShowInstructions(false)
    }

    const handleAppInstalled = () => {
      setIsInstalled(true)
      setDialogOpen(false)
      setInstallEvent(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    if (!standalone) {
      let alreadyShown = false
      try {
        alreadyShown =
          window.localStorage.getItem(INSTALL_PROMPT_KEY) === 'shown' ||
          document.cookie.split(';').some((item) => item.trim() === `${INSTALL_PROMPT_KEY}=shown`)
      } catch {
        // The cookie check below may still work when local storage is unavailable.
      }

      if (!alreadyShown) {
        try {
          window.localStorage.setItem(INSTALL_PROMPT_KEY, 'shown')
        } catch {
          // The persistent cookie below remains as a fallback.
        }
        try {
          const secure = window.location.protocol === 'https:' ? '; Secure' : ''
          document.cookie = `${INSTALL_PROMPT_KEY}=shown; Max-Age=31536000; Path=/; SameSite=Lax${secure}`
        } catch {
          // Keep the first-visit invitation usable when cookies are blocked.
        }
        setDialogOpen(true)
      }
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
    // New Web Install API: available in current desktop Chrome/Edge releases.
    // It opens the browser's real installation confirmation for this site.
    const webNavigator = window.navigator as NavigatorWithWebInstall
    if (typeof webNavigator.install === 'function') {
      try {
        await webNavigator.install()
        setIsInstalled(true)
        setDialogOpen(false)
        return
      } catch (error) {
        // Closing the native dialog is a normal user choice, not an install error.
        if (error instanceof DOMException && error.name === 'AbortError') {
          setDialogOpen(false)
          return
        }
        // Older Chromium builds may expose the method but still rely on the event.
        if (!installEvent) {
          setShowInstructions(true)
          return
        }
      }
    }

    // Fallback for Chromium browsers that expose beforeinstallprompt.
    if (installEvent) {
      const promptEvent = installEvent
      setInstallEvent(null)
      try {
        await promptEvent.prompt()
        const choice = await promptEvent.userChoice
        setDialogOpen(false)
        if (choice.outcome === 'accepted') setIsInstalled(true)
      } catch {
        setShowInstructions(true)
      }
      return
    }

    // Safari/iOS and browsers without a web-install API require their own UI.
    setShowInstructions(true)
  }

  if (isInstalled) return null

  const dialog = dialogOpen ? (
    <div
      className="app-install-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setDialogOpen(false)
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
        <div className="app-install-actions">
          {showInstructions ? (
            <button
              type="button"
              className="app-install-action app-install-action--primary"
              onClick={() => setDialogOpen(false)}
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
                onClick={() => setDialogOpen(false)}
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
        <span className="app-install-button-label-mobile">Скачать</span>
        <span className="app-install-button-label-desktop">Скачать приложение</span>
      </button>
      {dialog && typeof document !== 'undefined' ? createPortal(dialog, document.body) : null}
    </>
  )
}
