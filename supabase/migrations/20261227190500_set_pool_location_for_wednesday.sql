-- Wednesday's physical education lesson is marked as a swimming-pool lesson.
update public.school_timetable
set classroom = 'Бассейн', updated_at = now()
where weekday = 3 and lesson_number = 3
  and subject = 'Физическая культура и здоровье (бассейн)';
