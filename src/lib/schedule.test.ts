import { describe, expect, it } from 'vitest'
import { lessonWord, parseSchedule, parseWeekday, tomorrowWeekday } from './schedule'

describe('weekly schedule parser', () => {
  it('reads named columns and carries a blank day cell down', () => {
    const csv = [
      'День недели,№ урока,Время,Предмет,Кабинет,Учитель',
      'Понедельник,1,08:30–09:15,Математика,12,Иванова И. И.',
      ',2,09:25–10:10,Русский язык,15,Петрова А. А.',
      'Вторник,1,08:30–09:15,История,8,Сидоров П. П.',
    ].join('\n')

    const items = parseSchedule(csv)
    expect(items).toHaveLength(3)
    expect(items[0]).toMatchObject({ day: 'monday', lessonNumber: 1, subject: 'Математика', room: '12' })
    expect(items[1]).toMatchObject({ day: 'monday', lessonNumber: 2, subject: 'Русский язык' })
    expect(items[2]).toMatchObject({ day: 'tuesday', subject: 'История' })
  })

  it('accepts short Russian weekday names and a headerless sheet', () => {
    const csv = 'Пн,1,08:30,Алгебра\nВт,1,09:25,Геометрия'
    expect(parseSchedule(csv).map((item) => item.day)).toEqual(['monday', 'tuesday'])
  })

  it('calculates tomorrow in the school week', () => {
    expect(tomorrowWeekday('2026-11-28')).toBe('sunday')
    expect(tomorrowWeekday('2026-11-30')).toBe('tuesday')
  })

  it('parses weekday aliases and Russian lesson plurals', () => {
    expect(parseWeekday('ЧТ')).toBe('thursday')
    expect(lessonWord(1)).toBe('урок')
    expect(lessonWord(3)).toBe('урока')
    expect(lessonWord(7)).toBe('уроков')
  })
})
