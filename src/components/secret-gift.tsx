import { useEffect, useState } from 'react'
import { Gift, Sparkles } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { claimSecretGift, getMyAccount, getSignedInAccount } from '@/lib/accounts'

const BADGE_KEY = 'secret-gift'
const ROLL_STORAGE_PREFIX = 'site-secret-gift-last-roll-v1:'
const ROLL_COOLDOWN_MS = 8 * 60 * 60 * 1000

export function SecretGift() {
  const [visible, setVisible] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [newlyGranted, setNewlyGranted] = useState(true)

  useEffect(() => {
    let active = true
    let timer: number | undefined

    const scheduleGiftCheck = () => {
      if (timer !== undefined) window.clearTimeout(timer)
      setVisible(false)

      const account = getSignedInAccount()
      if (!account) return

      void getMyAccount()
        .then(({ profile }) => {
          if (!active || profile.secret_badges?.includes(BADGE_KEY)) return

          const storageKey = `${ROLL_STORAGE_PREFIX}${account.id}`
          let lastRoll = 0
          try {
            lastRoll = Number(localStorage.getItem(storageKey) ?? 0)
          } catch {
            // The surprise still works when browser storage is unavailable.
          }
          if (lastRoll && Date.now() - lastRoll < ROLL_COOLDOWN_MS) return

          try {
            localStorage.setItem(storageKey, String(Date.now()))
          } catch {
            // Continue with the in-memory attempt if storage is unavailable.
          }

          const delay = 45_000 + Math.random() * 60_000
          timer = window.setTimeout(() => {
            if (active && Math.random() < 0.25) setVisible(true)
          }, delay)
        })
        .catch(() => undefined)
    }

    scheduleGiftCheck()
    window.addEventListener('site-account-changed', scheduleGiftCheck)

    return () => {
      active = false
      if (timer !== undefined) window.clearTimeout(timer)
      window.removeEventListener('site-account-changed', scheduleGiftCheck)
    }
  }, [])

  async function onOpenGift() {
    setClaiming(true)
    try {
      const result = await claimSecretGift()
      setNewlyGranted(result.granted)
      setVisible(false)
      setDialogOpen(true)
      window.dispatchEvent(new Event('site-secret-badges-changed'))
    } catch (error) {
      // Keep the gift visible so the user can retry if the connection failed.
      const message = error instanceof Error ? error.message : 'Не удалось сохранить бейдж.'
      window.dispatchEvent(new CustomEvent('site-secret-gift-error', { detail: { message } }))
    } finally {
      setClaiming(false)
    }
  }

  return (
    <>
      {visible && (
        <button
          type="button"
          onClick={() => void onOpenGift()}
          disabled={claiming}
          aria-label="Открыть найденный подарок"
          title="Кажется, ты нашёл что-то особенное!"
          className="fixed right-5 bottom-24 z-[55] flex size-14 items-center justify-center rounded-2xl border border-amber-300/70 bg-gradient-to-br from-red-500 to-rose-700 text-white shadow-xl shadow-red-950/25 transition hover:-translate-y-1 hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400/50 disabled:opacity-70 sm:right-7 sm:bottom-7"
        >
          <Gift className="size-8 drop-shadow-sm" strokeWidth={2.2} />
          <Sparkles className="absolute -top-2 -right-2 size-5 text-amber-300 drop-shadow" fill="currentColor" />
        </button>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-sm overflow-hidden text-center">
          <div className="mx-auto flex size-24 items-center justify-center rounded-3xl border border-amber-400/40 bg-gradient-to-br from-amber-100 to-rose-100 text-6xl shadow-inner dark:from-amber-950/40 dark:to-rose-950/40">
            🎁
          </div>
          <DialogHeader className="items-center">
            <DialogTitle className="text-center text-2xl font-extrabold">
              {newlyGranted ? 'Поздравляем!' : 'Подарок уже твой!'}
            </DialogTitle>
            <DialogDescription className="text-center leading-relaxed">
              {newlyGranted
                ? 'Ты нашёл секретный подарок и получил редкий бейдж «Секретный подарок»!'
                : 'У тебя уже есть этот секретный бейдж. Он навсегда останется в твоём профиле.'}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
            <div className="flex items-center justify-center gap-2 text-sm font-extrabold text-amber-800 dark:text-amber-200">
              <Gift className="size-4" /> 🎁 Секретный подарок
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Особое достижение · найдено случайно</p>
          </div>
          <DialogFooter>
            <Button className="w-full" onClick={() => setDialogOpen(false)}>Круто!</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
