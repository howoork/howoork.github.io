-- Award XP for account-linked homework and news proposals.
-- Completion checkmarks are worth 5 XP; each successful proposal is worth 10 XP.

create table public.submission_xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('homework_submission', 'news_submission')),
  source_id uuid not null,
  points integer not null check (points = 10),
  created_at timestamptz not null default now(),
  constraint submission_xp_events_source_unique unique (source_type, source_id)
);

alter table public.submission_xp_events enable row level security;
revoke all on table public.submission_xp_events from public, anon, authenticated;
grant select, insert on table public.submission_xp_events to service_role;

create or replace function public.award_submission_xp()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.user_id is not null then
    insert into public.submission_xp_events (user_id, source_type, source_id, points, created_at)
    values (new.user_id, tg_argv[0], new.id, 10, new.created_at)
    on conflict (source_type, source_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.award_submission_xp() from public, anon, authenticated;
grant execute on function public.award_submission_xp() to service_role;

drop trigger if exists award_homework_submission_xp on public.homework_submissions;
create trigger award_homework_submission_xp
after insert on public.homework_submissions
for each row execute function public.award_submission_xp('homework_submission');

drop trigger if exists award_news_submission_xp on public.news_submissions;
create trigger award_news_submission_xp
after insert on public.news_submissions
for each row execute function public.award_submission_xp('news_submission');

-- Existing account-linked proposals earn the same one-time reward.
insert into public.submission_xp_events (user_id, source_type, source_id, points, created_at)
select user_id, 'homework_submission', id, 10, created_at
from public.homework_submissions
where user_id is not null
on conflict (source_type, source_id) do nothing;

insert into public.submission_xp_events (user_id, source_type, source_id, points, created_at)
select user_id, 'news_submission', id, 10, created_at
from public.news_submissions
where user_id is not null
on conflict (source_type, source_id) do nothing;

-- Keep the existing public aggregate endpoint, but expose only totals.
create or replace view public.homework_completion_totals
with (security_invoker = false)
as
with events as (
  select user_id, 1::integer as completed, 5::integer as points
  from public.homework_completion_events
  union all
  select user_id, 0::integer as completed, points
  from public.submission_xp_events
)
select
  user_id,
  sum(completed)::integer as completed,
  sum(points)::integer as xp
from events
group by user_id;

grant select on public.homework_completion_totals to anon, authenticated;
