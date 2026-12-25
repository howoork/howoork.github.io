import { useCallback, useEffect, useState } from 'react'

const STORAGE_KEY = 'homework-favorites-v1'

type FavoriteMap = Record<string, true>

/** Personal favorite assignments, kept only in this browser. */
export function useFavorites() {
  const [favorites, setFavorites] = useState<FavoriteMap>({})

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (!saved) return

      const parsed: unknown = JSON.parse(saved)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const savedFavorites = Object.entries(parsed as Record<string, unknown>).reduce<FavoriteMap>(
          (result, [key, value]) => {
            if (value === true) result[key] = true
            return result
          },
          {},
        )
        setFavorites(savedFavorites)
      }
    } catch {
      // Ignore unreadable storage; favorites start empty.
    }
  }, [])

  const toggle = useCallback((key: string, value: boolean) => {
    setFavorites((previous) => {
      const next = { ...previous }
      if (value) next[key] = true
      else delete next[key]

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Storage full or disabled: keep the in-memory state.
      }
      return next
    })
  }, [])

  return { favorites, toggle }
}
