import { useState } from 'react'
import { Bug, CheckCircle2, Send } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { submitSiteFeedback, type SiteFeedbackCategory } from '@/lib/site-feedback'

const CATEGORY_LABELS: Record<SiteFeedbackCategory, string> = {
  bug: 'Ошибка или что-то не работает',
  idea: 'Предложение по улучшению',
  other: 'Другое',
}

export function SiteFeedback() {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [category, setCategory] = useState<SiteFeedbackCategory>('bug')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  function closeDialog(nextOpen: boolean) {
    if (!nextOpen && sending) return
    setOpen(nextOpen)
    if (!nextOpen) {
      setExpanded(false)
      setSent(false)
      setMessage('')
      setWebsite('')
      setCategory('bug')
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedMessage = message.trim()
    if (trimmedMessage.length < 10) {
      toast.error('Напиши немного подробнее — минимум 10 символов.')
      return
    }

    setSending(true)
    try {
      await submitSiteFeedback({
        category,
        message: trimmedMessage,
        pagePath: window.location.pathname,
        website,
      })
      setSent(true)
      toast.success('Сообщение отправлено. Спасибо!')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось отправить сообщение.')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          if (!expanded) {
            setExpanded(true)
            return
          }
          setOpen(true)
        }}
        className={`fixed bottom-4 left-4 z-40 h-11 overflow-hidden rounded-full border bg-card/95 shadow-lg backdrop-blur transition-[width,padding] duration-300 hover:-translate-y-0.5 motion-reduce:transition-none sm:bottom-5 sm:left-5 ${expanded ? 'w-auto gap-2 px-4' : 'w-11 gap-0 p-0'}`}
        aria-label={expanded ? 'Открыть форму сообщения об ошибке' : 'Развернуть кнопку сообщения об ошибке'}
        aria-expanded={expanded}
      >
        <Bug className="size-4 shrink-0" aria-hidden />
        <span
          aria-hidden={!expanded}
          className={`min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-300 motion-reduce:transition-none ${expanded ? 'max-w-48 opacity-100' : 'max-w-0 opacity-0'}`}
        >
          Сообщить об ошибке
        </span>
      </Button>

      <Dialog open={open} onOpenChange={closeDialog}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          {sent ? (
            <>
              <DialogHeader>
                <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                  <CheckCircle2 className="size-7" aria-hidden />
                </div>
                <DialogTitle className="text-center">Спасибо за помощь!</DialogTitle>
                <DialogDescription className="text-center">
                  Сообщение отправлено администраторам сайта. Мы сможем проверить проблему и исправить её.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" className="w-full" onClick={() => closeDialog(false)}>
                  Закрыть
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Сообщить об ошибке</DialogTitle>
                <DialogDescription>
                  Расскажи, что не работает или что можно улучшить. Это сообщение увидят только администраторы сайта.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="site-feedback-category">Тип сообщения</Label>
                  <select
                    id="site-feedback-category"
                    value={category}
                    onChange={(event) => setCategory(event.target.value as SiteFeedbackCategory)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    disabled={sending}
                  >
                    {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="site-feedback-message">Что произошло?</Label>
                  <Textarea
                    id="site-feedback-message"
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="Например: нажимаю на кнопку, но ничего не происходит…"
                    maxLength={2000}
                    rows={6}
                    required
                    disabled={sending}
                  />
                  <p className="text-right text-xs text-muted-foreground">{message.length}/2000</p>
                </div>

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[10000px] top-auto h-px w-px overflow-hidden"
                >
                  <label htmlFor="site-feedback-website">Не заполняйте это поле</label>
                  <input
                    id="site-feedback-website"
                    value={website}
                    onChange={(event) => setWebsite(event.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                  />
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground">
                  Вместе с сообщением отправится только название текущего раздела сайта. Не указывай пароли и личные данные.
                </p>

                <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
                  <Button type="button" variant="outline" onClick={() => closeDialog(false)} disabled={sending}>
                    Отмена
                  </Button>
                  <Button type="submit" disabled={sending || message.trim().length < 10}>
                    <Send className="size-4" />
                    {sending ? 'Отправляем…' : 'Отправить сообщение'}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
