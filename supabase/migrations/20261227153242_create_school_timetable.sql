create table if not exists public.school_timetable (
  id uuid primary key default gen_random_uuid(),
  weekday smallint not null check (weekday between 1 and 7),
  lesson_number smallint not null check (lesson_number between 1 and 12),
  subject text not null check (char_length(btrim(subject)) between 1 and 80),
  starts_at time not null,
  ends_at time not null,
  classroom text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_timetable_time_order check (ends_at > starts_at),
  constraint school_timetable_classroom_length check (classroom is null or char_length(classroom) <= 40),
  constraint school_timetable_weekday_lesson_unique unique (weekday, lesson_number)
);

create index if not exists school_timetable_weekday_order_idx
  on public.school_timetable (weekday, lesson_number);

alter table public.school_timetable enable row level security;
revoke all on table public.school_timetable from public, anon, authenticated;
grant select on table public.school_timetable to anon, authenticated;
grant all on table public.school_timetable to service_role;

drop policy if exists "Anyone can read the school timetable" on public.school_timetable;
create policy "Anyone can read the school timetable"
  on public.school_timetable
  for select
  to anon, authenticated
  using (true);

comment on table public.school_timetable is
  'Weekly class timetable. Visitors can read it; only authenticated site administrators can change it through the school-timetable Edge Function.';
