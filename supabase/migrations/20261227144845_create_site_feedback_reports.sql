create table if not exists public.site_feedback (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('bug', 'idea', 'other')),
  message text not null check (char_length(btrim(message)) between 10 and 2000),
  page_path text not null default '/' check (char_length(page_path) between 1 and 250),
  status text not null default 'new' check (status in ('new', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists site_feedback_created_at_idx
  on public.site_feedback (created_at desc);

alter table public.site_feedback enable row level security;
revoke all on table public.site_feedback from public, anon, authenticated;
grant select, insert, update, delete on table public.site_feedback to service_role;

create table if not exists public.site_feedback_rate_limits (
  ip_hash text primary key check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 1 check (attempt_count >= 1),
  updated_at timestamptz not null default now()
);

alter table public.site_feedback_rate_limits enable row level security;
revoke all on table public.site_feedback_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.site_feedback_rate_limits to service_role;

create or replace function public.consume_site_feedback_limit(p_ip_hash text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_attempt integer;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  insert into public.site_feedback_rate_limits (ip_hash, window_started_at, attempt_count, updated_at)
  values (p_ip_hash, now(), 1, now())
  on conflict (ip_hash) do update
    set window_started_at = case
          when public.site_feedback_rate_limits.window_started_at <= now() - interval '30 minutes' then now()
          else public.site_feedback_rate_limits.window_started_at
        end,
        attempt_count = case
          when public.site_feedback_rate_limits.window_started_at <= now() - interval '30 minutes' then 1
          else public.site_feedback_rate_limits.attempt_count + 1
        end,
        updated_at = now()
  returning attempt_count into current_attempt;

  delete from public.site_feedback_rate_limits
  where updated_at < now() - interval '1 day';

  return current_attempt <= 5;
end;
$$;

revoke all on function public.consume_site_feedback_limit(text) from public, anon, authenticated;
grant execute on function public.consume_site_feedback_limit(text) to service_role;
