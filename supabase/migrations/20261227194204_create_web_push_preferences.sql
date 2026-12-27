create table public.web_push_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  homework boolean not null default true,
  news boolean not null default true,
  timetable boolean not null default true,
  moderation_submissions boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.web_push_preferences enable row level security;
revoke all on table public.web_push_preferences from anon, authenticated;
grant all on table public.web_push_preferences to service_role;
comment on table public.web_push_preferences is
  'Per-account Web Push categories. Access is restricted to the authenticated Edge Function service role.';
