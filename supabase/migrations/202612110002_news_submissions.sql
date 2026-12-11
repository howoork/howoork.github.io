-- User-submitted class news with administrator moderation.
create table if not exists public.news_submissions (
  id uuid primary key default gen_random_uuid(),
  author_name text not null check (char_length(btrim(author_name)) between 1 and 60),
  news_date date not null,
  type text not null check (char_length(btrim(type)) between 1 and 50),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  link text check (link is null or char_length(link) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  tracking_token_hash text not null unique,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null
);

create index if not exists news_submissions_public_order_idx
  on public.news_submissions (news_date desc, created_at desc)
  where status = 'approved';

create index if not exists news_submissions_pending_order_idx
  on public.news_submissions (created_at asc)
  where status = 'pending';

alter table public.news_submissions enable row level security;
revoke all on table public.news_submissions from anon, authenticated;
grant all on table public.news_submissions to service_role;
grant select (id, author_name, news_date, type, title, body, link, status, created_at)
  on table public.news_submissions to anon, authenticated;

drop policy if exists "Anyone can read approved news" on public.news_submissions;
create policy "Anyone can read approved news"
  on public.news_submissions
  for select
  to anon, authenticated
  using (status = 'approved');

comment on table public.news_submissions is
  'User-submitted class news. Publicly readable only after an administrator approves it.';
comment on column public.news_submissions.tracking_token_hash is
  'SHA-256 hash of a random browser-held tracking token; the raw token is never stored.';
