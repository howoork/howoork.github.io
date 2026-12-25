-- Add administrator-managed images and pinning for approved news.
alter table public.news_submissions
  add column if not exists image_url text,
  add column if not exists is_pinned boolean not null default false;

create index if not exists news_submissions_pinned_order_idx
  on public.news_submissions (is_pinned desc, news_date desc, created_at desc)
  where status = 'approved';

-- Keep public reads limited to the explicit news fields used by the website.
grant select (image_url, is_pinned)
  on table public.news_submissions to anon, authenticated;

-- Public bucket: anyone can view a news image, but only authenticated site admins
-- (listed in homework_admins) can upload, replace, or delete files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'news-images',
  'news-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_homework_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.homework_admins
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_homework_admin() from public, anon;
grant execute on function public.is_homework_admin() to authenticated;

drop policy if exists "Public can read news images" on storage.objects;
create policy "Public can read news images"
  on storage.objects
  for select
  to public
  using (bucket_id = 'news-images');

drop policy if exists "Site admins can upload news images" on storage.objects;
create policy "Site admins can upload news images"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'news-images' and public.is_homework_admin());

drop policy if exists "Site admins can update news images" on storage.objects;
create policy "Site admins can update news images"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'news-images' and public.is_homework_admin())
  with check (bucket_id = 'news-images' and public.is_homework_admin());

drop policy if exists "Site admins can delete news images" on storage.objects;
create policy "Site admins can delete news images"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'news-images' and public.is_homework_admin());
