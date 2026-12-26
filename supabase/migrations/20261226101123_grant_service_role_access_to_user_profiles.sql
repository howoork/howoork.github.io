-- The accounts Edge Function uses the service role to look up and maintain profiles.
-- Keep browser grants restricted; this affects only the server-side service_role.
grant select, insert, update on table public.user_profiles to service_role;
