create table if not exists public.user_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  badge_key text not null check (badge_key in ('secret-gift')),
  created_at timestamptz not null default now(),
  constraint user_badges_user_badge_unique unique (user_id, badge_key)
);

alter table public.user_badges enable row level security;

drop policy if exists "Public can read earned profile badges" on public.user_badges;
create policy "Public can read earned profile badges"
  on public.user_badges
  for select
  to anon, authenticated
  using (true);

revoke all on public.user_badges from public, anon, authenticated;
grant select on public.user_badges to anon, authenticated;
grant all on public.user_badges to service_role;
