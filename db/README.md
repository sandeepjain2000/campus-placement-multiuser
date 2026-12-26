# `db/` — PostgreSQL schema, migrations, seeds

PostgreSQL only (pg pool in `src/lib/db.js`). Two live databases:

| Database | Used by |
|---|---|
| Supabase (shared) | Local `npm run dev` **and** Vercel. A migration applied locally is live on Vercel at once |
| AWS RDS (shared with InternSafar, separate PlacementHub database) | `app.placementhub.online` |

Connection strings live in env files only. Never copy them into docs or code.

| Path | What |
|---|---|
| `schema.sql` | Base schema (users, tenants, student/employer profiles, employer approvals, job postings + per-campus visibility, drives, applications, program applications, offers, notifications, student CVs, taxonomy, platform error logs, mail delivery logs, …). **Not the full current schema**: many tables exist only in migrations (assessments, platform settings, marketplace, menu highlights, project attachments, academic years, help chunks, feature ideas, data exports, login support, CV reviews, application drafts) |
| `seed.sql` | Base demo data (the 20 core demo accounts and their colleges/employers) |
| `migrations/` | Numbered changes `002`–`129`. See [`migrations/README.md`](migrations/README.md). 128 (`willing_to_travel`) and 129 (`preferred_job_types`) applied on the shared database 2026-12-26 |
| `seeds/` | Optional demo / scenario data. See [`seeds/README.md`](seeds/README.md) |
| `scripts/` | One-off SQL: `clear_all_placement_data.sql` (destructive, wipes placement data), `diagnose_offers_multiple_latest.sql` (read-only check for more than one `is_latest` offer) |
| `patch-demo-employer-approvals.sql` | Small one-off patch for demo employer tie-ups |
| `sqlite/` | Local-only SQLite for the Guided Runner. See [`sqlite/README.md`](sqlite/README.md) |

Generated schema docs: `npm run db:generate-docs` (`scripts/generate_db_docs.js`) reads the **live** database and writes `docs/help/developer/database-schema.md` (overview in `database-relationships-overview.md` next to it). That folder is excluded from the Help Chat corpus. It is the best place to see the full current table list.

## Rules

- **Fresh database order:** `schema.sql` → every migration in number order → `seed.sql` / seeds as needed → `npm run seed:academic-taxonomy` after 096.
- Run SQL with `node scripts/db_exec_sql_file.js <file>` (`npm run db:exec-sql-file`); it wraps one file in one transaction.
- Never run `scripts/clear_all_placement_data.sql` or demo purge files against AWS production without the owner's explicit go-ahead. Migration `062` is retired and does nothing.
- Post-deploy migrations stay in `db/migrations/post-deploy/`. `123_drop_cv_reviews_expires_at.sql` lives there permanently.
- Before a schema-touching deploy, compare AWS with the shared database. If new columns are blank on old rows, fill them once with values that keep today's behaviour; do not invent parallel flags.
- Do not change the 20 core demo accounts on AWS.
