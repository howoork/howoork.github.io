// Pure helpers for parsing the class homework spreadsheet (CSV export).

export const SHEET_ID = '1ht-qb9jXQtvBrnK20bvT8Q4Y2-dY424dJ1RhGKNSzFI'
// Public link shown on the site (password-protected redirect to the sheet).
export const SHEET_URL = 'https://lock.pub/6wpuIsQ5ix'
export const SHEET_CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`

/** The class lives in this timezone; "today" is computed here on both server and client. */
export const SCHOOL_TIMEZONE = 'Europe/Moscow'

export type HomeworkItem = {
  id: string
  subject: string
  /** Present only for submissions reviewed and published by an administrator. */
  authorName?: string
  source?: 'student'
  /** ISO date (YYYY-MM-DD), or null when the cell could not be read as a date. */
  date: string | null
  /** Original text of the date cell, shown when `date` is null. */
  rawDate: string
  task: string
}

/** Minimal RFC 4180 CSV parser: handles quoted fields, escaped quotes and newlines in cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/** Reads "19.10.2026", "19.10.26", "19/10/2026", "2026-10-19" or "19.10" (current school year). */
export function parseDate(value: string, today: string): string | null {
  const v = value.trim()
  const iso = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (iso) return toIso(+iso[1], +iso[2], +iso[3])

  const m = v.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/)
  if (!m) return null
  const day = +m[1]
  const month = +m[2]
  let year: number
  if (m[3]) {
    year = +m[3]
    if (year < 100) year += 2000
  } else {
    // No year: pick the one closest to today (handles Dec → Jan rollover).
    const thisYear = +today.slice(0, 4)
    const candidates = [thisYear - 1, thisYear, thisYear + 1]
    year = candidates.reduce((best, y) =>
      Math.abs(daysBetween(today, toIso(y, month, day) ?? today)) <
      Math.abs(daysBetween(today, toIso(best, month, day) ?? today))
        ? y
        : best,
    )
  }
  return toIso(year, month, day)
}

function toIso(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null
  }
  return d.toISOString().slice(0, 10)
}

/** Whole days from `a` to `b` (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
}

/** Today's date (YYYY-MM-DD) in the school's timezone. */
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

function findColumn(header: string[], patterns: RegExp[], fallback: number): number {
  const index = header.findIndex((h) => patterns.some((p) => p.test(h.trim().toLowerCase())))
  return index === -1 ? fallback : index
}

/** Turns the sheet's CSV into homework items. Columns are matched by header name, then position. */
export function parseHomework(csv: string, today = todayIso()): HomeworkItem[] {
  const rows = parseCsv(csv.replace(/^﻿/, ''))
  if (rows.length === 0) return []

  const header = rows[0]
  const subjectCol = findColumn(header, [/предмет/], 0)
  const dateCol = findColumn(header, [/числ/, /дат/, /когда/, /срок/], 1)
  const taskCol = findColumn(header, [/дз/, /задан/, /домаш/], 2)

  const items: HomeworkItem[] = []
  rows.slice(1).forEach((row, index) => {
    const subject = (row[subjectCol] ?? '').trim()
    const rawDate = (row[dateCol] ?? '').trim()
    const task = (row[taskCol] ?? '').trim()
    if (!subject && !task) return
    items.push({
      id: `${index}-${subject}-${rawDate}-${task}`,
      subject: subject || 'Без предмета',
      date: parseDate(rawDate, today),
      rawDate,
      task,
    })
  })
  return items
}

/** Stable key for "done" checkmarks: survives rows being reordered in the sheet. */
export function doneKey(item: HomeworkItem): string {
  // Student submissions have their own UUID so two identical suggestions
  // never share a personal completion checkbox. Sheet keys stay reorder-stable.
  if (item.source === 'student') return `student|${item.id}`
  return `${item.subject}|${item.date ?? item.rawDate}|${item.task}`
}
