-- =====================================================================
-- Daily job: payment reminders + recurring invoices
--
-- Run this in the Supabase SQL Editor AFTER the edge functions are deployed.
-- Replace the two placeholders first:
--   YOUR-PROJECT-REF   – from your project URL: https://YOUR-PROJECT-REF.supabase.co
--   YOUR-CRON-SECRET   – the same random value you set as the CRON_SECRET function secret
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Store the secret in Vault so it isn't visible in the cron job definition.
select vault.create_secret('YOUR-CRON-SECRET', 'invoices_cron_secret')
where not exists (select 1 from vault.secrets where name = 'invoices_cron_secret');

-- Remove an older copy of the job if you're re-running this file.
select cron.unschedule('invoices-daily')
where exists (select 1 from cron.job where jobname = 'invoices-daily');

-- 08:00 UTC every day (08:00 GMT / 09:00 BST).
select cron.schedule(
  'invoices-daily',
  '0 8 * * *',
  $$
  select net.http_post(
    url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/daily',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'invoices_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
