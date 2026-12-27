-- Requires the private web_push_cron_secret entry in Supabase Vault.
select cron.schedule(
  'howoork-push-google-sheets',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://nphlgoniojnopamormxo.supabase.co/functions/v1/check-class-sheets',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'web_push_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000
    ) as request_id;
  $job$
);
