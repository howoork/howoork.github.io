import { useCallback, useEffect, useState } from 'react'
import { getSignedInAccount } from '@/lib/accounts'
import { recordHomeworkCompletion } from '@/lib/gamification'
import { toast } from 'sonner'

const STORAGE_KEY = 'homework-done-v1'

/** Personal "done" checkmarks, kept only in this browser. */
export function useDone() {
  const [done, setDone] = useState<Record<string, true>>({})

  // Sync locally saved checkmarks after the visitor signs in.
  useEffect(() => {
    const sync = () => {
      if (!getSignedInAccount()) return
      for (const key of Object.keys(done)) {
        void recordHomeworkCompletion(key, true).catch(() => toast.error('Не удалось синхронизировать опыт.'))
      }
    }
    window.addEventListener('site-account-changed', sync)
    sync()
    return () => window.removeEventListener('site-account-changed', sync)
  }, [done])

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
      return next
    })
    void recordHomeworkCompletion(key, value).catch(() => toast.error('Не удалось обновить опыт. Проверь подключение.'))
  }, [])

  return { done, toggle }
}
