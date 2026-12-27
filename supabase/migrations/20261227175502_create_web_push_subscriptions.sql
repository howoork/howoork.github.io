create table public.web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index web_push_subscriptions_user_id_idx
  on public.web_push_subscriptions (user_id);

alter table public.web_push_subscriptions enable row level security;

revoke all on table public.web_push_subscriptions from anon, authenticated;
grant all on table public.web_push_subscriptions to service_role;

create or replace function public.get_web_push_vapid_private_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret
  from vault.decrypted_secrets
  where name = 'web_push_vapid_private_key'
  limit 1
$$;

revoke all on function public.get_web_push_vapid_private_key() from public, anon, authenticated;
grant execute on function public.get_web_push_vapid_private_key() to service_role;
