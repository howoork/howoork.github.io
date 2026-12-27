-- The XP award trigger uses ON CONFLICT DO UPDATE when a proposal is published.
-- Keep this write access server-only; anon and authenticated remain revoked.
grant update on table public.submission_xp_events to service_role;
