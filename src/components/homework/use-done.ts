import { useCallback, useEffect, useState } from 'react'
import { recordHomeworkCompletion } from '@/lib/gamification'
import { toast } from 'sonner'

const STORAGE_KEY = 'homework-done-v1'

/** Personal "done" checkmarks, kept only in this browser. */
export function useDone() {
  const [done, setDone] = useState<Record<string, true>>({})

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) setDone(JSON.parse(saved))
    } catch {
      // Ignore unreadable storage; checkmarks start empty.
    }
  }, [])

  const toggle = useCallback((key: string, value: boolean) => {
    setDone((prev) => {
      const next = { ...prev }
      if (value) next[key] = true
      else delete next[key]
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Storage full or disabled: keep the in-memory state.
      }
      if (value) {
        void recordHomeworkCompletion(key, true).catch(() => toast.error('Не удалось начислить опыт. Проверь подключение.'))
      } else {
        void recordHomeworkCompletion(key, false).catch(() => toast.error('Не удалось обновить достижения.'))
      }
      return next
    })
  }, [])

  return { done, toggle }
}
