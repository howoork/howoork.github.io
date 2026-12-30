import { useEffect, useState } from 'react'
import { Gift, Sparkles } from 'lucide-react'
import { toast } from 'sonner'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { claimSecretGift, getPublicProfile, getSignedInAccount } from '@/lib/accounts'

const BADGE_KEY = 'secret-gift'
export function SecretGift() {
  const [visible, setVisible] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [newlyGranted, setNewlyGranted] = useState(true)

  useEffect(() => {
    let active = true
    let timer: number | undefined
    let scheduledUserId: string | null = null

    const scheduleGiftCheck = () => {
      const account = getSignedInAccount()

      if (!account) {
        scheduledUserId = null
        if (timer !== undefined) window.clearTimeout(timer)
        timer = undefined
        setVisible(false)
        return
      }

      // Account refreshes also emit this event. Do not restart the timer for
      // the same user, otherwise the 10-second countdown can never finish.
      if (scheduledUserId === account.id) return
      scheduledUserId = account.id

      if (timer !== undefined) window.clearTimeout(timer)
      timer = undefined
      setVisible(false)

      const showGiftAfterDelay = () => {
        if (!active || getSignedInAccount()?.id !== account.id) return
        timer = window.setTimeout(() => {
          if (active && getSignedInAccount()?.id === account.id) setVisible(true)
        }, 10_000)
      }

      // This is a public profile read and does not update/dispatch the account
      // session event, so it cannot recursively reset the timer.
      void getPublicProfile(account.username)
        .then((profile) => {
          if (!active || getSignedInAccount()?.id !== account.id) return
          if (profile?.secret_badges?.includes(BADGE_KEY)) return
          showGiftAfterDelay()
        })
        .catch(() => {
          // The server still enforces one-time claims, so a temporary profile
          // read failure must not make the guaranteed gift disappear forever.
          showGiftAfterDelay()
        })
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
      toast.error(message)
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
