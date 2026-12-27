create table public.web_push_source_snapshots (
  source_key text primary key check (source_key in ('homework_sheet', 'news_sheet')),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz not null default now()
);

alter table public.web_push_source_snapshots enable row level security;
revoke all on table public.web_push_source_snapshots from anon, authenticated;
grant all on table public.web_push_source_snapshots to service_role;

create or replace function public.get_web_push_cron_secret()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret
  from vault.decrypted_secrets
  where name = 'web_push_cron_secret'
  limit 1
$$;

revoke all on function public.get_web_push_cron_secret() from public, anon, authenticated;
grant execute on function public.get_web_push_cron_secret() to service_role;
