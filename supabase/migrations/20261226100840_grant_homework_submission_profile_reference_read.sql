-- Account profile links on approved homework need this one public reference column.
-- RLS still limits visible homework_submissions rows to status = 'approved'.
grant select (user_id) on table public.homework_submissions to anon, authenticated;
