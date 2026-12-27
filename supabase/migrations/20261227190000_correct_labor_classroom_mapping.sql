-- The notebook's pencil note associates room 2-115 with "Труд";
-- remove the uncertain history assignment and put the readable room on Friday's labour lesson.
update public.school_timetable
set classroom = null, updated_at = now()
where subject = 'История' and classroom = '2-115';

update public.school_timetable
set classroom = '2-115', updated_at = now()
where weekday = 5 and lesson_number = 2 and subject = 'Труд';
