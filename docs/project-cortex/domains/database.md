# Domain: Database

## Responsibility

PostgreSQL schema, migrations, seeds, and which database has which migration.

## Central sources

| Path | Role |
|------|------|
| `src/lib/db.js` | `pg` pool: `query`, `getClient`, `transaction`. Pool max 1 on serverless, 20 otherwise |
| `src/lib/pgSsl.js` | SSL options |
| `db/schema.sql` | Base schema. Not complete |
| `db/migrations/` | Numbered changes `002`–`134` (134 applied 2026-12-31 to the shared database and AWS) |
| `scripts/db_exec_sql_file.js` | Applies one SQL file in one transaction |
| `docs/help/developer/database-schema.md` | Generated full schema (`npm run db:generate-docs`) |

## Environments ↔ database

| Database | Used by | Migration state (recorded 2026-12-30) |
|---|---|---|
| Supabase (shared) | Local dev **and** Vercel | **133 applied 2026-12-30**. Through 123; **124 applied** (gender CHECK present); **125 applied 2026-12-24**; **126 applied 2026-12-24**; **127 applied 2026-12-26**; **128 applied 2026-12-26** (`willing_to_travel` present, existing rows `NULL`); **129 applied 2026-12-26** (`preferred_job_types` present, existing rows `NULL`); **130 applied 2026-12-29** (bulk registration tables); **131 applied 2026-12-30** (`linked_record_id`, status `linked`); **132 applied 2026-12-30** (`college_registration_mail_holds`) |
| AWS RDS (shared server with InternSafar; PH tables plain names, IP tables `ip_` / `ism_`) | `app.placementhub.online` | **133 applied 2026-12-30** (94 Placement Hub tables). **119 + 130–132; 120–129 pending** (2026-12-30, 91 tables); PostgreSQL 18.3; no `uuid-ossp`. Plan: `../work/2026-12-30-aws-migration-assessment/`. Partial release: `../work/2026-12-30-aws-bulk-registration-only/` |

A migration or seed run locally changes Vercel's data at once. Never restore a whole-database snapshot on AWS: it would roll InternSafar back too.

## Core relationships

```mermaid
erDiagram
  tenants ||--o{ users : employs
  users ||--o| student_profiles : has
  users ||--o| employer_profiles : has
  employer_profiles ||--o{ employer_approvals : "tie-up"
  tenants ||--o{ employer_approvals : approves
  employer_profiles ||--o{ job_postings : posts
  job_postings ||--o{ job_posting_visibility : "per campus"
  tenants ||--o{ job_posting_visibility : approves
  student_profiles ||--o{ applications : submits
  student_profiles ||--o{ program_applications : submits
  placement_drives ||--o{ applications : receives
  job_postings ||--o{ program_applications : receives
  applications ||--o{ offers : leads_to
  student_profiles ||--o{ student_cvs : owns
  student_cvs ||--o| student_cv_reviews : reviewed
```

## Core tables (by area)

