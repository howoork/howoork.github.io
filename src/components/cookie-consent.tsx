import { useEffect, useState } from 'react'

const COOKIE_CONSENT_KEY = 'howork-cookie-consent-v1'

type ConsentChoice = 'accepted' | 'rejected'

/** Shows the cookie choice once and remembers the visitor's decision. */
export function CookieConsent() {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    try {
      const savedChoice = window.localStorage.getItem(COOKIE_CONSENT_KEY)
      if (savedChoice === 'accepted' || savedChoice === 'rejected') return
    } catch {
      // Keep the notice available when browser storage is restricted.
    }

    setIsVisible(true)
  }, [])

  const choose = (choice: ConsentChoice) => {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, choice)
    } catch {
      // The choice still applies for the current page view.
    }

    setIsVisible(false)
  }

  if (!isVisible) return null

  return (
    <aside className="cookie-consent" role="region" aria-labelledby="cookie-consent-title">
      <div className="cookie-consent-copy">
        <h2 id="cookie-consent-title" className="cookie-consent-title">
          Разрешаете ли вы использование файлов cookie?
        </h2>
        <p className="cookie-consent-description">
          Выберите, разрешаете ли вы сайту сохранять файлы cookie в вашем браузере.
        </p>
      </div>

      <div className="cookie-consent-actions">
        <button
          type="button"
          className="cookie-consent-button cookie-consent-button--accept"
          onClick={() => choose('accepted')}
        >
          Принять
        </button>
        <button
          type="button"
          className="cookie-consent-button cookie-consent-button--reject"
          onClick={() => choose('rejected')}
        >
          Отклонить
        </button>
      </div>
    </aside>
  )
}
