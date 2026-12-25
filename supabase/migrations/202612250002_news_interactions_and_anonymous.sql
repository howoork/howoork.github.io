-- Anonymous student news submissions, reactions and comments.

alter table public.news_submissions
  add column if not exists is_anonymous boolean not null default false;

grant select (is_anonymous)
  on table public.news_submissions to anon, authenticated;

create table if not exists public.news_reactions (
  id uuid primary key default gen_random_uuid(),
  news_key text not null check (char_length(btrim(news_key)) between 1 and 200),
  visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
  reaction text not null check (reaction in ('👍', '❤️', '😂', '😮', '😢', '🔥')),
  created_at timestamptz not null default now(),
  constraint news_reactions_one_per_visitor unique (news_key, visitor_hash)
);

create index if not exists news_reactions_news_key_idx
  on public.news_reactions (news_key);

create table if not exists public.news_comments (
  id uuid primary key default gen_random_uuid(),
  news_key text not null check (char_length(btrim(news_key)) between 1 and 200),
  author_name text not null check (char_length(btrim(author_name)) between 1 and 60),
  body text not null check (char_length(btrim(body)) between 1 and 800),
  created_at timestamptz not null default now()
);

create index if not exists news_comments_news_order_idx
  on public.news_comments (news_key, created_at asc);

-- Browser clients never access interaction tables directly. The Edge Function
-- validates every action and accesses them with the server-only service role.
alter table public.news_reactions enable row level security;
alter table public.news_comments enable row level security;
revoke all on table public.news_reactions from anon, authenticated;
revoke all on table public.news_comments from anon, authenticated;
grant all on table public.news_reactions to service_role;
grant all on table public.news_comments to service_role;

comment on column public.news_submissions.is_anonymous is
  'When true, the author name is hidden from the public news feed.';
comment on table public.news_reactions is
  'One reaction per browser visitor and news item. Accessed only by the news-interactions Edge Function.';
comment on table public.news_comments is
  'Public comments for class news. Accessed only by the news-interactions Edge Function.';
