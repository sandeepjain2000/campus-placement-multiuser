# Schema difference register

Live comparison 2026-12-30: AWS RDS vs shared Supabase. Migration filenames were **not** trusted alone.

## Already aligned (through 119)

**Verified on AWS:** `project_attachments`, `menu_highlight_config`, `users.registration_approved_at`, trigger `trg_users_registration_approved_at`, trigger `trg_job_postings_sync_is_visible`. Placement Hub table set otherwise matches the shared database except for the objects below.

## Missing on AWS — must add

| ID | Object | AWS now | Target | Migration | Order | Existing AWS data | Backfill | Failure cases | Compatibility | Verify |
|----|--------|---------|--------|-----------|-------|-------------------|----------|---------------|---------------|--------|
| SCH-120 | `student_application_drafts` + indexes | Absent | Table present | `120_student_application_drafts.sql` | Before Job Tracker code | No drafts exist | None | `uuid_generate_v4()` fails on AWS; rewrite to `gen_random_uuid()` | Old AWS code ignores the table | `to_regclass` + index list |
| SCH-121 | `student_cv_reviews` | Absent | Table present, **with** `expires_at` first | `121_student_cv_reviews.sql` | Before 122 | No review rows | None | Creating the table without `expires_at` then running old-style 122/123 is unnecessary if AWS starts from 121 | Current target code ignores `expires_at` | Table + PK |
| SCH-122 | `student_cv_reviews.expires_at` nullable | N/A | Nullable | `122_cv_reviews_expiry_nullable.sql` | After 121, before code | None | None | Skip if column already gone | Old CV code still writes expiry | `is_nullable = YES` |
| SCH-123 | Drop `expires_at` | N/A | Column absent | `post-deploy/123_drop_cv_reviews_expires_at.sql` | **After** new code is verified | None | None | Dropping while old code is live breaks My CVs | Irreversible without restore | Column absent |
| SCH-124 | Canonical gender + CHECK | `Male`/`Female`/`male`/`female`; no CHECK | `male`/`female`/`other`/`prefer_not_to_say` or NULL + CHECK | `124_student_gender_canonical.sql` | **After** code that writes canonical values | 26 profiles; 23 need rewrite; 0 unrecognised; 0 blank | BF-124 | CHECK before rewrite fails; old forms writing `Male` fail after CHECK | Old code can read canonical values | Grouped gender counts + CHECK present |
| SCH-125 | `student_certifications` | Absent | Table + CHECKs | `125_student_certifications.sql` | Before certifications code | None | None | UUID rewrite required | Old code ignores table | Table + CHECKs |
| SCH-126 | `preferred_job_titles`, `preferred_work_modes` | Absent | Nullable `TEXT[]` | `126_student_job_search_preferences.sql` | Before preference writes | 26 profiles | None. NULL = no preference | Adding NOT NULL would invent data | Old code ignores columns | Column list |
| SCH-127 | `student_opportunity_exclusions` | Absent | Table | `127_student_opportunity_exclusions.sql` | Before Not interested code | None | None | UUID rewrite required | Old code ignores table | Table + unique indexes |
| SCH-128 | `willing_to_travel` | Absent | Nullable boolean, no default | `128_student_willing_to_travel.sql` | Before travel writes | 26 profiles | None. NULL = Not specified | Defaulting true would invent a preference | hasColumn fallback exists | Column nullable, all NULL |
| SCH-129 | `preferred_job_types` | Absent | Nullable `TEXT[]` | `129_student_preferred_job_types.sql` | Before job-type writes | 26 profiles | None | Same as 128 | hasColumn fallback exists | Column nullable, all NULL |
| SCH-130 | Bulk registration tables | Absent | Two tables | `130_bulk_college_registration.sql` | After 119, before bulk code | None | None | Needs 119 | Old code ignores tables | `to_regclass` |
| SCH-131 | `linked_record_id` + status `linked` | Absent | Column + CHECK | `131_bulk_college_registration_links.sql` | After 130 | None | None | Applying 131 before 130 fails | Old bulk code ignores column | Column + CHECK |
| SCH-132 | `college_registration_mail_holds` | Absent | Table | `132_bulk_college_mail_holds.sql` | After 131 | None | None | Missing table makes bulk page unavailable | Old code ignores table | Table + CHECK |

## Present on AWS, absent on shared

| ID | Object | Notes |
|----|--------|-------|
| SCH-061-AWS | `login_support_messages` | **Verified** on AWS, 1 row. Shared database lacks the table. Target code still inserts and treats a missing table as a warning. **Keep the AWS table.** Do not drop it to “match” shared. |

## Drift that is not a product change

| ID | Difference | Action |
|----|------------|--------|
| SCH-UUID | AWS defaults `gen_random_uuid()`; shared uses `uuid_generate_v4()` | Keep AWS defaults. Rewrite new migration files on the server copy |
| SCH-PG | PostgreSQL 18.3 vs 17.6 | Rehearse on PostgreSQL 18 if possible. Do not assume Supabase 17 is identical |
| SCH-CHECK-DEPARSE | CHECK text formatting differs | No change. Values match |
| SCH-EXT | Shared has `uuid-ossp`, `supabase_vault`, `pg_stat_statements` | Do not install Supabase extensions on RDS |

## Objects inspected with no AWS/target product gap

Primary keys, foreign keys, unique indexes and status CHECKs on the pre-120 Placement Hub tables matched in meaning. No Placement Hub views, materialized views, enums or sequences were found. Tenant isolation remains application SQL, not RLS.

## Migration history vs actual schema

There is still **no migration table**. Status was confirmed by live `to_regclass` / `information_schema` checks. AWS migration files on disk stop at `119_registration_approved_at.sql`. Shared database has 120–132 objects present.

## Partial application

No evidence that 120–132 were partly applied on AWS. All marker tables and columns for those migrations were absent.
