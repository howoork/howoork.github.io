import { corsHeaders, getServiceClient, json } from '../_shared/http.ts'
import { sendClassPush } from '../_shared/web-push.ts'

type LessonInput = {
  id?: unknown
  weekday?: unknown
  lesson_number?: unknown
  subject?: unknown
  starts_at?: unknown
  ends_at?: unknown
  classroom?: unknown
}

async function getAdministrator(request: Request) {
  const authorization = request.headers.get('Authorization') ?? ''
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim()
  if (!accessToken || accessToken === authorization) return null

  const admin = getServiceClient()
  const { data: authData, error: authError } = await admin.auth.getUser(accessToken)
  if (authError || !authData.user) return null

  const { data: adminRow, error: adminError } = await admin
    .from('homework_admins')
    .select('user_id')
    .eq('user_id', authData.user.id)
    .maybeSingle()

  if (adminError || !adminRow) return null
  return admin
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405)

  try {
    const body = await request.json() as { action?: unknown } & LessonInput

    if (body.action !== 'save' && body.action !== 'delete') {
      return json({ message: 'Неизвестное действие' }, 400)
    }

    const admin = await getAdministrator(request)
    if (!admin) return json({ message: 'Требуется вход администратора' }, 403)

    if (body.action === 'save') {
      const id = typeof body.id === 'string' ? body.id : ''
      const weekday = Number(body.weekday)
      const lessonNumber = Number(body.lesson_number)
      const subject = typeof body.subject === 'string' ? body.subject.trim() : ''
      const startsAt = typeof body.starts_at === 'string' ? body.starts_at : ''
      const endsAt = typeof body.ends_at === 'string' ? body.ends_at : ''
      const classroom = typeof body.classroom === 'string' ? body.classroom.trim() : ''

      if (id && !/^[0-9a-f-]{36}$/i.test(id)) {
        return json({ message: 'Неверный идентификатор урока' }, 400)
      }
      if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
        return json({ message: 'Выбери день недели' }, 400)
      }
      if (!Number.isInteger(lessonNumber) || lessonNumber < 1 || lessonNumber > 12) {
        return json({ message: 'Номер урока должен быть от 1 до 12' }, 400)
      }
      if (!subject || subject.length > 80) {
        return json({ message: 'Название предмета должно содержать от 1 до 80 символов' }, 400)
      }
      const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/
      if (!timePattern.test(startsAt) || !timePattern.test(endsAt) || startsAt >= endsAt) {
        return json({ message: 'Проверь время начала и окончания урока' }, 400)
      }
      if (classroom.length > 40) {
        return json({ message: 'Кабинет не должен превышать 40 символов' }, 400)
      }

      const values = {
        weekday,
        lesson_number: lessonNumber,
        subject,
        starts_at: startsAt,
        ends_at: endsAt,
        classroom: classroom || null,
        updated_at: new Date().toISOString(),
      }

      let shouldNotify = !id
      if (id) {
        const { data: previous, error: previousError } = await admin
          .from('school_timetable')
          .select('weekday, lesson_number, subject, starts_at, ends_at, classroom')
          .eq('id', id)
          .maybeSingle()
        if (previousError) {
          console.error('Unable to read timetable lesson before update', previousError.message)
          return json({ message: 'Не удалось проверить прежнее расписание' }, 500)
        }
        shouldNotify = Boolean(previous && (
          previous.weekday !== weekday ||
          previous.lesson_number !== lessonNumber ||
          previous.subject !== subject ||
          String(previous.starts_at).slice(0, 5) !== startsAt ||
          String(previous.ends_at).slice(0, 5) !== endsAt ||
          (previous.classroom ?? '') !== (classroom || '')
        ))
      }

      const query = id
        ? admin.from('school_timetable').update(values).eq('id', id)
        : admin.from('school_timetable').insert(values)

      const { data, error } = await query
        .select('id, weekday, lesson_number, subject, starts_at, ends_at, classroom')
        .maybeSingle()

      if (error) {
        if (error.code === '23505') {
          return json({ message: 'На этот день и номер урока уже есть запись. Измени существующую.' }, 409)
        }
        console.error('Unable to save school timetable lesson', error.message)
        return json({ message: 'Не удалось сохранить урок' }, 500)
      }
      if (!data) return json({ message: 'Урок не найден' }, 404)
      if (shouldNotify) {
        const dayNames = ['', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье']
        await sendClassPush(admin, {
          title: 'Расписание изменилось',
          body: `${dayNames[weekday]} · урок ${lessonNumber}: ${subject}`,
          url: '/diary',
          tag: 'class-timetable',
        }, undefined, 'timetable')
      }
      return json({ ok: true, item: data })
    }

    const id = typeof body.id === 'string' ? body.id : ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return json({ message: 'Неверный идентификатор урока' }, 400)
    }

    const { data: removedLesson, error: readError } = await admin
      .from('school_timetable')
      .select('weekday, lesson_number, subject')
      .eq('id', id)
      .maybeSingle()
    if (readError) {
      console.error('Unable to read timetable lesson before delete', readError.message)
      return json({ message: 'Не удалось получить урок перед удалением' }, 500)
    }
    if (!removedLesson) return json({ message: 'Урок не найден' }, 404)

    const { data, error } = await admin
      .from('school_timetable')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle()

    if (error) {
      console.error('Unable to delete school timetable lesson', error.message)
      return json({ message: 'Не удалось удалить урок' }, 500)
    }
    if (!data) return json({ message: 'Урок не найден' }, 404)
    await sendClassPush(admin, {
      title: 'Расписание изменилось',
      body: `Удалён урок ${removedLesson.lesson_number}: ${removedLesson.subject}.`,
      url: '/diary',
      tag: 'class-timetable',
    }, undefined, 'timetable')
    return json({ ok: true })
  } catch (error) {
    console.error('school-timetable failed', error instanceof Error ? error.message : error)
    return json({ message: 'Сервис расписания временно недоступен' }, 500)
  }
})
