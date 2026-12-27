import { useEffect, useState } from 'react'
import { CalendarDays, Clock, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  deleteSchoolLesson,
  getSchoolTimetable,
  saveSchoolLesson,
  WEEKDAYS,
  type SchoolLesson,
} from '@/lib/school-timetable'

const EMPTY_FORM = {
  weekday: '1',
  lesson_number: '1',
  subject: '',
  starts_at: '08:30',
  ends_at: '09:15',
  classroom: '',
}

function sortLessons(lessons: SchoolLesson[]) {
  return [...lessons].sort((a, b) => a.weekday - b.weekday || a.lesson_number - b.lesson_number)
}

export function TimetableManager() {
  const [lessons, setLessons] = useState<SchoolLesson[]>([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      setLessons(await getSchoolTimetable())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить расписание')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  function resetForm() {
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const subject = form.subject.trim()
    if (!subject) {
      toast.error('Укажи название предмета')
      return
    }
    if (form.starts_at >= form.ends_at) {
      toast.error('Время окончания должно быть позже времени начала')
      return
    }

    setSaving(true)
    try {
      const saved = await saveSchoolLesson({
        ...(editingId ? { id: editingId } : {}),
        weekday: Number(form.weekday),
        lesson_number: Number(form.lesson_number),
        subject,
        starts_at: form.starts_at,
        ends_at: form.ends_at,
        classroom: form.classroom.trim(),
      })
      setLessons((current) => sortLessons([
        ...current.filter((item) => item.id !== saved.id),
        saved,
      ]))
      resetForm()
      toast.success(editingId ? 'Урок обновлён' : 'Урок добавлен в расписание')
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Не удалось сохранить урок')
    } finally {
      setSaving(false)
    }
  }

  function onEdit(item: SchoolLesson) {
    setEditingId(item.id)
    setForm({
      weekday: String(item.weekday),
      lesson_number: String(item.lesson_number),
      subject: item.subject,
      starts_at: item.starts_at.slice(0, 5),
      ends_at: item.ends_at.slice(0, 5),
      classroom: item.classroom ?? '',
    })
    document.getElementById('timetable-editor')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  async function onDelete(item: SchoolLesson) {
    if (!window.confirm('Удалить урок «' + item.subject + '» из расписания?')) return
    setBusyId(item.id)
    try {
      await deleteSchoolLesson(item.id)
      setLessons((current) => current.filter((entry) => entry.id !== item.id))
      if (editingId === item.id) resetForm()
      toast.success('Урок удалён из расписания')
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить урок')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="mt-5 space-y-5">
      <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <CalendarDays className="size-5 text-primary" />
          <h2 className="text-xl font-bold">Расписание на неделю</h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Добавляй уроки по дням недели. Изменения сразу появятся в дневнике у всех посетителей сайта.
        </p>

        <form id="timetable-editor" onSubmit={(event) => void onSubmit(event)} className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="timetable-weekday">День недели</Label>
              <select
                id="timetable-weekday"
                value={form.weekday}
                onChange={(event) => setForm((current) => ({ ...current, weekday: event.target.value }))}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                disabled={saving}
              >
                {WEEKDAYS.map((day) => (
                  <option key={day.value} value={day.value}>{day.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="timetable-number">Номер урока</Label>
              <select
                id="timetable-number"
                value={form.lesson_number}
                onChange={(event) => setForm((current) => ({ ...current, lesson_number: event.target.value }))}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                disabled={saving}
              >
                {Array.from({ length: 12 }, (_, index) => index + 1).map((number) => (
                  <option key={number} value={number}>{number}-й урок</option>
                ))}
              </select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="timetable-subject">Предмет</Label>
              <Input
                id="timetable-subject"
                value={form.subject}
                onChange={(event) => setForm((current) => ({ ...current, subject: event.target.value }))}
                placeholder="Например, математика"
                maxLength={80}
                required
                disabled={saving}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="timetable-start">Начало</Label>
              <Input
                id="timetable-start"
                type="time"
                value={form.starts_at}
                onChange={(event) => setForm((current) => ({ ...current, starts_at: event.target.value }))}
                required
                disabled={saving}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="timetable-end">Окончание</Label>
              <Input
                id="timetable-end"
                type="time"
                value={form.ends_at}
                onChange={(event) => setForm((current) => ({ ...current, ends_at: event.target.value }))}
                required
                disabled={saving}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="timetable-classroom">Кабинет (необязательно)</Label>
              <Input
                id="timetable-classroom"
                value={form.classroom}
                onChange={(event) => setForm((current) => ({ ...current, classroom: event.target.value }))}
                placeholder="Например, 204"
                maxLength={40}
                disabled={saving}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving || !form.subject.trim()}>
              {editingId ? <Pencil /> : <Plus />}
              {saving ? 'Сохраняем…' : editingId ? 'Сохранить изменения' : 'Добавить урок'}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm} disabled={saving}>
                Отмена
              </Button>
            )}
          </div>
        </form>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold">Текущее расписание</h3>
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
            {lessons.length} {lessons.length === 1 ? 'урок' : lessons.length >= 2 && lessons.length <= 4 ? 'урока' : 'уроков'}
          </span>
        </div>

        {error && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
        {loading ? (
          <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">Загружаем расписание…</div>
        ) : lessons.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card/70 p-6 text-center sm:p-10">
            <CalendarDays className="mx-auto size-9 text-primary" />
            <p className="mt-3 font-display text-2xl font-bold sm:text-3xl">Расписание пока пустое</p>
            <p className="mt-1 text-sm text-muted-foreground">Добавь первый урок выше. Затем повтори для остальных дней.</p>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {WEEKDAYS.map((day) => {
              const dayLessons = lessons.filter((item) => item.weekday === day.value)
              if (dayLessons.length === 0) return null
              return (
                <section key={day.value} className="rounded-xl border bg-card p-3 shadow-sm sm:p-4">
                  <h4 className="mb-3 font-bold text-primary">{day.label}</h4>
                  <div className="space-y-2">
                    {dayLessons.map((item) => (
                      <article key={item.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-muted/50 p-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 font-extrabold text-primary">
                          {item.lesson_number}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="break-words font-bold">{item.subject}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1"><Clock className="size-3" />{item.starts_at.slice(0, 5)}–{item.ends_at.slice(0, 5)}</span>
                            {item.classroom && <span className="inline-flex items-center gap-1"><MapPin className="size-3" />Каб. {item.classroom}</span>}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <Button type="button" size="icon-sm" variant="ghost" aria-label="Изменить урок" title="Изменить" onClick={() => onEdit(item)} disabled={busyId === item.id}>
                            <Pencil />
                          </Button>
                          <Button type="button" size="icon-sm" variant="ghost" aria-label="Удалить урок" title="Удалить" onClick={() => void onDelete(item)} disabled={busyId === item.id}>
                            <Trash2 className="text-destructive" />
                          </Button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
