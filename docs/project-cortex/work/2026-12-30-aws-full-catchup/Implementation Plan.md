# AWS full catch-up: plan (2026-12-30, updated for the email retry queue)

Status: **draft, waiting for owner approval.** Nothing in this plan has been built, committed, pushed or applied.

**Update (2026-12-30, after the email retry queue release):** AWS now runs `20261230-mail-queue` with migration 133 and a 5-minute crontab entry. GitHub `main` is `7615144`. Section 2 and the phases below were corrected to match. The queue Gmail check passed (4 of 4 emails received once, in priority order, no test bounce), so the queue needs no fix and is not part of this release.

This plan covers what is still on Vercel and locally after the AWS releases `20261230-bulk-registration` and `20261230-mail-queue` ([`../2026-12-30-aws-bulk-registration-only/`](../2026-12-30-aws-bulk-registration-only/Implementation%20Plan.md)). Background detail stays in [`../2026-12-30-aws-migration-assessment/`](../2026-12-30-aws-migration-assessment/README.md), which was left unchanged. Where the two differ, this file is newer.

## 1. Summary

| Question | Answer |
|---|---|
| What ships | Everything left: the code Vercel runs now. GitHub `main` is `c0397f2` (2026-12-30 evening), which has everything except the Bulk College Registration contact change, which is live on AWS and Vercel but not yet committed (see section 11). One release |
| Size | Compared again 2026-12-30 (last review), excluding 158 test files: 150 files not on AWS, 171 changed source files, 10 changed script, comment and seed files, 3 files removed (`extractResumeText.js`, `helpFaqOpenai.js`, `suggestSkillsFromResumeOpenai.js`). Earlier count: 139 new, 167 changed, 3 removed. 4 new pages and 22 new APIs |
| Schema | Migrations 120–129. Eight before the code swap, two after it. Tables go from 94 to 98 |
| Backfill | One: 23 student gender values are rewritten by migration 124 itself. Nothing else |
| Required setting | `SANDBOX_DEFAULT_PASSWORD`. Without it colleges cannot add or import students |
| AI | Recommended off for this release. Search, Suggest Skills and Help Chat work without it |
| Packages, Nginx, cron, S3, DNS | No new packages. No Nginx, cron or bucket change. Namecheap stays unchanged: `app.placementhub.online` already has its A record. If a later release adds a public hostname, follow `Namecheap_DNS_A_Record_General_Steps.md` before Nginx and HTTPS |
| Downtime | One restart of `placementhub`, a few seconds. No write pause |
| Rollback | Simple until migration 124. After 124, drop its constraint first |

Evidence: **Compared** = live AWS pack compared file by file with the local tree for this plan. **Source** = current code or migration files. **Recorded** = read-only AWS checks made earlier on 2026-12-30; AWS was not queried again for this draft.

## 2. Confirmed current state

