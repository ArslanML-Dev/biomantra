# Backups

The free database plan has no backups of its own, so Bio Mantra makes them.

- **When:** every night at 02:30 in India, started by the database itself (`pg_cron`), so nothing else has to be awake.
- **What:** every table except sign-in sessions, as one compressed file per day. Each photo is saved once.
- **Where:** the private `backups` bucket of the same Supabase project. Only the project owner can open it. Nothing goes to GitHub, which is public.
- **How long:** daily files for 30 days; the first of each month stays.
- **Alarm:** `/health` says how old the newest backup is. The keep-awake job fails when it is older than 50 hours, and GitHub then sends an email.

This covers a bad migration, a bug or a wrong delete. It does not cover losing the whole Supabase project, so download the newest file now and then: Supabase, Storage, backups, db.

## Restore

1. Download the day's file from Supabase, Storage, `backups/db`, and the `photos` folder if photos are lost too.
2. Make an empty database (a new free project or a new schema) and set `DATABASE_URL` to it.
3. From `backend/`: `python -m scripts.restore_backup 2026-12-27.json.gz photos`
4. Point the server's `DATABASE_URL` at it. Keep the same `DATA_KEY`, or people with two factor login need it turned off by an admin.

The script refuses a database that already has accounts.
