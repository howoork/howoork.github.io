-- Student-submitted homework with administrator approval.
-- Apply this migration in the Supabase SQL Editor or with `supabase db push`.

create table if not exists public.homework_submissions (
  id uuid primary key default gen_random_uuid(),
  author_name text not null check (char_length(btrim(author_name)) between 1 and 60),
  subject text not null check (char_length(btrim(subject)) between 1 and 60),
  task text not null check (char_length(btrim(task)) between 1 and 2000),
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  tracking_token_hash text not null unique,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null
);

create index if not exists homework_submissions_public_order_idx
  on public.homework_submissions (due_date asc, created_at asc)
  where status = 'approved';

create index if not exists homework_submissions_pending_order_idx
  on public.homework_submissions (created_at asc)
  where status = 'pending';

create table if not exists public.homework_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.homework_submissions enable row level security;
alter table public.homework_admins enable row level security;


-- Rate limiting stores only a salted hash of the caller IP, never the raw IP.
create table if not exists public.homework_submission_rate_limits (
  ip_hash text primary key check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 1 check (attempt_count >= 1),
  updated_at timestamptz not null default now()
);

create index if not exists homework_submission_rate_limits_updated_idx
  on public.homework_submission_rate_limits (updated_at);

alter table public.homework_submission_rate_limits enable row level security;
revoke all on table public.homework_submission_rate_limits from anon, authenticated;
grant all on table public.homework_submission_rate_limits to service_role;

create or replace function public.consume_homework_submission_limit(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_attempt_count integer;
begin
  if p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid rate-limit key';
  end if;

  insert into public.homework_submission_rate_limits (ip_hash, window_started_at, attempt_count, updated_at)
  values (p_ip_hash, now(), 1, now())
  on conflict (ip_hash) do update
    set attempt_count = case
          when homework_submission_rate_limits.window_started_at <= now() - interval '10 minutes' then 1
          else homework_submission_rate_limits.attempt_count + 1
        end,
        window_started_at = case
          when homework_submission_rate_limits.window_started_at <= now() - interval '10 minutes' then now()
          else homework_submission_rate_limits.window_started_at
        end,
        updated_at = now()
  returning attempt_count into current_attempt_count;

  if current_attempt_count = 1 then
    delete from public.homework_submission_rate_limits
    where updated_at < now() - interval '30 days';
  end if;

  return current_attempt_count <= 5;
end;
$$;

revoke all on function public.consume_homework_submission_limit(text) from public, anon, authenticated;
grant execute on function public.consume_homework_submission_limit(text) to service_role;

-- Anonymous visitors can only read already-approved homework.
revoke all on table public.homework_submissions from anon, authenticated;
grant all on table public.homework_submissions to service_role;
grant select (id, author_name, subject, task, due_date, status, created_at)
  on table public.homework_submissions to anon, authenticated;

drop policy if exists "Anyone can read approved homework" on public.homework_submissions;
create policy "Anyone can read approved homework"
  on public.homework_submissions
  for select
  to anon, authenticated
  using (status = 'approved');

-- The admin membership table is never exposed to browser roles. Edge Functions
-- use the server-only secret key to check this table and moderate submissions.
revoke all on table public.homework_admins from anon, authenticated;
grant all on table public.homework_admins to service_role;

comment on table public.homework_submissions is
  'Student-submitted homework. Pending items are private until an administrator approves them.';
comment on column public.homework_submissions.tracking_token_hash is
  'SHA-256 hash of a random browser-held tracking token; the raw token is never stored.';
comment on table public.homework_admins is
  'Supabase Auth users allowed to moderate student homework submissions.';
