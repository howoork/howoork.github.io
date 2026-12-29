create table if not exists public.site_feature_settings (
  setting_key text primary key check (setting_key = 'winter_mode'),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid null references auth.users(id) on delete set null
);

alter table public.site_feature_settings enable row level security;

revoke all on table public.site_feature_settings from anon, authenticated;
grant select, insert, update, delete on table public.site_feature_settings to service_role;

insert into public.site_feature_settings (setting_key, enabled)
values ('winter_mode', true)
on conflict (setting_key) do nothing;