| Item | State | Evidence |
|---|---|---|
| AWS code | `20261230-contact-name` (2026-12-30 evening) = `20261230-colleges-paging` + the contact column change (3 files). Before that `20261230-mail-queue`: the `20261230-bulk-registration` tree (`6410734` + three UI fixes + Bulk College Registration, simpler student import, Help Chat fix) plus the email retry queue from `7615144`. Crontab runs `/api/cron/mail-queue` every 5 minutes | Recorded |
| Vercel and GitHub | Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17`, GitHub `main` `7615144` | Recorded |
| Local only | Import fixes PH-FN-31, 32, 33 (4 files: `bulk-upload/route.js`, `collegeStudentsCsv.js`, its test and a README line), uncommitted. Already live on AWS, missing on GitHub and Vercel. The AWS copy of `collegeStudentsCsv.js` differs only by the AWS-only gender label workaround, which migration 124 and the new code replace | Compared 2026-12-30 |
| AWS schema | 119 + 130–133; 120–129 pending. 94 Placement Hub tables (`~/ph-db/ph-tables.txt`). PostgreSQL 18.3, no `uuid-ossp` | Recorded |
| Accounts | 97 users: 66 college admins (10 active, 54 unverified), 26 students (1 alumni), 3 employers, 1 committee user, 1 Super Admin | Recorded |
| Activity | 1 job posting, 0 drives, 0 drive applications, 1 program application, 0 offers, 1 CV | Recorded |
| Host | 1.9 GB RAM, 4 GB swap, 10 GB free. Rollbacks `~/placementhub-old-20261230-0907` (the bulk-registration tree) and `~/placementhub-old-20261230-0816` | Recorded |
| Sign-in | `src/lib/auth.js` is identical on both sides | Compared |
| Rehearsed so far | 120–129 applied after 130–132 on a local PostgreSQL 17.12 copy (133 did not exist then and has no link to 120–129; re-run the order 120–133 in Phase 2) of the AWS structure. The new code has not been run there | Recorded |

## 3. What remains to deploy

### Features

| Feature | Who sees it | Needs |
|---|---|---|
| **Job Tracker** and saved application drafts | Students, alumni | 120 |
| **CV review** on My CVs, plus a CV review tab in Platform Settings | Students, Super Admin | 121, 122, 123. Off until a Super Admin turns it on |
| **Replace CV** on My CVs | Students | Code only. Works even with CV review off |
| **Certifications** on My Profile, visible to colleges and employers, plus a catalogue in Platform Settings | Students, colleges, employers, Super Admin | 125 |
| **Job preferences**: job titles, work modes, willingness to travel, job types. Profile sections save one at a time | Students, colleges | 126, 128, 129 |
| **Not interested**, with undo and a hidden list | Students, alumni | 127 |
| **Opportunity search** | Students, alumni | Code only. Keyword search without `DEEPSEEK_API_KEY` |
| **Suggest Skills** rebuilt, reads PDF CVs, plus a Skill Dictionary in Platform Settings | Students, Super Admin | Code only. Keyword matching without AI |
| **Skill Insights** and college **Skill Demand** | Students, colleges | Code only |
| Student and company events on college **Reports** | Colleges | Code only |

### Fixes

| Area | Change | Ref |
|---|---|---|
| Eligibility | A posting's batch year is matched to the student's graduation year. Today AWS uses the admission year, which blocks most students | PH-FN-04 |
| Eligibility | Browser and server use the same eligibility group | PH-FN-09 |
| Outcomes | "Declined by the employer" and "Withdrawn by the employer"; students can apply again after an employer withdrawal | PH-FN-06 |
| Outcomes | Declined, expired or revoked offers close the application | PH-FN-07 |
| Outcomes | Apply again uses the newly chosen CV; withdrawal notes and Job Tracker edge cases fixed | PH-FN-10, 26, 27 |
| Alumni | Alumni see only alumni-job records; campus pages are closed to them. Job salary shown per year | PH-FN-08 |
| Assessments | CSV upload and online update refuse students who could not apply | PH-FN-23 |
| CVs | A quick upload no longer replaces the default CV | PH-FN-05 |
| Clarifications | An employer without a chosen campus gets their first approved campus | — |
| Data | Permanent student deletion removes stored files; data export includes CVs, documents and reviews | PH-DATA-01, 02 |
| Help Chat | 500-character limit and rate limits; newer help text | PH-SEC-07, PH-OPS-03 |
| Security | Developer notes and starting passwords come from settings; tokens hidden in error logs; stricter cron check | PH-SEC-01, PH-OPS-01, 05, 06 |
| Screens | Blank badges fixed (about 40 screens), phone top bar, layout fixes, no email vendor name | PH-UI-11, 13–18, 21, 23, 24, 26, 30–34 |
| College setup | `/register/complete` and guards for accounts awaiting setup. Dormant: nothing creates such accounts now and AWS has none | PH-UI-35 |

### Already live on AWS, must be kept

Bulk College Registration, registration locks, the simpler student import with PH-FN-31 to 34, the Help Chat fix, removal of the demo password text, the disabled migration 062 and the three 2026-12-23 UI fixes. The main code contains all of these. The two AWS-only workarounds (gender stored as a label, password kept in code) are replaced by migration 124 and `SANDBOX_DEFAULT_PASSWORD`.

### Out of scope

- Copying any Vercel data or accounts.
- Fixing open bugs that exist on both hosts, including PH-SEC-04 (file links), PH-OPS-07 (skipped emails reported as sent), PH-FN-11 to 21, PH-UI-36 and PH-SEC-08.
- Raising the email limit of 30 and resending the 33 verification emails AWS missed on 2026-12-29 (see `../2026-12-30-email-retry-queue/Reconciliation Report.md`; reported, not resent). The retry queue already protects new emails.

## 4. Schema and backfill

| Order | File | Change | When |
|---|---|---|---|
| 1 | `120_student_application_drafts.sql` | New table. UUID rewrite | Before swap |
| 2 | `121_student_cv_reviews.sql` | New table | Before swap |
| 3 | `122_cv_reviews_expiry_nullable.sql` | Makes `expires_at` optional | Before swap |
| 4 | `125_student_certifications.sql` | New table. UUID rewrite | Before swap |
| 5 | `126_student_job_search_preferences.sql` | Two optional columns | Before swap |
| 6 | `127_student_opportunity_exclusions.sql` | New table. UUID rewrite | Before swap |
| 7 | `128_student_willing_to_travel.sql` | One optional column | Before swap |
| 8 | `129_student_preferred_job_types.sql` | One optional column | Before swap |
| 9 | `post-deploy/123_drop_cv_reviews_expires_at.sql` | Drops the unused column | **Not in this release** (D1, review 2026-12-30). Nothing reads the column after 122 |
| 10 | `124_student_gender_canonical.sql` | Rewrites gender and adds a CHECK | After swap and checks |

UUID rewrite: in the server copy, replace `uuid_generate_v4()` with `gen_random_uuid()`.

**Backfill: gender only.** 23 of 26 rows (14 `Female`, 9 `Male`) become `female` and `male`. Screens still show Female and Male. Migration 124 does the rewrite and adds the constraint in one transaction, and stops without changes if it meets an unknown value. The import live on AWS today still writes `Male` and `Female`, so the count may grow; recount just before running.

**No fill needed:**

- The four new tables start empty.
- The four preference columns stay NULL, which means "not specified".
- Missing settings for CV review, Suggest Skills, the Skill Dictionary and the certification catalogue use built-in defaults.
- No AWS application has old decline or withdrawal notes, and there are no offers to reconcile.
- All 26 students had a graduation year, which the eligibility fix reads.
- Accounts, passwords, verification and approval are untouched. The 54 unverified colleges stay as they are.
- Keep the AWS-only table `login_support_messages`.

## 5. Configuration

| Name | AWS now | Plan |
|---|---|---|
| `SANDBOX_DEFAULT_PASSWORD` | Unset | **Add before the swap.** Applies to new students only |
| `DEVELOPER_NOTES_PASSWORD` | Unset | Optional. Without it `/developer` and `/data-entry` stay locked (C4) |
| `DEEPSEEK_API_KEY` | Unset | Leave unset (C2) |
| `RESUME_REVIEW_AI_APPROVED_NOTICE`, `SKILL_SUGGEST_AI_APPROVED_NOTICE` | Unset | Leave unset (C2) |
| `CRON_SECRET` | Set | Keep |
| `SMTP_DAILY_SEND_LIMIT` | Unset (30 a day) | Keep as found |
| `NEXT_PUBLIC_DEMO_LOGIN_PASSWORD`, `RESUME_REVIEW_LOCAL_TEST_OVERRIDE`, `OUTBOUND_EMAIL_OVERRIDE`, `COLLEGE_ONBOARDING_API_TOKEN`, `BIZATHON_MONITORING_TOKEN` | Unset | Keep unset |

Values are added only to the staged copy of the live `.env`. No existing key is changed or removed.

## 6. Phases

### Phase 0: decisions and a fresh check

- **Scope:** owner answers section 9. Re-check AWS read-only and turn this draft into the final plan.
- **Modules / API / DB / frontend:** none changed.
- **Verification:** counts from section 2; gender values; no bulk record in `processing`; no `mail_queue` row `pending` or `sending` (or note them); the cron wrapper sends the secret and `~/placementhub-mail-queue-cron.log` shows no failed runs; table count is 94; disk. Also count students missing Branch, phone or CGPA. Review additions (2026-12-30, see `Test Ledger and Release Order.md` section 6): (B1) read the batch year of the one posting and compare it with the students' graduation years, because the new code matches the graduation year, not the admission year; if it is wrong, correct that one value with owner approval; (B2) count students with no graduation year, who can no longer apply; (B3) confirm `tenants.short_code` exists on AWS in the schema compare (no repo migration defines it); (D3) check S3 bucket versioning and the delete permission, because permanent student deletion now removes that student's stored files.
- **Order:** first.
- **Risk:** AWS data may have moved since the recorded checks.

### Phase 1: commit and package

- **Scope:** with approval, commit PH-FN-31 to 33, push to GitHub and deploy to Vercel with `deploy.bat`. Then build the AWS pack with `git archive` from that commit into workspace `aws deploy/push-<date>-full-catchup/`.
- **Modules:** whole app. **API:** 22 new endpoints; existing ones gain fields. **DB:** the ten files in section 4. **Frontend:** 4 new pages and the screens in section 3.
- **Backward compatibility:** `preferredLocations` on the student profile API changes from text to a list. The screens that read it ship together.
- **Verification:** Vercel smoke check. The pack contains the import fixes and the 2026-12-23 UI fixes, and has no `.env*`, `data/cursor_prompts.sqlite`, `integrations/college-onboarding` or stray backup files. Save the file list and sha256.
- **Order:** GitHub and Vercel before AWS.
- **Risk:** packing a commit that lacks the contact column change would undo it on AWS (section 11, M1). Packing `7615144` as it is would undo the import fixes on AWS. Packing `9f08475` or older would also remove the email queue.

### Phase 2: local rehearsal

- **Scope:** run the pack on a throwaway local database with the AWS table structure, synthetic accounts, captured mail and stand-in file storage.
- **Modules:** whole pack. **DB:** local only, never AWS or the shared database.
- **Verification:**
  1. Jest suites for the changed areas and a production build.
  2. Current AWS code still works after the eight additive migrations.
  3. New code before 124: existing students with `Male` / `Female` open and save.
  4. Browser run as each role: every feature in section 3, the eligibility fix, outcomes, alumni limits, and a few screens at phone width.
  5. Regression: sign-in, public sign-up, verify, approve, bulk registration, student import, saving a profile with no salary.
  6. Apply 123 and 124, then repeat profile, college edit and import saves.
  7. Rollback before 124, and after 124 with the constraint dropped.
  8. Help sync dry run, if C7 is approved.
- **Order:** after Phase 1. **Stop for approval before touching AWS.**
- **Risk:** synthetic data can miss odd values in real records. Phase 0 counts reduce that.

### Phase 3: stage and build on EC2

- **Scope:** upload, extract to `~/placementhub-new`, copy the live `.env`, add approved names, build detached. Adapt the scripts from `push-2026-12-30-mail-queue` (newer; it guards the crontab). Do not reuse its `rollback.sh`, which removes the crontab entry. The queue entry must stay in place through the swap.
- **API / DB / frontend:** none live.
- **Backward compatibility:** the live app keeps serving.
- **Verification:** at least 5 GB free (AWS had 3.0 GB free on 2026-12-30; free space first, section 11 M3); checksum matches; `BLOCK2_OK`; the 26 new routes and `/api/cron/mail-queue` are in the build; the staged `.env` still has `CRON_SECRET`; `extractChild.mjs` and the Linux canvas package are present. Read one synthetic PDF and DOCX with the extractor.
- **Order:** before any schema change.
- **Risk:** build memory. The new config uses the lighter SWC build. A failed build leaves live untouched.

### Phase 4: back up and add schema

- **Scope:** fresh table list (expect 94; the old script asserts 91 and would abort), Placement Hub-only dump, `.env` backup, then migrations 1–8. Restore the dump into a scratch database and compare row counts with the live tables before going on (D2, review 2026-12-30).
- **DB:** each file in its own transaction with `ON_ERROR_STOP` and a 5-second lock timeout.
- **Backward compatibility:** the live code ignores everything added here, so no write pause.
- **Verification:** 98 tables; new tables empty; new columns all NULL; user counts and InternSafar tables unchanged; `/login` 200.
- **Order:** after a good build, before the swap.
- **Risk:** the saved backup list is stale (PH-OPS-08). Always regenerate it.

### Phase 5: swap and check

- **DNS:** leave Namecheap unchanged. This release does not add a hostname. If a later release adds one, add that A record with `Namecheap_DNS_A_Record_General_Steps.md` before Nginx and HTTPS.
- **Scope:** confirm no bulk run is active, swap folders, restart only `placementhub`.
- **Verification, signed out:** `/login` and `/register/complete` 200; new pages redirect to `/login`; the other new APIs refuse access (401); `/api/registration/complete` with a bad token 400; cron without a secret 401 (`/api/cron/mail-queue` and the other cron routes); Help Chat shows no developer content; PM2 stable; InternSafar PID unchanged. Within 10 minutes after the swap, the crontab entry still exists and the mail queue log shows a successful run.
- **Verification, signed in (owner's team):** open Job Tracker, My Profile, My CVs, Skill Insights, college Students, Skill Demand, Reports, the employer dashboard, the three new Platform Settings tabs, and the pending colleges list.
- **Backward compatibility:** sessions and passwords carry over.
- **Order:** after Phase 4.
- **Risk:** do not apply, import or register on production as a test.

### Phase 6: finish the database

- **Scope:** leave 123 out of this release (D1, review 2026-12-30). After the owner's checks pass, recount gender and apply 124. Optionally refresh the help library and turn on CV review without AI.
- **DB:** 123 and 124, each in one transaction. Help sync with `--no-embed`, run on the server.
- **Backward compatibility:** 123 is harmless here because AWS never ran code that used that column. 124 limits rollback (section 8).
- **Verification:** `expires_at` gone; only lowercase gender values; constraint present; one profile save and one college edit still work; 0 active developer help rows.
- **Order:** 124 last, once the owner is satisfied with the release.
- **Risk:** an unknown gender value stops 124 safely.

### Phase 7: clean up and record

- Remove the uploaded files and empty staging folder. With approval, delete older rollback folders and keep the newest.
- Update `domains/deployment.md`, `domains/push-checklist.md`, `domains/database.md`, `STATUS.md`, `PROJECT_INDEX.md`, `DECISIONS.md`, Known Gaps, `db/migrations/README.md` and this folder's log. Rebuild the zip.

### Later, optional: AI

Only with a separate owner decision. Adding `DEEPSEEK_API_KEY` turns on AI search and AI Help Chat at once; `AI_SEARCH_ENABLED=false` and `HELP_CHAT_AI_ENABLED=false` hold them back. CV review and Suggest Skills also need their notice approved (`cvreview-v5-2026-12-23`, `skills-v2-2026-12-23`), in settings or by a Super Admin on screen. Set `RESUME_REVIEW_AI_ENABLED=false` and `SKILL_SUGGEST_AI_ENABLED=false` to keep real CVs away from AI even if a notice is approved on screen.

## 7. Risks

| Risk | Handling |
|---|---|
| Starting password missing: Add Student and every import fail | Check the name is present before the swap |
| Packing without the local import fixes | Commit first (Phase 1) |
| Code live before schema | Build, then schema, then swap |
| 124 too early, or plain rollback after it | Apply last; follow section 8 |
| Many new screens look empty. AWS has 1 posting and 1 CV. Search, Not interested and Skill Insights need a complete profile and a CV, and Skill Insights needs 10 postings | Expected. Tell the team before checking |
| Students imported with only three fields cannot browse until the college adds Department and CGPA and the student adds a phone number and CV | Existing rule. Count affected students in Phase 0 |
| Help Chat shows a notice that questions may go to DeepSeek, even with AI off | Accept, or hide it with a small separate change |
| CV reading uses up to 2 extra processes of about 512 MB each on a 1.9 GB server | Consider `RESUME_REVIEW_EXTRACT_MAX_WORKERS=1` |
| Employer clarifications now open for employers without a chosen campus, which makes PH-FN-19 reachable | Low with 3 employers. Fix separately |
| Offer and application pages now write corrections while loading | No offers on AWS today |
| Restart during a bulk run | Check for `processing` records first |
| Whole-database restore or InternSafar restart | Placement Hub-only dump; restart only `placementhub` |

## 8. Rollback

- **Before the swap:** remove staging. Leave any added schema.
- **Email queue:** the previous folder is the 20261230-mail-queue tree, so a rollback keeps the queue code. Do not run the queue release's 
ollback.sh, because it removes the crontab entry. Added tables and queued rows stay.
- **After the swap, before 124:** restore the previous folder. Added tables and columns stay, with anything users saved in them.
- **After 124:** first run `ALTER TABLE student_profiles DROP CONSTRAINT IF EXISTS student_profiles_gender_check;`, then restore the folder. The lowercase values can stay; the old screens already display them. No dump restore is needed. Rehearse this in Phase 2.
- **After 123:** no extra step.
- **Help sync:** the refreshed rows can stay. The old code reads the same table.
- **Settings:** the restored folder has the old `.env`. Students created meanwhile keep the password they were given.
- **Dump restore:** only for proven data damage, Placement Hub tables only.

## 9. Decisions for the owner

| ID | Decision | Recommendation |
|---|---|---|
| C1 | Ship everything left in one release? | Yes. The features share files, so splitting means more hand patching |
| C2 | Turn on AI now? | No. It was enabled on Vercel for testing, and real student CVs need separate approval |
| C3 | Which starting password for new students? (deferred earlier) | A new value. The old one was shown publicly. Existing students are unaffected |
| C4 | Set `DEVELOPER_NOTES_PASSWORD`? | Leave unset unless the team uses `/developer` or `/data-entry` on AWS |
| C5 | Apply the gender migration 124? | Yes, after the signed-in checks |
| C6 | Turn on CV review without AI? | Yes, after Phase 6. Nothing leaves Placement Hub |
| C7 | Refresh the Help Chat library on AWS (28 older articles)? | Yes, after a rehearsal |
| C8 | Clear placeholder values on the 15 iLEAD and K.R. College students? (deferred earlier) | Keep separate from this release |
| C9 | Commit the three import fixes and deploy them to GitHub and Vercel first? | Yes |
| C10 | Rehearse on synthetic data or a copy of real AWS data? | Synthetic data plus fresh counts, so real personal data stays on the server |
| C11 | Who does the signed-in checks? | The owner's team, as before |
| C12 | Delete the older rollback folders afterwards? | Yes, keep the newest |

## 10. Assumptions and unverified items

- AWS counts come from earlier on 2026-12-30.
- The full new code has not run against the AWS structure, and the migrations have not run on PostgreSQL 18.
- Not counted: students missing Branch, phone or expected salary, and the batch year on the one posting.
- The queue cron wrapper worked at its release; re-check it after the swap. RDS automated backups and S3 list and delete permissions are unverified. A failed file cleanup is logged and does not block deletion.
- Dropping only the constraint as the rollback for 124 is a proposal until Phase 2 proves it.
- Several Known Gaps entries still say "fixed locally". Those fixes are in `9f08475` and on Vercel; `7615144` adds the queue notes.

## 11. Last review additions (2026-12-30, evening)

Read-only review of AWS against GitHub `c0397f2`: every `src`, `db`, `public` and `package.json` file hashed on both sides (1,593 files; 492 differ, of which 158 are test files that are not deployed). Nothing was changed on AWS or GitHub.

| # | Missing item | What to do |
|---|---|---|
| M1 | **The contact column change is on AWS and Vercel but not in git.** `names.js`, `validate.js` and `parse.js` under `src/lib/bulkCollegeRegistration/` are newer on AWS than on GitHub. A pack built from `c0397f2` would silently put the old contact rules back | Commit the change before Phase 1. In Phase 1 check the three file hashes against `aws deploy/push-2026-12-30-contact-name/new.sums`. In Phase 5 check that the built code contains the contact change (the same marker check as `block4-verify.sh` of that pack) |
| M2 | Features and fixes added since this plan was written are not in section 3: **Manage Employers paging** (`api/admin/employers`, `admin/employers/page.js`, new `src/lib/adminListPaging.js`; `adminCollegesList.js` now builds on it, so they ship together), the **error logs column layout**, and the Audit Reports college filter that lists every college (already on AWS in the colleges paging pack; the final `adminCollegesList.js` is newer) | Treat as part of the single release. No schema, backfill or setting. Test status: `Test Ledger and Release Order.md` |
| M3 | **Disk space blocks Phase 3.** AWS has 3.0 GB free (90% used). The precheck demands 5 GB. Five rollback folders are kept, each about 2.3 GB | Before Phase 3, with owner approval, delete the two oldest rollback folders (`placementhub-old-20261223-1200`, `-20261230-0816`). That frees about 4.6 GB (about 7.6 GB free). Keep the newest three. Do this after taking the Phase 4 dump plan into account, never before the owner agrees |
| M4 | State numbers changed: 97 users, 66 college admins (12 active, 53 unverified, not 54), bulk registration tables hold 0 batches and 0 records | Phase 0 recount anyway |
| M5 | `package.json` differs only in scripts (`db:migrate:120` and similar, one test script). No dependency differs, so `npm ci` installs the same packages | None. Confirms "no new packages" |
| M6 | 13 AWS files match no version in git history. For each one the lines that exist only on AWS were read. They are the known AWS-only gender label and starting-password workarounds (`collegeStudentsCsv.js`, `collegeStudentMapper.js`, `studentProfileDbMap.js`, `sandboxCredentials.js`, `college/students/route.js`), or older working-tree versions of screens and libraries that GitHub has since replaced (`adminCollegesList.js`, `pending-registrations` route and page, `email-logs/page.js`, `DocumentationHelpWidget.jsx`, `dashboardMenu.js`, `apiInputValidation.js`, `package.json`). No hand fix that is missing from GitHub was found | Phase 2 regression list already covers the gender and password paths |
| M7 | Seven old migration files, `db/schema.sql` and `db/seed.sql` differ from AWS only by comments (demo password text removed). `103` and `110` also gain a guarded delete of stored reviews of archived CVs | **Never re-run old migrations or seed on AWS.** Apply only the files in section 4. The guarded delete is not needed: the review table is created empty by 121 |
| M8 | Backfill review result: no further backfill. Still needed: gender (124 itself); B1 posting batch year, B2 students without a graduation year and B3 `tenants.short_code` checks (test ledger section 6) | Unchanged |

Files that exist only on AWS and are removed by the swap: `src/lib/extractResumeText.js`, `src/lib/helpFaqOpenai.js`, `src/lib/suggestSkillsFromResumeOpenai.js` (older versions, replaced in GitHub).