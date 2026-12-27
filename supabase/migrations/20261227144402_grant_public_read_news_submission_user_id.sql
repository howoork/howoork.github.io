-- Public news queries use user_id to link approved news to public profiles.
-- RLS still limits anon/authenticated reads to approved news only.
grant select (user_id) on table public.news_submissions to anon, authenticated;
