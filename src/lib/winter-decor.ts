export const WINTER_DECOR_DISABLED_KEY = 'howork-winter-decor-disabled'
export const WINTER_DECOR_PREFERENCE_EVENT = 'howork-winter-decor-preference-changed'

export function isWinterDecorDisabled(): boolean {
  try {
    return window.localStorage.getItem(WINTER_DECOR_DISABLED_KEY) === 'true'
  } catch {
    return false
  }
}

export function setWinterDecorDisabled(disabled: boolean): void {
  try {
    if (disabled) {
      window.localStorage.setItem(WINTER_DECOR_DISABLED_KEY, 'true')
    } else {
      window.localStorage.removeItem(WINTER_DECOR_DISABLED_KEY)
    }
  } catch {
    // The preference still applies to the current page view.
  }
  window.dispatchEvent(new Event(WINTER_DECOR_PREFERENCE_EVENT))
}
