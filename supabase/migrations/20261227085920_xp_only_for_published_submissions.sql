-- XP is earned only when an account-linked submission is published.
-- Homework publication: 15 XP. News publication: 10 XP.
-- Completion checkmarks remain available for progress counts but no longer grant XP.

alter table public.submission_xp_events
  drop constraint if exists submission_xp_events_points_check;

alter table public.submission_xp_events
  add constraint submission_xp_events_points_check
  check (points in (10, 15));

create or replace function public.award_submission_xp()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  reward_points integer;
begin
  reward_points := case tg_argv[0]
    when 'homework_submission' then 15
    when 'news_submission' then 10
    else null
  end;

  if reward_points is null then
    raise exception 'Unsupported submission XP source: %', tg_argv[0];
  end if;

  if new.status = 'approved' and new.user_id is not null then
    insert into public.submission_xp_events
      (user_id, source_type, source_id, points, created_at)
    values
      (new.user_id, tg_argv[0], new.id, reward_points, coalesce(new.reviewed_at, new.created_at, now()))
    on conflict (source_type, source_id) do update
      set user_id = excluded.user_id,
          points = excluded.points;
  end if;

  return new;
end;
$$;

revoke all on function public.award_submission_xp() from public, anon, authenticated;
grant execute on function public.award_submission_xp() to service_role;

drop trigger if exists award_homework_submission_xp on public.homework_submissions;
create trigger award_homework_submission_xp
after insert or update of status on public.homework_submissions
for each row
when (new.status = 'approved')
execute function public.award_submission_xp('homework_submission');

drop trigger if exists award_news_submission_xp on public.news_submissions;
create trigger award_news_submission_xp
after insert or update of status on public.news_submissions
for each row
when (new.status = 'approved')
execute function public.award_submission_xp('news_submission');

-- Remove historic awards for deleted, pending, rejected, or no-longer-linked submissions.
delete from public.submission_xp_events as event
where
  (event.source_type = 'homework_submission' and not exists (
    select 1 from public.homework_submissions as submission
    where submission.id = event.source_id
      and submission.status = 'approved'
      and submission.user_id = event.user_id
  ))
  or
  (event.source_type = 'news_submission' and not exists (
    select 1 from public.news_submissions as submission
    where submission.id = event.source_id
      and submission.status = 'approved'
      and submission.user_id = event.user_id
  ));

-- Recalculate historical rewards only for submissions that are already published.
insert into public.submission_xp_events
  (user_id, source_type, source_id, points, created_at)
select user_id, 'homework_submission', id, 15, coalesce(reviewed_at, created_at)
from public.homework_submissions
where status = 'approved' and user_id is not null
on conflict (source_type, source_id) do update
  set user_id = excluded.user_id,
      points = excluded.points;

insert into public.submission_xp_events
  (user_id, source_type, source_id, points, created_at)
select user_id, 'news_submission', id, 10, coalesce(reviewed_at, created_at)
from public.news_submissions
where status = 'approved' and user_id is not null
on conflict (source_type, source_id) do update
  set user_id = excluded.user_id,
      points = excluded.points;

-- Completion events still provide the completed counter, but contribute zero XP.
create or replace view public.homework_completion_totals
with (security_invoker = false)
as
with events as (
  select user_id, 1::integer as completed, 0::integer as points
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

grant select on public.homework_completion_totals to anon, authenticated, service_role;
