// Pure helpers for parsing the class news feed (CSV export).
import { parseCsv, parseDate, todayIso } from '@/lib/homework'

export const NEWS_SHEET_ID = '1Pz-lUVMtmK_wi6f_wctApS_q2Qtj0hBr0fUt79WqVUI'
export const NEWS_SHEET_CSV_URL = `https://docs.google.com/spreadsheets/d/${NEWS_SHEET_ID}/export?format=csv`

export type NewsItem = {
  id: string
  /** ISO date (YYYY-MM-DD), or null when the cell is empty or unreadable. */
  date: string | null
  /** Exact publication timestamp when the source provides it. */
  publishedAt?: string
  rawDate: string
  /** Kind of news as written in the sheet, e.g. «Объявление», «Событие». */
  type: string
  title: string
  text: string
  link: string
  /** Name entered by a student for a moderated submission. */
  authorName?: string
  authorUsername?: string
  authorIsVerified?: boolean
  imageUrl?: string | null
  isPinned?: boolean
  source?: 'student'
}

type Column = 'date' | 'type' | 'title' | 'text' | 'link'

const COLUMN_PATTERNS: Array<[Column, RegExp[]]> = [
  ['date', [/дат/, /числ/, /когда/]],
  ['type', [/тип/, /вид/, /категор/, /рубрик/]],
  ['title', [/заголов/, /назван/, /тема/]],
  ['text', [/текст/, /описан/, /подробн/, /новост/, /содерж/, /инфо/]],
  ['link', [/ссылк/, /link/, /url/]],
]

/** Default column order when the sheet has no recognisable header row. */
const DEFAULT_ORDER: Column[] = ['date', 'type', 'title', 'text', 'link']

function mapColumns(header: string[]): Record<Column, number> | null {
  const map: Partial<Record<Column, number>> = {}
  header.forEach((cell, index) => {
    const h = cell.trim().toLowerCase()
    const match = COLUMN_PATTERNS.find(
      ([column, patterns]) => map[column] === undefined && patterns.some((p) => p.test(h)),
    )
    if (match) map[match[0]] = index
  })
  if (Object.keys(map).length === 0) return null
  const result = {} as Record<Column, number>
  for (const column of DEFAULT_ORDER) result[column] = map[column] ?? -1
  return result
}

/**
 * Turns the news feed CSV into news items, newest first.
 * Columns are matched by header name (Дата, Тип, Заголовок, Текст, Ссылка);
 * without a header they are read in that order.
 */
export function parseNews(csv: string, today = todayIso()): NewsItem[] {
  const rows = parseCsv(csv.replace(/^﻿/, ''))
  if (rows.length === 0) return []

  const headerMap = mapColumns(rows[0])
  const columns =
    headerMap ?? (Object.fromEntries(DEFAULT_ORDER.map((c, i) => [c, i])) as Record<Column, number>)
  const dataRows = headerMap ? rows.slice(1) : rows

  const cell = (row: string[], column: Column) => {
    const index = columns[column]
    return index >= 0 ? (row[index] ?? '').trim() : ''
  }

  const items: Array<NewsItem & { order: number }> = []
  dataRows.forEach((row, order) => {
    const rawDate = cell(row, 'date')
    const type = cell(row, 'type')
    let title = cell(row, 'title')
    let text = cell(row, 'text')
    const link = cell(row, 'link')
    if (!title && !text) return
    if (!title) {
      title = text
      text = ''
    }
    items.push({
      id: `${order}-${rawDate}-${title}`,
      date: rawDate ? parseDate(rawDate, today) : null,
      rawDate,
      type: type || 'Новость',
      title,
      text,
      link,
      order,
    })
  })

  return items
    .sort((a, b) => {
      if (a.date && b.date && a.date !== b.date) return b.date.localeCompare(a.date)
      if (a.date && !b.date) return -1
      if (!a.date && b.date) return 1
      // Same date (or both undated): rows added lower in the sheet are newer.
      return b.order - a.order
    })
    .map(({ order: _order, ...item }) => item)
}
