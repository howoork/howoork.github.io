create or replace function private.create_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_username text;
begin
  -- Only the server-side accounts Edge Function can create app accounts.
  -- Auth stores app metadata in raw_app_meta_data on auth.users.
  if coalesce(new.raw_app_meta_data ->> 'account_managed', 'false') <> 'true' then
    return new;
  end if;

  profile_username := nullif(btrim(new.raw_user_meta_data ->> 'username'), '');
  if profile_username is null or char_length(profile_username) < 3 or char_length(profile_username) > 24 then
    return new;
  end if;

  insert into public.user_profiles (id, username, display_name)
  values (
    new.id,
    lower(profile_username),
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), profile_username)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
