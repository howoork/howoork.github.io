import { describe, expect, it } from 'vitest'
import { doneKey, parseCsv, parseDate, parseHomework, type HomeworkItem } from './homework'

describe('parseCsv', () => {
  it('handles quoted cells with commas and newlines', () => {
    expect(parseCsv('a,"b, c","d\n""e"""\r\n1,2,3')).toEqual([
      ['a', 'b, c', 'd\n"e"'],
      ['1', '2', '3'],
    ])
  })
})

describe('parseDate', () => {
  it('reads Russian-style dates', () => {
    expect(parseDate('19.10.2026', '2026-10-17')).toBe('2026-10-19')
    expect(parseDate('5.1.27', '2026-10-17')).toBe('2027-01-05')
    expect(parseDate('31.02.2026', '2026-10-17')).toBeNull()
  })
  it('picks the nearest year when it is omitted', () => {
    expect(parseDate('10.01', '2026-12-28')).toBe('2027-01-10')
    expect(parseDate('20.12', '2027-01-05')).toBe('2026-12-20')
  })
})

describe('parseHomework', () => {
  it('maps the sheet columns', () => {
    const items = parseHomework(
      'предмет,на какое число,само дз\nматематика,19.10.2026,стр.8 упр.9\n,,\n',
      '2026-10-17',
    )
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      subject: 'математика',
      date: '2026-10-19',
      task: 'стр.8 упр.9',
    })
  })
})


describe('doneKey', () => {
  it('keeps student submissions separate even when their content is identical', () => {
    const first: HomeworkItem = {
      id: 'student-1',
      source: 'student',
      subject: 'математика',
      date: '2026-12-12',
      rawDate: '2026-12-12',
      task: '№ 10',
    }
    const second: HomeworkItem = { ...first, id: 'student-2' }
    expect(doneKey(first)).not.toBe(doneKey(second))
  })
})
