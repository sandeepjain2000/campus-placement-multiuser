# Domain: Push checklist

## Responsibility

Items that must ship with the next push or deploy.

## Central sources

| Topic | File |
|-------|------|
| Step-by-step AWS push process, AWS setup and every push since (latest AWS: `6410734` plus UI-only `20261223-ui`, 2026-12-23), Vercel deploy rules | `deployment.md` |
| AI opportunity search (env names, kill switch, limits, how to push Vercel env values) | `ai-opportunity-search.md` |
| CV review (AI Resume Strength Review): env names, limits, retention, release checklist | `resume-strength-review.md` |
| Current version on each host | `../STATUS.md` |
| Past push plans and logs | `../work/README.md` |

## Before the next Placement Hub push (AWS + Vercel)

Remind the owner of these before packing or running `deploy.bat`. Ask whether to include each one. Do not change them without a yes.

| Added | Item | Details |
|-------|------|---------|
| 2026-12-30 | Email retry queue for AWS (authorised) | Apply migration 133 before the swap, no backfill. Add a crontab entry for `/api/cron/mail-queue` using the existing `CRON_SECRET`. Optional `MAIL_QUEUE_WORKER` stays unset. Rotating `NEXTAUTH_SECRET` makes waiting emails unreadable |
| 2026-12-14 | Student edit form shows **Academic program \*** as required, but Department alone is enough | `../work/project-health/Known Gaps.md` → PH-UI-31 |
| 2026-12-23 | CSV import Academic Year now saves as `academicYearLabel`; default is 2026-27. Fixed locally | `../work/project-health/Known Gaps.md` → PH-FN-02 |
| 2026-12-23 | Student import requires only Name, Roll and Email. Optional columns are saved only when filled. Sections removed. Photo URL is optional and saved when filled. The iLEAD and K.R. College files were left as they were. Existing imported students were not rewritten | `../work/project-health/Known Gaps.md` → PH-FN-03 |
| 2026-12-23 | Permanent student deletion now removes stored files. Student data export includes CVs, documents and CV reviews. Help sync no longer overwrites hand-written help docs | `../work/project-health/Known Gaps.md` → PH-DATA-01, PH-DATA-02, PH-OPS-03 |
| 2026-12-14 | Job Tracker needs **migration 120** (`120_student_application_drafts.sql`) on AWS before or with the AWS code pack. Save draft fails until then. Present on the Supabase database used locally (and by Vercel per the env-sync plan); Vercel deployed 2026-12-14 | `.kiro/specs/job-tracker/tasks.md` 8.4 |
| 2026-12-14 | AI opportunity search: **Vercel done 2026-12-14** (privacy text approved, `DEEPSEEK_API_KEY` pushed with `push-vercel-env.ps1`, deployed with `deploy.bat`). **AWS still to do:** add `DEEPSEEK_API_KEY` to the server env with the code pack; without it AWS is keyword-only | `ai-opportunity-search.md` |
| 2026-12-16 | CV review retention (no expiry, no clean-up job). **Shared database + Vercel done: 122 applied and deployed 2026-12-16, 123 applied 2026-12-18.** Rule: **migration 122 before the deploy, post-deploy 123 only after the new code is verified.** Dropping the column first breaks My CVs on the old code. AWS: 121 → 122 before its code pack, 123 after it is verified | `resume-strength-review.md` → Stored review retention; Known Gaps PH-OPS-02 |
| 2026-12-22 | Semester-rollover cron: GET handler fixed locally (PH-OPS-01). Vercel has `CRON_SECRET`. Read-only AWS check 2026-12-30: `CRON_SECRET` is already set. Confirm the crontab still sends it with the next AWS pack | Known Gaps PH-OPS-01 |
| 2026-12-22 | Help Chat corpus: deactivate the developer help rows on AWS (done on the shared database 2026-12-16) | Known Gaps PH-SEC-03 |
| 2026-12-22 | Developer notes password: AWS env still needs the one-file rule change (Vercel done) | Known Gaps PH-SEC-01 |
| 2026-12-22 | Suggest Skills rebuilt (keyword + optional DeepSeek, Skill Dictionary in super admin settings). Deploy status not recorded. AI part needs `SKILL_SUGGEST_AI_APPROVED_NOTICE` = `skills-v1-2026-12-16` on each host once approved | Known Gaps PH-SEC-02; `src/lib/skillSuggest/README.md` |
| 2026-12-22 | Migration **124** (student gender, CHECK constraint): **applied on the shared database** (CHECK present; stored values `male` / `female` / null as of 2026-12-24). AWS still needs 124 after its code pack writes canonical values | `db/migrations/124_student_gender_canonical.sql` header |
| 2026-12-24 | Certifications Entry: **migration 125 applied** to the shared database and **Vercel deployed** 2026-12-24, including the later search combobox, form-control font inherit fix, and working-tree redeploy. AWS still needs 125 before or with its code pack. A normal app rollback must leave `student_certifications` in place | `db/migrations/125_student_certifications.sql` |
| 2026-12-24 | Job Search Preferences: **migration 126 applied** to the shared database and **Vercel deployed** 2026-12-24. AWS still needs 126 before or with its code pack. A normal app rollback must leave those columns and existing `preferred_locations` arrays, including comma-containing values. No blank-fill | `db/migrations/126_student_job_search_preferences.sql` |
| 2026-12-26 | Not interested: **migration 127 applied** to the shared database and **Vercel deployed** (`dpl_3fSeemNz6T4GCV6wYV7Txh7U1QXw`, later working-tree redeploy `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6`). AWS still needs 127 before or with its code pack. A normal app rollback must leave `student_opportunity_exclusions`. No blank-fill | `db/migrations/127_student_opportunity_exclusions.sql` |
| 2026-12-26 | Willingness to travel: **migration 128 applied** to the shared database 2026-12-26. Column nullable, no default, existing 14 rows `NULL`. No blank-fill. A normal app rollback must leave `willing_to_travel`. AWS still needs 128 with its code pack | `db/migrations/128_student_willing_to_travel.sql` |
| 2026-12-26 | Extended job preferences: **migration 129 applied** to the shared database 2026-12-26. Column nullable `TEXT[]`, no default, existing 14 rows `NULL`. No blank-fill. A normal app rollback must leave `preferred_job_types`. AWS still needs 129 with its code pack | `db/migrations/129_student_preferred_job_types.sql` |
| 2026-12-29 | External BIZATHON automation removed. **Done 2026-12-29** on Vercel (`dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D`) and GitHub `main`, including the deletion of `src/app/api/integrations/college-onboarding/registrations/route.js`. Keep it out of the next AWS pack. No migration. Do not set `COLLEGE_ONBOARDING_API_TOKEN` or `BIZATHON_MONITORING_TOKEN` | `domains/deployment.md` |
| 2026-12-29 | Bulk College Registration: **migration 130 applied** to the shared database and **Vercel deployed** (`dpl_4D4mNj5kJxAw2t6J2MqgtnPzBoSz`). Pushed to GitHub `main` the same day. AWS needs 119 confirmed, then 130 before the code. No blank-fill, no new env name. The build must reach `cdn.sheetjs.com`. Rollback leaves the tables | `db/migrations/130_bulk_college_registration.sql` |
| 2026-12-30 | Bulk College Registration follow-up: **migrations 131 and 132 applied** to the shared database and **Vercel deployed** (`dpl_E5ghjcwAQdy2yRNHqLkPz3YqqyD2`). Pushed to GitHub `main` the same day. AWS needs 130, then 131, then 132 before the matching code. Without 131 or 132 the page reports unavailable. No blank-fill. Rollback leaves the column, CHECK value and holds table | `db/migrations/131_bulk_college_registration_links.sql`, `db/migrations/132_bulk_college_mail_holds.sql` |
| 2026-12-30 | Bulk College Registration accepts one password for several colleges in a file. On Vercel (`dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5`) and GitHub `main`. No migration or env name. AWS gets it with the bulk release | `src/lib/bulkCollegeRegistration/validate.js`, `credentials.js`, `statuses.js`, `export.js` |
| 2026-12-30 | Bulk-only AWS release is planned but not approved. It includes the PH-SEC-03 Help Chat fix (10 rows plus code). `SMTP_DAILY_SEND_LIMIT` is unset on AWS (30 a day, at most 20 for bulk); 99 emails were skipped on 2026-12-29. Ask the owner for a value. **Resend verification email** reports success even when the limit skipped the email. The public AWS `/register` page still shows the shared demo password; the owner decides whether to remove it with this release (D8). Regenerate `~/ph-db/ph-tables.txt` before the next dump | `../work/2026-12-30-aws-bulk-registration-only/`; Known Gaps PH-OPS-07, PH-OPS-08, PH-SEC-09 |
| 2026-12-30 | Isolated test Super Admin `admin@example.test` must **not** be created on the shared Vercel database or on AWS. Isolated local checks only | `domains/testing.md` |
| 2026-12-26 | PH-FN-23 assessment CSV / online eligibility: **on Vercel** after `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6`. No migration. AWS still needs the code pack | Known Gaps PH-FN-23 |
| 2026-12-22 | Working-tree fixes now on Vercel after `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`; AWS still pending: PH-UI-11, 13–18, 21, 24, 26, 30–33, PH-FN-04, PH-FN-05, PH-OPS-01 | Known Gaps |
| 2026-12-23 | `SANDBOX_DEFAULT_PASSWORD` must be set on each host before the working-tree code is deployed. College add-student and bulk upload refuse new students without it. Read-only AWS check 2026-12-23: live AWS code still hardcodes the starting password, and AWS `.env` does not have `SANDBOX_DEFAULT_PASSWORD`. AWS does not need it until the next AWS pack | Known Gaps PH-OPS-05 |
| 2026-12-23 | Semester-rollover cron now requires `CRON_SECRET` in every environment. Confirm `CRON_SECRET` is set before deploying | Known Gaps PH-OPS-06 |
| 2026-12-23 | Application outcomes and alumni access are on Vercel production and need no migration. Pushed to GitHub `main` in split commits with an owner-approved force-push of the cleaned history. Vercel env now has `RESUME_REVIEW_AI_APPROVED_NOTICE=cvreview-v5-2026-12-23,cvreview-v4-2026-12-16,cvreview-v3-2026-12-16`, `SKILL_SUGGEST_AI_APPROVED_NOTICE=skills-v2-2026-12-23,skills-v1-2026-12-16` and `CRON_SECRET`. AWS still needs those notice versions before its next pack | Known Gaps PH-FN-06 to PH-FN-10; `resume-strength-review.md` |
| 2026-12-23 | Help Chat limits, retired migration 062, guarded migrations 121/122, and migration 123 in `post-deploy/` are fixed locally. AWS still needs 121 → 122 → code → `post-deploy/123` | Known Gaps PH-SEC-06, PH-SEC-07, PH-OPS-04, PH-UI-34 |
| 2026-12-24 | Retained college setup code (registration locks, setup-pending guards, completion form, PH-UI-35) is on Vercel since `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF` and not on AWS. No migration or env name. Do not deploy the superseded pack `aws deploy/push-2026-12-24-college-onboarding/` | `domains/auth.md`; Known Gaps PH-UI-35 |

Remove a row once it ships or the owner drops it.

Commands with Ctrl+H placeholders live in `PlacementHub_AWS_First_Time_Setup_Guide.docx` at the repo root. This folder records the decisions and the server check. It does not replace the guide.
