// Weekly class schedule read from a shared Google Spreadsheet (CSV export).
import { parseCsv, todayIso } from '@/lib/homework'

export const SCHEDULE_SHEET_ID = '1xyBYsyRHtrF_ecttguglTgezOjRcdRV7ot7HS3D8JFw'
export const SCHEDULE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SCHEDULE_SHEET_ID}/edit?usp=sharing`
export const SCHEDULE_SHEET_CSV_URL = `https://docs.google.com/spreadsheets/d/${SCHEDULE_SHEET_ID}/export?format=csv`

export const WEEKDAYS = [
  { key: 'monday', label: 'Понедельник', short: 'Пн' },
  { key: 'tuesday', label: 'Вторник', short: 'Вт' },
  { key: 'wednesday', label: 'Среда', short: 'Ср' },
  { key: 'thursday', label: 'Четверг', short: 'Чт' },
  { key: 'friday', label: 'Пятница', short: 'Пт' },
  { key: 'saturday', label: 'Суббота', short: 'Сб' },
  { key: 'sunday', label: 'Воскресенье', short: 'Вс' },
] as const

export type WeekdayKey = (typeof WEEKDAYS)[number]['key']

export type ScheduleLesson = {
  id: string
  day: WeekdayKey
  lessonNumber: number | null
  time: string
  subject: string
  room: string
  teacher: string
}

const DAY_ALIASES: Record<WeekdayKey, string[]> = {
  monday: ['понедельник', 'пн', 'monday', 'mon'],
  tuesday: ['вторник', 'вт', 'tuesday', 'tue', 'tues'],
  wednesday: ['среда', 'ср', 'wednesday', 'wed'],
  thursday: ['четверг', 'чт', 'thursday', 'thu', 'thur', 'thurs'],
  friday: ['пятница', 'пт', 'friday', 'fri'],
  saturday: ['суббота', 'сб', 'saturday', 'sat'],
  sunday: ['воскресенье', 'вс', 'sunday', 'sun'],
}

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[.,:]/g, '')
    .replace(/\s+/g, ' ')
}

export function parseWeekday(value: string): WeekdayKey | null {
  const normalized = normalize(value)
  if (!normalized) return null
  const numeric = normalized.match(/^(\d)$/)
  if (numeric) {
    const index = Number(numeric[1]) - 1
    return WEEKDAYS[index]?.key ?? null
  }
  for (const [day, aliases] of Object.entries(DAY_ALIASES) as Array<[WeekdayKey, string[]]>) {
    if (aliases.some((alias) => normalized === alias || normalized.startsWith(`${alias} `))) {
      return day
    }
  }
  return null
}

function matchColumn(header: string[], patterns: RegExp[]): number {
  return header.findIndex((cell) => patterns.some((pattern) => pattern.test(normalize(cell))))
}

/**
 * Expected columns: День недели | № урока | Время | Предмет | Кабинет | Учитель.
 * Headers are matched by name, so columns may be reordered and optional columns omitted.
 * Repeated days may be left blank in subsequent rows; the previous day is carried forward.
 */
export function parseSchedule(csv: string): ScheduleLesson[] {
  const rows = parseCsv(csv.replace(/^\uFEFF/, ''))
  if (rows.length === 0) return []

  const first = rows[0].map(normalize)
  const columns = {
    day: matchColumn(first, [/день/, /^дата$/, /weekday/, /^day$/]),
    number: matchColumn(first, [/^№$/, /номер/, /порядок/, /урок\s*№/, /№/]),
    time: matchColumn(first, [/время/, /^time$/]),
    subject: matchColumn(first, [/предмет/, /дисциплин/, /название/, /^subject$/]),
    room: matchColumn(first, [/кабинет/, /аудитор/, /^room$/]),
    teacher: matchColumn(first, [/учител/, /преподав/, /^teacher$/]),
  }
  const hasHeader = columns.day >= 0 || columns.subject >= 0 || columns.time >= 0
  const indexes = hasHeader
    ? {
        day: columns.day >= 0 ? columns.day : 0,
        number: columns.number >= 0 ? columns.number : -1,
        time: columns.time >= 0 ? columns.time : -1,
        subject: columns.subject >= 0 ? columns.subject : 3,
        room: columns.room >= 0 ? columns.room : -1,
        teacher: columns.teacher >= 0 ? columns.teacher : -1,
      }
    : { day: 0, number: 1, time: 2, subject: 3, room: 4, teacher: 5 }

  const dataRows = hasHeader ? rows.slice(1) : rows
  let currentDay: WeekdayKey | null = null
  const lessons: ScheduleLesson[] = []

  dataRows.forEach((row, index) => {
    const dayCell = (row[indexes.day] ?? '').trim()
    const parsedDay = parseWeekday(dayCell)
    if (parsedDay) currentDay = parsedDay

    const subject = (row[indexes.subject] ?? '').trim()
    const time = (row[indexes.time] ?? '').trim()
    const room = (row[indexes.room] ?? '').trim()
    const teacher = (row[indexes.teacher] ?? '').trim()
    const rawNumber = (row[indexes.number] ?? '').trim()
    const parsedNumber = rawNumber.match(/\d+/)
    const lessonNumber = parsedNumber ? Number(parsedNumber[0]) : null

    if (!currentDay || (!subject && !time && !room && !teacher)) return

    lessons.push({
      id: `${index}-${currentDay}-${lessonNumber ?? ''}-${subject}-${time}`,
      day: currentDay,
      lessonNumber,
      time,
      subject,
      room,
      teacher,
    })
  })

  return lessons.sort((a, b) => {
    const dayDifference = WEEKDAYS.findIndex((day) => day.key === a.day) - WEEKDAYS.findIndex((day) => day.key === b.day)
    if (dayDifference !== 0) return dayDifference
    if (a.lessonNumber !== null && b.lessonNumber !== null) return a.lessonNumber - b.lessonNumber
    if (a.lessonNumber !== null) return -1
    if (b.lessonNumber !== null) return 1
    return a.time.localeCompare(b.time, 'ru')
  })
}

/** Returns the weekday key for a YYYY-MM-DD date. Uses UTC arithmetic to avoid DST shifts. */
export function weekdayForIso(date: string): WeekdayKey {
  const [year, month, day] = date.split('-').map(Number)
  const utcDay = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay()
  return WEEKDAYS[(utcDay + 6) % 7].key
}

/** The weekday that falls tomorrow in the configured school timezone. */
export function tomorrowWeekday(today = todayIso()): WeekdayKey {
  const [year, month, day] = today.split('-').map(Number)
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1, 12))
  const utcDay = tomorrow.getUTCDay()
  return WEEKDAYS[(utcDay + 6) % 7].key
}

export function weekdayLabel(day: WeekdayKey): string {
  return WEEKDAYS.find((item) => item.key === day)?.label ?? day
}

export function lessonWord(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'урок'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'урока'
  return 'уроков'
}

