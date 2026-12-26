-- One-time setup of the nightly backup (already run on the live project). See docs/BACKUPS.md.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- A private bucket: no policies, so only the project itself can open it.
INSERT INTO storage.buckets (id, name, public) VALUES ('backups', 'backups', false) ON CONFLICT (id) DO NOTHING;

-- The secret is made here and never leaves the database.
SELECT vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'backup_secret')
WHERE NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'backup_secret');

-- Every night at 02:30 in India.
SELECT cron.schedule('nightly-backup', '0 21 * * *', $$
  SELECT net.http_post(
    url := 'https://lqxntmthovzmuitdnomq.supabase.co/functions/v1/nightly-backup',
    headers := jsonb_build_object('x-backup-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'backup_secret')),
    timeout_milliseconds := 120000)
$$);
