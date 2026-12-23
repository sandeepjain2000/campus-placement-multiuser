# `db/migrations/` — numbered schema and data changes

125 SQL files, `002_…` to `124_…` (123 lives in `post-deploy/`). There is no migration table: nothing records which files ran. Each database is tracked by hand in the cortex (`docs/project-cortex/domains/deployment.md`, `STATUS.md`, Known Gaps).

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
| 124 | `student_gender_canonical` | One stored form for gender + CHECK constraint (preview → code deploy → apply) | **not recorded** in the cortex; check before relying on it | **not applied** |

AWS status above is as recorded in the cortex on 2026-12-22 (AWS last deployed `6410734`, 2026-12-08). Confirm on the server before relying on it.

## Writing a new migration

1. Next free number (`125_…`), lower-case snake name. Header comment: what, why, order relative to code deploy, and a read-only preview query if it changes data.
2. Prefer `IF NOT EXISTS` / guarded `DO $$` blocks so a re-run is harmless.
3. If old code would break once the file runs (drop / rename / new constraint), make it a post-deploy step and say so in the header.
4. Code that reads a new column or table must cope with it missing until every database has the migration (see `hasColumn` / table probes in `src/lib`).
5. Update `schema.sql` only if the team decides to; today migrations are the source of truth for later tables.
6. Record it in the cortex: `domains/deployment.md` pending list and `STATUS.md`.
