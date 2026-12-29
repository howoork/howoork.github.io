import { useEffect, useState } from 'react'

import { getSiteFeatureSettings, SITE_WINTER_MODE_CHANGED_EVENT } from '@/lib/site-settings'
import {
  isWinterDecorDisabled,
  WINTER_DECOR_PREFERENCE_EVENT,
} from '@/lib/winter-decor'

const GARLAND_BULBS = [
  { x: 24, y: 13, color: '#e64b55' },
  { x: 112, y: 20, color: '#f0c64c' },
  { x: 205, y: 25, color: '#4aa879' },
  { x: 298, y: 25, color: '#e64b55' },
  { x: 392, y: 19, color: '#f0c64c' },
  { x: 486, y: 12, color: '#4aa879' },
  { x: 582, y: 12, color: '#e64b55' },
  { x: 678, y: 17, color: '#f0c64c' },
  { x: 774, y: 24, color: '#4aa879' },
  { x: 870, y: 26, color: '#e64b55' },
  { x: 966, y: 22, color: '#f0c64c' },
  { x: 1062, y: 14, color: '#4aa879' },
  { x: 1154, y: 10, color: '#e64b55' },
] as const

const SNOWFLAKES = Array.from({ length: 18 }, (_, index) => index)

export function SeasonalDecor() {
  const [globalEnabled, setGlobalEnabled] = useState(false)
  const [localDisabled, setLocalDisabled] = useState(false)

  useEffect(() => {
    let active = true

    const refresh = () => {
      void getSiteFeatureSettings()
        .then((settings) => {
          if (active) setGlobalEnabled(settings.winterModeEnabled)
        })
        .catch(() => {
          // A temporary settings outage should not break the rest of the site.
        })
    }

    const refreshLocalPreference = () => setLocalDisabled(isWinterDecorDisabled())
    const handleGlobalChange = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled?: boolean }>).detail
      if (typeof detail?.enabled === 'boolean') setGlobalEnabled(detail.enabled)
      else refresh()
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refresh()
    }

    refresh()
    refreshLocalPreference()
    const poll = window.setInterval(refresh, 60_000)
    window.addEventListener(SITE_WINTER_MODE_CHANGED_EVENT, handleGlobalChange)
    window.addEventListener(WINTER_DECOR_PREFERENCE_EVENT, refreshLocalPreference)
    window.addEventListener('storage', refreshLocalPreference)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      active = false
      window.clearInterval(poll)
      window.removeEventListener(SITE_WINTER_MODE_CHANGED_EVENT, handleGlobalChange)
      window.removeEventListener(WINTER_DECOR_PREFERENCE_EVENT, refreshLocalPreference)
      window.removeEventListener('storage', refreshLocalPreference)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const visible = globalEnabled && !localDisabled

  useEffect(() => {
    document.documentElement.classList.toggle('winter-mode', visible)
    return () => document.documentElement.classList.remove('winter-mode')
  }, [visible])

  if (!visible) return null

  return (
    <>
      <div className="winter-garland" aria-hidden="true">
        <svg viewBox="0 0 1200 42" preserveAspectRatio="xMidYMid meet">
          <path
            d="M0 4 C115 34 210 38 300 25 S470 2 600 15 S820 38 900 24 S1080 0 1200 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            opacity="0.8"
          />
          {GARLAND_BULBS.map((bulb, index) => (
            <g key={bulb.x} className="winter-garland-bulb" style={{ animationDelay: `${index * 110}ms` }}>
              <path d={`M${bulb.x} ${bulb.y - 7} v5`} stroke="#64748b" strokeWidth="1.4" />
              <circle cx={bulb.x} cy={bulb.y} r="5.1" fill={bulb.color} />
              <circle cx={bulb.x - 1.6} cy={bulb.y - 1.7} r="1.5" fill="#ffffff" opacity="0.85" />
            </g>
          ))}
        </svg>
      </div>

      <div className="winter-snowfall" aria-hidden="true">
        {SNOWFLAKES.map((flake) => (
          <span className="winter-snowflake" key={flake}>❄</span>
        ))}
      </div>

      <div className="winter-snowbank" aria-hidden="true">
        <svg viewBox="0 0 1440 76" preserveAspectRatio="none">
          <path
            d="M0 43 C95 25 150 56 255 40 S410 19 525 40 S710 58 820 37 S1010 20 1125 40 S1320 52 1440 32 V76 H0 Z"
            fill="currentColor"
          />
          <path
            d="M0 56 C160 41 240 65 390 51 S650 35 785 55 S1050 68 1185 50 S1360 48 1440 57 V76 H0 Z"
            fill="#ffffff"
            opacity="0.65"
          />
        </svg>
      </div>
    </>
  )
}