| Area | Tables |
|---|---|
| Accounts | `users` (role, `is_active`, `email_verified_at`, `registration_approved_at`, `registration_rejected_at`, `communication_email`), `tenants`, `student_profiles`, `employer_profiles` |
| Partnerships & postings | `employer_approvals`, `job_postings`, `job_posting_visibility` (`college_status`), `placement_drives` |
| Applying | `applications`, `program_applications`, `student_application_drafts` (120), `student_opportunity_exclusions` (127, applied 2026-12-26), `student_cvs` (099), `student_cv_reviews` (121) |
| Profile | `student_certifications` (125); `student_profiles.preferred_job_titles` and `preferred_work_modes` (126, applied 2026-12-24); `student_profiles.willing_to_travel` (128, applied 2026-12-26; nullable, no default); `student_profiles.preferred_job_types` (129, applied 2026-12-26; nullable, no default) |
| Outcomes | `offers` (`is_latest`), hiring results, `employer_assessment_*` |
| Academic | `taxonomy_*` (096), `tenant_academic_years` |
| Platform | `platform_settings` (JSON namespaces, including `skillDictionary` and `certificationCatalogue`), `menu_highlight_config` (118), `system_email_templates` (+ versions, 116), `notifications`, `documentation_help_chunks`, `feature_ideas`, `user_data_exports`, `login_support_messages`, `marketplace_*` (108) |
| Logs | `platform_error_logs`, `mail_delivery_logs`, audit log tables |
| Bulk college registration | `college_registration_batches`, `college_registration_records` (130, 131), `college_registration_mail_holds` (132). `registration_status`: pending, processing, initiated, failed, already_registered, excluded, linked. `linked_record_id` points at earlier outstanding work. `email_status`: not_sent, sending, sent, skipped, failed, unknown. Holds reserve one daily email slot (`held`, `consumed`, `released`). Links to `users` and `tenants` are ON DELETE SET NULL |
| Instant Job Alerts (134, **applied 2026-12-31** to the shared DB and AWS, tables empty) | `job_alert_campus_settings`, `job_alert_events`, `job_alert_deliveries`, `job_alert_user_prefs`, `job_alert_email_attempts`. Applied only to isolated test databases. Existing rows need no fill: a missing campus row means Off. See `job-alerts.md`. |
| Email retry queue | `mail_queue`, `mail_queue_logs`, `mail_send_slots` (133). `payload` is encrypted and cleared at a final state. |

## Migration eras

| Range | Theme |
|-------|-------|
| 002–017 | Feedback, group tenants, visibility, calendar, sponsorships, platform settings |
| 018–060 | Offers `is_latest`, mail logs, student profile sections, academic years |
| 061–089 | Login support, college approval of postings, assessments, alumni jobs, offer templates |
| 090–116 | Internship outcomes, taxonomy, CVs, placement committee, rollover, marketplace, email template versions |
| 117–129 | Project attachments, menu highlight, approval timestamp, drafts, CV reviews, gender, student certifications, job-search preference columns, student opportunity exclusions, willingness to travel, preferred job types |
| 130–132 | Bulk college registration tracking, linked outstanding rows, mail-slot holds |
| 133 | Email retry queue and daily slot reservations |

### Notable recent migrations

| # | File | What | Shared DB | AWS |
|---|------|------|-----------|-----|
| 117 | `project_attachments` | Project files | applied | applied |
| 118 | `menu_highlight_config` | Menu highlighting | applied | applied |
| 119 | `registration_approved_at` | Approval timestamp + trigger | applied | applied |
| 120 | `student_application_drafts` | Saved apply drafts | applied | **not applied** |
| 121 | `student_cv_reviews` | Stored CV review. Guarded 2026-12-23 if `expires_at` is already gone | applied 2026-12-16 | **not applied** |
| 122 | `cv_reviews_expiry_nullable` | Retention step 1. Guarded the same way | applied 2026-12-16 | **not applied** |
| 123 | `post-deploy/123_drop_cv_reviews_expires_at.sql` | Retention step 2, post-deploy only | applied 2026-12-18 | **not applied** |
| 124 | `student_gender_canonical` | One stored gender form + CHECK | **applied** (CHECK present) | **not applied**. 2026-12-30 preview: 23 AWS rows need canonical rewrite; 0 unrecognised |
| 125 | `student_certifications` | Student certification rows. Additive. Normal app rollback keeps the table | **applied 2026-12-24** | **not applied** |
| 126 | `student_job_search_preferences` | `preferred_job_titles` and `preferred_work_modes` on `student_profiles`. Additive. Rollback leaves these columns and existing `preferred_locations` arrays, including values that contain commas | **applied 2026-12-24** | **not applied** |
| 127 | `student_opportunity_exclusions` | Student Not interested rows. One drive or posting per student. Additive. Normal app rollback leaves this table | **applied 2026-12-26** | **not applied** |
| 128 | `student_willing_to_travel` | Nullable `willing_to_travel` on `student_profiles`. No default, no backfill. Existing rows stay `NULL` (Not specified). Additive. Normal app rollback leaves the column | **applied 2026-12-26** | **not applied** |
| 129 | `student_preferred_job_types` | Nullable `preferred_job_types` on `student_profiles`. No default, no backfill. Existing rows stay `NULL` (no preference). Additive. Normal app rollback leaves the column | **applied 2026-12-26** | **not applied** |
| 130 | `bulk_college_registration` | `college_registration_batches`, `college_registration_records`. Additive, needs 119, no backfill. Holds no passwords, hashes or tokens. Rollback leaves the tables | **applied 2026-12-29** | **applied 2026-12-30** |
| 131 | `bulk_college_registration_links` | Adds `linked_record_id` and status `linked`. Additive, needs 130, no backfill. Rollback leaves the column and CHECK value | **applied 2026-12-30** | **applied 2026-12-30** |
| 132 | `bulk_college_mail_holds` | Adds `college_registration_mail_holds` so concurrent bulk sends can reserve a daily email slot. Additive, needs 131, no backfill. Holds no passwords, hashes or tokens. Rollback leaves the table | **applied 2026-12-30** | **applied 2026-12-30** |
| 133 | `mail_queue` | Adds `mail_queue`, `mail_queue_logs` and `mail_send_slots`. Additive, independent of 120–132, uses `gen_random_uuid()`, no backfill. Apply before the code. Rollback leaves the tables | **applied 2026-12-30** | **applied 2026-12-30** |

