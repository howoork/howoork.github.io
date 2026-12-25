create table public.site_updates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null check (char_length(btrim(description)) between 1 and 1200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index site_updates_created_at_idx
  on public.site_updates (created_at desc);

alter table public.site_updates enable row level security;

create policy "Anyone can read site update history"
  on public.site_updates
  for select
  to anon, authenticated
  using (true);

revoke insert, update, delete on public.site_updates from anon, authenticated;
grant select on public.site_updates to anon, authenticated;
grant all on public.site_updates to service_role;

comment on table public.site_updates is
  'Public history of website updates. Changes are written only by the admin-verified site-updates Edge Function.';
