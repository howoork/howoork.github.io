-- The photo transcription supplies subjects and bell times only.
-- Leave room assignments empty so administrators can fill confirmed rooms later.
update public.school_timetable
set classroom = null,
    updated_at = now()
where classroom is not null;
