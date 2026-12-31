# `db/migrations/` — numbered schema and data changes

135 SQL files, `002_…` to `134_…` (123 lives in `post-deploy/`). There is no migration table: nothing records which files ran. Each database is tracked by hand in the cortex (`docs/project-cortex/domains/deployment.md`, `STATUS.md`, Known Gaps).

## How to apply

```powershell
node scripts/db_exec_sql_file.js db/migrations/120_student_application_drafts.sql
# or a package.json shortcut, e.g. npm run db:migrate:120
```

The runner wraps the file in one transaction. It uses the database in the current env file, so locally that is the **shared Supabase database Vercel also uses**.

## Numbering notes

- **Duplicates:** two files share `087` (`087_student_batch_2026_eligibility.sql`, `087_unify_all_communication_email.sql`) and two share `088` (`088_drop_employer_assessment_rows_application_id_fk.sql`, `088_mail_delivery_audit_columns.sql`). Apply both of each.
- `post-deploy/` is for files that must run only **after** new code is live. `post-deploy/123_drop_cv_reviews_expires_at.sql` lives there permanently (moved 2026-12-23). It was applied to the shared database on 2026-12-18. On AWS it runs only after 121 → 122 → code deploy.
- Some files are data fixes or demo data (e.g. `066` demo purge, `103`/`109`/`111` demo seeds). Read the header before running on AWS. `062` is retired and does nothing (2026-12-23); the `db:reset-passwords` script was removed.

## Recent migrations

| # | File | What | Shared DB (local + Vercel) | AWS |
|---|---|---|---|---|
| 117 | `project_attachments` | Student/employer project files | applied | applied |
| 118 | `menu_highlight_config` | Super admin menu highlighting (shipped with proxy login, 2026-11-24) | applied | applied |
| 119 | `registration_approved_at` | `users.registration_approved_at` + trigger; one-time fill 39 shared / 8 AWS rows | applied | applied |
| 120 | `student_application_drafts` | Saved apply drafts | applied | **not applied** |
| 121 | `student_cv_reviews` | Stored CV review per CV. Expiry index only if `expires_at` exists | applied | **not applied** |
| 122 | `cv_reviews_expiry_nullable` | Retention step 1 (expiry nullable). Skipped if `expires_at` is already gone | applied 2026-12-16 | **not applied** |
| 123 | `post-deploy/drop_cv_reviews_expires_at` | Retention step 2 (drop column), post-deploy only | applied 2026-12-18 | **not applied** (only after 121 → 122 → code deploy) |
| 124 | `student_gender_canonical` | One stored form for gender + CHECK constraint (preview → code deploy → apply) | **applied** (CHECK present 2026-12-24) | **not applied**. 2026-12-30 preview: 23 rows need rewrite; 0 unrecognised |
| 125 | `student_certifications` | Student certification rows on My Profile. Additive. Normal app rollback leaves this table so saved rows stay. | **applied 2026-12-24** | **not applied** |
| 126 | `student_job_search_preferences` | `preferred_job_titles` and `preferred_work_modes` on `student_profiles`. Additive. Rollback leaves the columns and existing `preferred_locations` arrays, including values that contain commas. | **applied 2026-12-24** | **not applied** |
| 127 | `student_opportunity_exclusions` | Student Not interested rows. One drive or posting per student. Additive. Normal app rollback leaves this table so saved exclusions stay. | **applied 2026-12-26** | **not applied** |
| 128 | `student_willing_to_travel` | Nullable `willing_to_travel` on `student_profiles`. No default, no backfill. Existing rows stay `NULL` (Not specified). Additive. Normal app rollback leaves the column. | **applied 2026-12-26** | **not applied** |
| 129 | `student_preferred_job_types` | Nullable `preferred_job_types` on `student_profiles`. No default, no backfill. Existing rows stay `NULL` (no preference). Additive. Normal app rollback leaves the column. | **applied 2026-12-26** | **not applied** |
| 130 | `bulk_college_registration` | `college_registration_batches`, `college_registration_records`. Additive, needs 119, no backfill. Holds no passwords, hashes or tokens. Rollback leaves the tables | **applied 2026-12-29** | **applied 2026-12-30** |
| 131 | `bulk_college_registration_links` | Adds `linked_record_id` and status `linked`. Additive, needs 130, no backfill. Rollback leaves the column and CHECK value | **applied 2026-12-30** | **applied 2026-12-30** |
| 132 | `bulk_college_mail_holds` | `college_registration_mail_holds` for concurrent bulk email-slot reservation. Additive, needs 131, no backfill. Rollback leaves the table | **applied 2026-12-30** | **applied 2026-12-30** |
| 133 | `mail_queue` | `mail_queue`, `mail_queue_logs`, `mail_send_slots`. Additive, independent of 120–132, no backfill. Apply before the code. Rollback leaves the tables | **applied 2026-12-30** | **applied 2026-12-30** |

AWS state on 2026-12-30: **119 + 130–132; 120–129 pending**. Do not describe it as "through 132". Confirm again immediately before any AWS apply. Assessment: `docs/project-cortex/work/2026-12-30-aws-migration-assessment/`.

## Writing a new migration

1. Next free number (`134_…`), lower-case snake name. Header comment: what, why, order relative to code deploy, and a read-only preview query if it changes data.
2. Prefer `IF NOT EXISTS` / guarded `DO $$` blocks so a re-run is harmless.
3. If old code would break once the file runs (drop / rename / new constraint), make it a post-deploy step and say so in the header.
4. Code that reads a new column or table must cope with it missing until every database has the migration (see `hasColumn` / table probes in `src/lib`).
5. Update `schema.sql` only if the team decides to; today migrations are the source of truth for later tables.
6. Record it in the cortex: `domains/deployment.md` pending list and `STATUS.md`.

### 134 `instant_job_alerts` (2026-12-30; applied 2026-12-31 to the shared database and AWS, tables empty, email off)

`job_alert_campus_settings` (mode per campus, `activated_at`), `job_alert_events` (one row per campus and opportunity: `baseline` and `armed` snapshot rows written at activation, then `processing`, `done`, `skipped`, `error`; carries the once-per-event email job marker), `job_alert_deliveries` (the permanent per-recipient record that prevents a repeated alert, separate from `notifications` because users delete those rows), `job_alert_user_prefs` (the user's email switch and the owner-confirmed pilot marker, stored as a one-way hash of the login email), `job_alert_email_attempts` (claims and outcomes, `UNIQUE (event_id, user_id)`).

- Additive, idempotent, no backfill, no existing row changed. With the tables empty every campus is Off, so applying the file or deploying the code activates nothing.
- Needs `tenants` and `users`. Email delivery also needs 133 (`mail_send_slots`); the application checks that before every send.
- Apply to the target database **before** the code that uses it. The code treats missing tables as "not installed" and keeps today's behaviour (plus the alumni fix).
- Rollback: leave the tables. Dropping `job_alert_deliveries` removes the only duplicate record.
- Preview: `SELECT to_regclass('public.job_alert_campus_settings'), to_regclass('public.job_alert_events'), to_regclass('public.job_alert_deliveries'), to_regclass('public.job_alert_user_prefs'), to_regclass('public.job_alert_email_attempts');`
- Local rehearsal only: `node qa/jobAlerts/apply-migration-isolated.mjs db/migrations/134_instant_job_alerts.sql` (refuses anything but the isolated local database).
