create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text not null,
  bio text not null default '',
  avatar_url text,
  is_verified boolean not null default false,
  is_owner boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_profiles_username_length check (char_length(btrim(username)) between 3 and 24),
  constraint user_profiles_display_name_length check (char_length(btrim(display_name)) between 1 and 40),
  constraint user_profiles_bio_length check (char_length(bio) <= 240),
  constraint user_profiles_avatar_url_length check (avatar_url is null or char_length(avatar_url) <= 2048)
);

create unique index if not exists user_profiles_username_lower_key
  on public.user_profiles (lower(username));

alter table public.user_profiles enable row level security;
drop policy if exists "Public can read user profiles" on public.user_profiles;
create policy "Public can read user profiles"
  on public.user_profiles for select to anon, authenticated
  using (true);

drop policy if exists "Users can update their own editable profile fields" on public.user_profiles;
create policy "Users can update their own editable profile fields"
  on public.user_profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

revoke all on public.user_profiles from anon, authenticated;
grant select on public.user_profiles to anon, authenticated;
grant update (display_name, bio, avatar_url, updated_at) on public.user_profiles to authenticated;

create or replace function private.create_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_username text;
begin
  profile_username := nullif(btrim(new.raw_user_meta_data ->> 'username'), '');
  if profile_username is null or char_length(profile_username) < 3 or char_length(profile_username) > 24 then
    return new;
  end if;

  insert into public.user_profiles (id, username, display_name)
  values (new.id, lower(profile_username), profile_username)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.create_user_profile() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function private.create_user_profile();

insert into public.user_profiles (id, username, display_name, is_verified, is_owner)
select ha.user_id, 'kostyaniche', 'Kostyaniche', true, true
from public.homework_admins ha
on conflict (id) do update
set username = 'kostyaniche',
    display_name = 'Kostyaniche',
    is_verified = true,
    is_owner = true,
    updated_at = now();

alter table public.news_comments
  add column if not exists user_id uuid references public.user_profiles(id) on delete set null;
alter table public.news_reactions
  add column if not exists user_id uuid references public.user_profiles(id) on delete set null;
alter table public.homework_submissions
  add column if not exists user_id uuid references public.user_profiles(id) on delete set null;
alter table public.news_submissions
  add column if not exists user_id uuid references public.user_profiles(id) on delete set null;

create index if not exists news_comments_user_id_idx on public.news_comments(user_id);
create index if not exists news_reactions_user_id_idx on public.news_reactions(user_id);
create index if not exists homework_submissions_user_id_idx on public.homework_submissions(user_id);
create index if not exists news_submissions_user_id_idx on public.news_submissions(user_id);

create table if not exists public.account_signup_rate_limits (
  ip_hash text primary key check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 1 check (attempt_count >= 1),
  updated_at timestamptz not null default now()
);
alter table public.account_signup_rate_limits enable row level security;
revoke all on public.account_signup_rate_limits from public, anon, authenticated;
grant all on public.account_signup_rate_limits to service_role;

create or replace function public.consume_account_signup_limit(p_ip_hash text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_attempt integer;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  insert into public.account_signup_rate_limits (ip_hash, window_started_at, attempt_count, updated_at)
  values (p_ip_hash, now(), 1, now())
  on conflict (ip_hash) do update
    set window_started_at = case
          when public.account_signup_rate_limits.window_started_at <= now() - interval '1 hour' then now()
          else public.account_signup_rate_limits.window_started_at
        end,
        attempt_count = case
          when public.account_signup_rate_limits.window_started_at <= now() - interval '1 hour' then 1
          else public.account_signup_rate_limits.attempt_count + 1
        end,
        updated_at = now()
  returning attempt_count into current_attempt;

  return current_attempt <= 20;
end;
$$;
revoke all on function public.consume_account_signup_limit(text) from public, anon, authenticated;
grant execute on function public.consume_account_signup_limit(text) to service_role;

create or replace function public.set_account_verified(p_user_id uuid, p_verified boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_is_owner boolean;
begin
  select is_owner into target_is_owner
  from public.user_profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if target_is_owner and p_verified = false then
    raise exception 'Нельзя снять галочку с главного администратора';
  end if;

  update public.user_profiles
  set is_verified = p_verified,
      updated_at = now()
  where id = p_user_id;

  if p_verified then
    insert into public.homework_admins(user_id)
    values (p_user_id)
    on conflict (user_id) do nothing;
  elsif not target_is_owner then
    delete from public.homework_admins
    where user_id = p_user_id;
  end if;
end;
$$;
revoke all on function public.set_account_verified(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_account_verified(uuid, boolean) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Public can view profile avatars" on storage.objects;
create policy "Public can view profile avatars"
  on storage.objects for select to public
  using (bucket_id = 'profile-avatars');

drop policy if exists "Users can upload their own profile avatar" on storage.objects;
create policy "Users can upload their own profile avatar"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can update their own profile avatar" on storage.objects;
create policy "Users can update their own profile avatar"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'profile-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can delete their own profile avatar" on storage.objects;
create policy "Users can delete their own profile avatar"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