Migrations 130–132 do not depend on 120–129. Rehearsed 2026-12-30 on a local copy of the AWS structure: applying 130–132 first and 120–129 later gives the same schema. AWS is in that state since 2026-12-30: "119 + 130–132; 120–129 pending".

A draft `130_bizathon_monitoring.sql` was deleted on 2026-12-29. It ran only on throwaway local databases, The number was reused for `130_bulk_college_registration.sql`.

**062** (`062_reset_all_passwords_admin123.sql`) was retired on 2026-12-23. It is now a no-op. The `db:reset-passwords` npm script was removed.

Two files share `087` and two share `088`. Apply both of each.

### Migration order for CV review retention

```mermaid
flowchart LR
  M121[121 create student_cv_reviews] --> M122[122 expiry nullable]
  M122 --> Code[Deploy code that ignores expires_at]
  Code --> Verify[Verify My CVs]
  Verify --> M123[post-deploy/123 drop expires_at]
```

### Blank-fill (not grandfather flags)

New columns blank on old rows: one-time fill with values that keep today's behaviour. Do not invent a second status system. Migration 119 used a temporary fill (39 shared / 8 AWS rows).

## Status values

| Column | Values |
|--------|--------|
| `users.role` | `super_admin`, `college_admin`, `placement_committee`, `employer`, `student` |
| Application status | `applied`, `shortlisted`, `in_progress`, `on_hold`, `selected`, `rejected`, `withdrawn` |
| Offer status (normalised) | `pending`, `accepted`, `rejected`, `expired`, `revoked` (`offerStatusNormalize.js`) |
| Hiring result | Applied, Not Applied, Shortlist, Reject, Select, Decline, Withdraw (`hiringResult.js`) |
| `job_posting_visibility.college_status` | `pending` on insert; college approves |
| Student gender (124) | `male`, `female`, `other`, `prefer_not_to_say`, or NULL |
| `mail_queue.status` (133) | `pending`, `sending`, `sent`, `failed`, `unknown`, `cancelled`, `expired` |

Application outcomes that the status column cannot store are markers in `applications.notes` / `program_applications.notes` (`applicationOutcome.js`, 2026-12-23).

## Constraints

- **No migration table.** Status per database is recorded by hand here and in `db/migrations/README.md`.
- Apply with `node scripts/db_exec_sql_file.js <file>`.
- Destructive change = post-deploy step after the new code is verified.
- Code reading a new column must work while it is missing on the other database.
- Tenant scoping is done in SQL by the server-resolved tenant id.
- Do not run `supabase db push` against the shared database.

## Related domains

Auth, workflow-core, deployment.

## Inspect before modifying

`db/migrations/`, `src/lib/db.js`, and the route that reads the changed column.
