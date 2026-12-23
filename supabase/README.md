# `supabase/` — Supabase CLI project (historical)

`config.toml` and seven early migrations (April 2025 – April 2026) from when the Supabase CLI was used. **Not the current migration path.** Current schema changes are `db/migrations/NNN_*.sql`, applied with `node scripts/db_exec_sql_file.js` to the shared Supabase database (local + Vercel) and separately to AWS.

Do not run `supabase db push` / `supabase db reset` against the shared database: it would apply only these old files and could reset data.
