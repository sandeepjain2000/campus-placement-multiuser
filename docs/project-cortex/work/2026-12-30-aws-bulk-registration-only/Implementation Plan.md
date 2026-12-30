# AWS deployment plan: Bulk College Registration only (2026-12-30)

Status: **plan only. Waiting for owner approval.** No pack has been built, no migration applied, no env value added, no deploy run and no mail sent. The only server change on 2026-12-30 was the folder cleanup the owner asked for (`Implementation Log.md`).

Reference: the full catch-up assessment in [`../2026-12-30-aws-migration-assessment/`](../2026-12-30-aws-migration-assessment/README.md) stays unchanged. Its IDs (R1–R15, OQ-1–OQ-10, BF-…) are quoted here. If the owner later chooses the full release, that folder is still the plan.

## 1. Summary

| Question | Answer |
|---|---|
| What ships | The code live on AWS today, plus Bulk College Registration, the few shared files it needs, and the Help Chat fix (PH-SEC-03) |
| Schema changes | Migrations **130 → 131 → 132**, all additive, before the code swap. Migrations 120–129 stay pending |
| Backfill | **None** for bulk registration. The new tables start empty and no existing table gets a new column |
| Data change | Deactivate 10 developer Help Chat rows (BF-HELP). No rows deleted |
| Env changes | None required. Raising `SMTP_DAILY_SEND_LIMIT` is strongly recommended |
| New package | `xlsx` 0.20.3 from `cdn.sheetjs.com` (reachable from EC2 on 2026-12-30) |
| Nginx, cron, S3 | No change |
| Downtime | One restart of PM2 `placementhub`, a few seconds. No write pause needed |
| Rollback | Rename the previous app folder back. The new tables stay |
| Biggest risk | The daily email limit of 30. It already blocked 99 emails on 2026-12-29 |

Evidence labels: **Verified** = read-only check on AWS on 2026-12-30. **Source** = current code or migration files. **Rehearsed** = run on a local PostgreSQL 17.12 copy of the AWS table structure. **Recorded** = earlier Cortex note.

## 2. Scope

In scope:

- Super Admin page `/dashboard/admin/bulk-college-registration`, its 12 APIs under `/api/admin/bulk-college-registration/`, and the menu and home-page links.
- Migrations 130, 131 and 132.
- The registration lock in public sign-up and Super Admin college creation, so a simultaneous sign-up cannot create a duplicate college.
- The Help Chat fix (PH-SEC-03), added at the owner's request: deactivate the developer rows and ship the code that keeps them out.

Out of scope (stays in the full assessment):

- Migrations 120–129 and every other feature since 2026-12-23: Job Tracker, CV review, AI search, certifications, job preferences, Not interested, Skill Insights, the simpler student import, outcome labels, alumni scope, Help Chat limits and the DeepSeek Help Chat change.
- BF-124 gender rewrite, `SANDBOX_DEFAULT_PASSWORD`, `DEVELOPER_NOTES_PASSWORD` and the AI env names.
- `/register/complete` and the setup-pending guards. Bulk registration creates ordinary pending accounts with a real password hash. Nothing in this pack calls `createPendingCollegeAccount`.
- Copying any Vercel or shared-database rows to AWS.

## 3. Confirmed current state

| Item | State | Evidence |
|---|---|---|
| AWS code | `6410734` plus three UI-only fixes (`20261223-ui`). The local pack `aws deploy/push-2026-12-23-ph-ui/placementhub-20261223-ui.tar.gz` matches the copy on the server (sha256 starts `C67E3BCD02C5955D`) | Verified |
| Feature source | GitHub `main`, the 2026-12-30 commit on top of `fafb41e`. It holds the follow-up, migrations 131 and 132, the `resolve` route and the shared password change. Vercel `dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5` runs the same code | Verified |
| Database | PostgreSQL 18.3, 22 MB, timezone UTC, 9 of 181 connections in use. 88 Placement Hub tables, 54 InternSafar tables, 72 `ip_users` | Verified |
| Migration state | 119 present. No object from 120–132. No migration tracking table and no automatic runner | Verified |
| Schema comparison | Against the shared database, the only differences are the objects from 120–132 and one AWS-only table, `login_support_messages`, which this release does not use. Apart from the known difference in which UUID function generates IDs, columns, types, defaults, constraints, indexes and triggers on the tables both have are identical | Verified |
| Table access | No custom grants, no default grants, row security off. The app's database user owns the tables and can create new ones | Verified |
| Accounts | 97 users. College admins: 10 active, 2 verified pending, 54 unverified. One Super Admin, which is a core account | Verified |
| Other accounts | 3 employers (2 active, 1 pending), 26 students, 1 placement committee user. No inactive pending account was approved earlier | Verified |
| Data hygiene | 0 duplicate emails, 0 unnormalised emails, 0 duplicate college names, 0 tenants without users, settings or enrollment key, 0 setup-pending hashes, 0 bulk audit rows | Verified |
| Host | Node 22.23.2, npm 10.9.8, `pg_dump` and `psql` 18.6. 2 CPUs, 1.9 GB RAM, 4 GB swap. Disk 56% used, 13 GB free after cleanup | Verified |
| Nginx | `client_max_body_size 12m`, `Host` forwarded, no custom proxy timeout (Nginx default 60 s). Certificate valid to 2027-03-20 | Verified |
| Backups | Newest Placement Hub dump on the server is from 2026-11-02. `~/ph-db/ph-tables.txt` lists 86 tables | Verified |
| Recent errors | Last 3 days: 10 captcha and 1 menu-highlight error log rows. None from registration or mail | Verified |

## 4. Schema changes

| Order | File in `db/migrations/` | Change | Needs |
|---|---|---|---|
| 1 | `130_bulk_college_registration.sql` | New tables `college_registration_batches` and `college_registration_records`, with indexes and two CHECK constraints. Foreign keys to `users` and `tenants` use `ON DELETE SET NULL` | 119 (present) |
| 2 | `131_bulk_college_registration_links.sql` | Adds nullable `linked_record_id`, two partial indexes, and `linked` to the status CHECK | 130 |
| 3 | `132_bulk_college_mail_holds.sql` | New table `college_registration_mail_holds` | 130. Apply after 131 as the file header says |

- **Apply as written.** All three use `gen_random_uuid()`, so the UUID rewrite (R2) does not apply.
- **Before the swap.** Without all three, every bulk API returns 503 `unavailable`. The rest of the app is unaffected.
- **Re-runnable.** Each file is idempotent. Placement Hub tables go from 88 to 91.
- **Independent of 120–129.** Those touch only student profiles, CVs, drives and job postings. Rehearsed: 130–132 then 120–129 works, keeps bulk rows, and gives the same schema as numeric order.
- **Locks.** Creating the foreign keys briefly locks writes on `users` and `tenants`. Run with `lock_timeout = '5s'` so a busy table aborts the file and does not queue sign-ups.
- **Existing tables written at runtime:** `tenants`, `college_settings`, `shard_binding_pairs`, `users`, `audit_logs`, `mail_delivery_logs`. Every column used exists on AWS. The only student column read is `student_profiles.roll_number`.
- **Record the gap.** After release write "119 + 130–132; 120–129 pending". Never write "through 132".

## 5. Backfill

**No backfill is needed for bulk registration.** The one data change is the Help Chat fix below.

| Item | AWS condition (Verified) | Action |
|---|---|---|
| New tables from 130 and 132 | Absent, then empty | None. Empty is the correct start |
| `linked_record_id` (131) | Column on an empty table | None. NULL means "not linked" |
| `registration_approved_at` (119) | All 10 active college admins have it | None. Filled 2026-12-02/03 |
| `email_verified_at` on active users | None missing | None |
| `registration_approved_at` on employers | Both active employers have it. The database trigger fills it on activation | None |
| `users.is_verified` | False on 2 active students whose `email_verified_at` is set | None. Sign-in reads `email_verified_at` and this release does not touch students |
| Password hashes | All bcrypt-shaped, 0 setup-pending | None. Never rehash or reset |
| Duplicate emails or college names | 0 | None |
| Tenants without settings or key | 0 | None |
| `platform_settings` | `testEnvironment` false | None. The feature reads no settings namespace |
| BF-124 gender rewrite | 23 rows | **Not in this release.** 124 stays pending, and the old code still writes `Male` / `Female` |
| BF-HELP developer help rows | 10 active, 1 already inactive | **Included** (D5). See below |
| 54 unverified colleges | 21 got a verification email, 33 did not | **No fill.** Operational follow-up only (section 9) |

Do not create tracking rows for colleges that registered earlier. Tracking lists only colleges that came through an upload.

### Help Chat fix (PH-SEC-03, BF-HELP)

**Verified:** `documentation_help_chunks` on AWS has 10 active `developer` rows (`developer:demo-logins`, `developer:email-demo`, four `developer:cleanup` parts, four `developer:runner-alerts` rows), 1 inactive (`developer:purge`), 28 active `help` rows and 690 inactive `faq` rows. A pattern check found no demo-login text in the active `help` rows or in `documentation_faq`.

Both parts ship together:

1. **Data.** In one transaction run `UPDATE documentation_help_chunks SET is_active = false, updated_at = NOW() WHERE source = 'developer' AND is_active = true RETURNING chunk_key`. Commit only if exactly 10 rows change; otherwise roll back and review. Save the returned keys. Do not delete rows or print their content.
2. **Code.** Replace `src/lib/helpKnowledgeBuild.js`, `src/lib/helpKnowledgeExport.js` and `scripts/sync_help_knowledge.mjs` with the current versions. They stop building developer entries, read only `help` and `markdown` rows, and skip `docs/help/developer/`.

The code part is required. When a question matches nothing in the database, the old `src/lib/helpRag.js` falls back to content built from code and `docs/help/`, which still includes the developer entries. Deactivating rows alone leaves that path open. The old `helpRag.js` already filters on `AI_HELP_SOURCES`, so it and the Help Chat routes stay unchanged.

Checked 2026-12-30: the two new modules load with the old AWS help content and produce 55 entries, none from developer sources.

Leave the old `src/content/helpDocumentation.js` and `docs/help/` in place, because the newer text describes features AWS does not have. Do not run `qa:sync-help-knowledge` on AWS. Password rotation stays deferred under PH-SEC-03.

## 6. Code to ship

Base: extract `placementhub-20261223-ui.tar.gz` into a separate working folder under workspace `aws deploy/push-<date>-bulk-registration/`. Do not use `git archive 6410734` (loses the three UI fixes) or the superseded `push-2026-12-24-college-onboarding` pack (contains the removed integration API).

### Add (from the recorded GitHub `main` commit)

| Path | Files |
|---|---|
| `src/lib/bulkCollegeRegistration/*.js` | 10 |
| `src/components/admin/bulkCollegeRegistration/*.jsx` | 5 |
| `src/app/dashboard/admin/bulk-college-registration/page.js` | 1 |
| `src/app/api/admin/bulk-college-registration/**/route.js` | 12 |
| `src/lib/collegeOnboarding.js` | 1. Supplies `cleanPhone`, `getMailCapacity`, `MAIL_CAPACITY_RESERVE` |
| `src/lib/registrationLocks.js` | 1 |
| `db/migrations/130_…`, `131_…`, `132_…` | 3 |

### Replace whole (the only difference from AWS is needed or harmless)

| Path | Why |
|---|---|
| `src/lib/email/sendVerification.js` | `collegeOnboarding.js` imports `sendCollegeSetupEmail`. Without it the build fails |
| `src/lib/email/templates/VerificationEmail.jsx` | Optional props with the same defaults. Standard email text is unchanged |
| `src/app/api/auth/register/route.js` | Adds the registration lock only |
| `src/app/api/admin/colleges/route.js` | Adds the registration lock only |
| `package-lock.json` | Only `xlsx` was added |
| `src/lib/helpKnowledgeBuild.js`, `src/lib/helpKnowledgeExport.js`, `scripts/sync_help_knowledge.mjs` | Help Chat fix only (section 5) |

### Patch by hand (whole-file copies would pull in other features)

| Path | Edit |
|---|---|
| `src/config/dashboardMenu.js` | Import `FileUp`; add **Bulk College Registration** below **Onboard colleges & employers** in Operations & Risk. The whole file would add links to Job Tracker, Skill Insights and Skill Demand, which do not exist on AWS |
| `src/components/DashboardFullScreenHub.jsx` | Add the one Super Admin quick action |
| `package.json` | Add the `xlsx` dependency and `db:migrate:130` only |
| `next.config.mjs` | Add `'xlsx'` to `serverExternalPackages` only |

Optional, owner choice (D6): copy the no-op `062_reset_all_passwords_admin123.sql`, drop the `db:reset-passwords` script, and leave `data/cursor_prompts.sqlite` out of the pack. Both are still in the base pack and neither is used by the app at runtime.

Optional, owner choice (D8): copy the current `src/app/register/page.js`. Its only difference removes the demo password shown on the public page (B28).

### Leave unchanged

`src/lib/auth.js` (identical), `src/middleware.js` (already guards `/dashboard/admin`), `src/app/api/data-entry/users/route.js` (see B25), `verify-email`, `pending-registrations`, `admin/users/[id]`, `src/lib/validationErrorCode.js`, `src/lib/platformErrorLog.js`, `src/lib/helpRag.js`, the Help Chat routes and widget, `src/config/devScreenIds.js` (screen IDs are off on AWS), CSS files and `src/app/dashboard/layout.js`.

Of the 30 shared modules the feature imports directly, 27 are identical on AWS and one differs by an unrelated line. Only the two helpers above are missing.

Tests (`__tests__/` and `src/lib/__tests__/fixtures/collegeOnboarding.schema.sql`) go into the local test copy only. Keep them out of the uploaded pack.

## 7. Configuration

| Name | AWS now | Plan |
|---|---|---|
| `SMTP_DAILY_SEND_LIMIT` | Unset, so 30 a day | Recommended: add an owner-chosen number to the staged `.env` (D3). Do not use `0` or `unlimited` |
| `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL` | Set to the AWS app URL | Keep. Verification links are built from them |
| Mail provider and SMTP names | Set | Keep |
| `OUTBOUND_EMAIL_OVERRIDE` | Unset | Keep unset |
| `DEMO_DATA_API_ENABLED` | false | Keep |
| `SANDBOX_DEFAULT_PASSWORD`, `DEVELOPER_NOTES_PASSWORD`, AI names | Unset | Not needed for this release |
| `COLLEGE_ONBOARDING_API_TOKEN`, `BIZATHON_MONITORING_TOKEN` | Unset | Leave unset |

### Where the email limit comes from

- The default of 30 in `src/lib/mailDailyLimit.js` is already in the first commit of this repository (`ad63f3f`, 2026-07-10) and has never changed. The only recorded reason is the code comment: "Gmail free-tier safe default (500/day cap; we stay well under)."
- The current mail provider was added on 2026-07-27 (`732f87c`). The limit check runs before either transport, so it still applies.
- The reserve of 10 came from the superseded BIZATHON automation design (committed 2026-12-23), described there as a buffer for other mail. Decision D-3 of 2026-12-29 kept the limit of 30 and the reserve for bulk registration.
- **Verified** 2026-12-30: `SMTP_DAILY_SEND_LIMIT` is absent from the AWS `.env`, the running processes, the PM2 dump and shell startup files.
- 2026-12-29 is the only day the limit was reached on AWS: 10 sign-ups used all 30 emails, and the next 33 sign-ups each had 3 emails skipped.
- Public sign-up reports the verification email as sent even when it was skipped (`src/app/api/auth/register/route.js` ignores the result). **Resend verification email** and approval in `src/app/api/admin/pending-registrations/route.js` do the same (B27). That fix is outside this release.

## 8. Phases

### Phase 0: decisions

- **Scope:** owner answers the open decisions in section 12.
- **Modules / API / DB / frontend:** none.
- **Verification:** answers written into `Implementation Log.md`.
- **Risk:** starting without D3 leaves at most 20 bulk registrations a day.

### Phase 1: assemble the pack locally

- **Scope:** build the tree described in section 6 in a separate folder. The main working tree is not edited.
- **Modules:** the files in section 6. **API:** 12 new endpoints, plus a lock inside two existing ones. `/api/help/ask` keeps its contract and stops reading developer content. **DB:** three SQL files added to the pack. **Frontend:** one page, one menu entry, one quick action.
- **Backward compatibility:** existing request and response shapes are unchanged.
- **Verification:** `diff -rq` against the extracted base lists exactly the expected paths. The three 2026-12-23 UI fixes are still present. No `integrations/college-onboarding`, no migrations 120–129, no `.env*`.
- **Order:** first.
- **Risk:** a later commit changes what ships. Record the commit hash when assembling (D2).

### Phase 2: local test and rehearsal

- **Scope:** prove the assembled tree works on AWS-shaped schema. Nothing touches AWS or the shared database.
- **Modules:** whole assembled tree. **DB:** throwaway local PostgreSQL, 18 if available (OQ-8).
- **Verification:**
  1. Jest: `validation.test.js`, `routes.test.js`, `page.test.jsx`, `service.pg.test.js` (`PH_ISOLATED_TEST_DATABASE_URL`, `--runInBand --forceExit`) and `auditLogCoverage.test.js`. `service.pg.test.js` calls the old verify, approval, register, reset and user routes, so it is the main compatibility check.
  2. Production build.
  3. Browser run on a throwaway database with a synthetic Super Admin and mail captured locally: menu link, templates, CSV and Excel preview, register, verify, approve, sign in, resend, resume after the limit, export. Repeat the key steps of workspace `.kiro/specs/bulk-college-registration/tasks.md` 6.2–6.13.
  4. Regression: public college sign-up and Super Admin college create still work.
  5. Apply 130–132 to the AWS-shaped schema, run the **old** code against it, then apply 120–129.
  6. Help Chat: with an active sample `developer` row present, neither a matching question nor one that forces the fallback returns developer content. An ordinary question still gets an answer. `helpKnowledgeCorpus.test.js` expects newer help text, so use a one-off Node check here.
- **Backward compatibility:** step 5 proves rollback.
- **Order:** after Phase 1. Stop here for a second approval before touching AWS.
- **Risk:** the rehearsal must not load `.env.local` or real mail settings. Confirm the database host is local before starting.

### Phase 3: stage and build on EC2

- **Scope:** package, upload and build beside the live app. Live is untouched.
- **Steps:** adapt copies of `precheck.sh`, `block1-extract.sh`, `block2-build.sh` and `block3-swap.sh` from `push-2026-12-23-ph-ui`. The old `block1-extract.sh` requires exactly three changed UI files, so replace that check with the Phase 1 list. Pack with the `placementhub/` prefix, save the sha256, upload and compare. `block1` extracts to `~/placementhub-new` and copies the live `.env`. Add `SMTP_DAILY_SEND_LIMIT` there only if approved. Run `block2` detached with `nohup`.
- **Verification:** at least 5 GB free; both PM2 processes online; `diff -rq` of live and staged `src` matches the Phase 1 list; `BLOCK2_OK`; `node_modules/xlsx` present; built routes include the bulk page and all 12 APIs.
- **Backward compatibility:** the live app keeps serving.
- **Order:** build **before** applying schema, so a failed build leaves the database untouched.
- **Risk:** build memory on 1.9 GB RAM. Keep the 1536 MB heap setting that worked on 2026-12-23. If it runs out, add `forceSwcTransforms` from the current `next.config.mjs` and rebuild.

### Phase 4: back up and apply schema

- **Scope:** Placement Hub-only dump, then 130, 131, 132.
- **Steps:**
  1. Re-check read-only: 119 present, 130–132 absent, counts close to section 3. Stop on a material difference.
  2. Record InternSafar's table list and `ip_users` count, and Placement Hub user counts by state.
  3. Generate a **fresh** table list (expect 88) and take a dump in `~/ph-db/` with mode 600. Check it with `pg_restore -l`.
  4. Back up the live `.env` with a dated name.
  5. Apply each file with `psql -v ON_ERROR_STOP=1 --single-transaction` and `lock_timeout = '5s'`, from `~/placementhub-new/placementhub/db/migrations/`.
  6. Deactivate the 10 developer help rows as described in section 5.
- **Verification:** 91 tables; `linked_record_id` exists; the CHECK includes `linked`; all three tables empty; 0 active developer help rows and 28 active `help` rows; InternSafar table list unchanged; live `/login` still 200.
- **Backward compatibility:** old code ignores the tables. No write pause (OQ-7) is needed because no account row changes.
- **Order:** after a successful build, before the swap.
- **Risk:** reusing `push-ph-2026-11-02-part-d.sh` unchanged would back up only 86 tables. Running `npm run db:migrate:130` on the local machine would hit the shared database.

### Phase 5: swap and verify

- **Scope:** `block3-swap.sh`. Restart only `placementhub`. Record the stamp.
- **Verification, signed out:** `/login` 200; `/register` 200; the bulk page redirects to `/login`; bulk GET APIs return 401; `/api/auth/verify-email` with a bad token redirects as before; PM2 stable; no new errors beyond the usual SQLite startup warning; InternSafar PID unchanged; a signed-out `/api/help/ask` question about demo logins returns no developer source and no demo credentials (check by pattern, do not print the answer).
- **Verification, signed in (D4):** the owner's team does this. Suggested checks: open the page, see the daily allowance, download both templates and preview a small file. Preview saves nothing and sends nothing. **Onboard colleges & employers** still lists the pending colleges.
- **No-go / roll back:** `/login` fails, public registration errors, PM2 restarts repeatedly, or the page reports unavailable.
- **Order:** after Phase 4.
- **Risk:** do not register a college as part of cutover.

### Phase 6: first real use and cleanup

- **Scope:** the owner's team registers one real college, or one alias of a real mailbox they control, then continues in small groups.
- **Verification:** the email arrives with an `app.placementhub.online` link; the link verifies; sign-in is refused until approval; after approval sign-in works.
- **Cleanup:** remove the uploaded tar, build log and empty `~/placementhub-new`. With approval, delete `~/placementhub-old-20261223-1200` so one rollback remains. Keep the dump and `.env` backup.
- **Record:** `domains/deployment.md`, `STATUS.md`, `PROJECT_INDEX.md`, `domains/database.md`, `domains/push-checklist.md`, `db/migrations/README.md`, this folder's log, `CHANGELOG.md`, then rebuild the zip.

### Later: the full catch-up

Follow `../2026-12-30-aws-migration-assessment/` with these differences: 130–132, the registration locks and BF-HELP are already live; the dump must include the three new tables; do not restart `placementhub` while a bulk run is in progress; keep `SMTP_DAILY_SEND_LIMIT`.

## 9. Issues that can occur

### During the push

| # | Issue | Effect | Prevention |
|---|---|---|---|
| B1 | Pack built from `fafb41e` or older | Misses 131, 132 and the follow-up fixes | Settled: the source is on GitHub `main` (D2). Use the 2026-12-30 commit or later |
| B2 | Pack built from `6410734` or the 2026-12-24 pack | Loses UI fixes, or ships a removed API | Start from the `20261223-ui` pack |
| B3 | Whole `dashboardMenu.js` or `next.config.mjs` copied | Dead menu links or unrelated build changes | Hand-patch and check the diff |
| B4 | Code live before 130–132 (R3) | Bulk page unavailable | Phase 4 before Phase 5 |
| B5 | Stale backup list | Dump misses 2 tables now and 5 later | Regenerate the list each time |
| B6 | `cdn.sheetjs.com` unreachable | `npm ci` fails in staging | Live stays up; retry later |
| B7 | Build runs out of memory | Build fails; both sites may slow during it | Swap on, build at a quiet time |
| B8 | Old scripts in the server home folder | `~/block*.sh`, `~/prune-oldest.sh`, `~/schema-apply-118.sh` and old wipe scripts belong to earlier pushes | Upload new scripts to their own dated folder and run only those |
| B9 | Retired migration 062 in the base pack (R6) | Would reset every password if run | Apply only the three named files. Consider D6 |
| B10 | Whole-RDS restore (R7) or InternSafar restart (R15) | InternSafar damage | Placement Hub-only dump; restart only `placementhub` |
| B11 | Only Super Admin is a core account | Agents cannot do the signed-in check | Settled: the owner's team does it (D4). Never create `admin@example.test` on AWS |
| B12 | Later reader assumes 120–129 ran | Wrong assumptions in the next push | Record the gap explicitly |

### After release

| # | Issue | Effect | Handling |
|---|---|---|---|
| B13 | Daily email limit | 30 total minus 10 reserved leaves at most 20 bulk registrations. Each approval uses 2 and each public sign-up 3. On 2026-12-29, 30 were sent and 99 skipped. Resets 5:30 AM IST | Raise `SMTP_DAILY_SEND_LIMIT` (D3). Budget about 3 emails per college: 1 verification and 2 on approval |
| B14 | Colleges already on AWS | Their accounts are never changed. Only if one appears in an upload is that row skipped as Already registered. The bulk page cannot resend to them | Nothing needed for this release. Separately, use **Resend verification email** in **Onboard colleges & employers**. 33 of the 54 unverified colleges never got their email, and the last link expires 2026-12-31 12:40 PM IST |
| B15 | Same college under another spelling and email | A second college is created | Review the preview against the existing list |
| B16 | Mistyped or dead addresses | Bounces hurt the mail account shared with InternSafar. Validation checks format only | Check addresses before uploading. Start small |
| B17 | Passwords | Colleges may share one password. Anyone who knows it can then sign in to every approved college that still uses it. The app never sends it, and resuming needs the file again | The team hands passwords over separately (D7). Keep the file private and ask colleges to change the password |
| B18 | Status spelling | Only exactly `Interested` is eligible | Check the preview counts |
| B19 | Slow mail provider and the 60 s Nginx limit | Processing stops starting rows after 40 s, but one row can wait 30 s on the provider and then try SMTP. The page may show an error while the server finishes | Check tracking before retrying. Completed rows are skipped. An interrupted row clears after 5 minutes. No Nginx change planned |
| B20 | Page closed mid-run | There is no background worker | Keep the page open; resume with the same file |
| B21 | No approval-needed email | Bulk sign-ups skip that notice | Watch **Onboard colleges & employers** |
| B22 | Old student import stays | New colleges face 17 required fields, including CGPA, Skills and Gender | Schedule the full catch-up before colleges import students |
| B23 | Other fixes stay behind | Help Chat rate limits (PH-SEC-07) and other later fixes remain | Ship with the full catch-up |
| B24 | Retention | Uploaded contact details are kept with no expiry (PH-PRIV-01) | Accepted earlier by the owner |
| B25 | Other paths that write users or college names | Creating a user in `/data-entry` and renaming a college in Super Admin take no registration lock in this pack | Low. The unique email constraint still applies. The newer `/data-entry` route depends on other features and comes with the full catch-up |
| B26 | Help Chat fix is partial | Deactivating rows without the code leaves the fallback path open | Ship both parts and run the fallback check |
| B27 | **Resend verification email** and approval ignore the email limit | After the limit, resend replaces the link and still reports success. Approval still succeeds, but the approval and enrollment-key emails are skipped silently. This applies to bulk colleges too. 33 resends alone exceed 30 a day | Raise the limit first (D3, D7) or resend in small daily groups. Check the mail delivery log if a college reports no email. A code fix would be separate work |
| B28 | Public `/register` page on AWS shows the demo password (PH-SEC-09) | It is also the starting password for students colleges add and the demo password the Help Chat fix hides. Pre-existing | D8 removes the text. Changing the password itself needs the full catch-up |
| B29 | Approval email wording | It tells the college to use "the password you chose during registration", although the team chose it | Tell colleges when handing over the password (D7) |
| B30 | Pre-existing file access gap (PH-SEC-04) | Any signed-in user, including each new college admin, can get a download link for another person's stored file if they learn its storage address. The full catch-up does not fix it either | Separate fix. Approve only colleges the team knows |

Checked and not a problem: upload size (2 MB against 12 MB), same-origin check (`Host` is forwarded), downloads (plain links, so the content security policy is unaffected), database connections (pool of 20), and deleting a user (links are set to NULL).

## 10. Rollback

- **Before the swap:** remove `~/placementhub-new`. If schema was applied, leave it.
- **After the swap:** stop `placementhub`, move the failed folder aside, rename `~/placementhub-old-<stamp>` back, restart and `pm2 save`.
- **Help Chat:** keep the 10 rows inactive after a rollback. The old code then exposes only the fallback path until the fix is redeployed.
- **Database:** leave the three tables. Do not drop them and do not restore the dump for an app problem. Restore only for proven data damage, Placement Hub tables only.
- **Accounts already created:** they are ordinary pending registrations. Verification, approval and sign-in keep working on the old code. Sent email cannot be recalled.
- **Env:** the restored folder has the old `.env`, so the limit returns to 30 unless re-added.
- **Redeploy later:** earlier uploads and tracking reappear.

## 11. Assumptions and unverified items

- The assembled bulk-only tree has **not been built or run in a browser**. On 2026-12-30 all 117 tests from Phase 2 step 1 passed on a local copy with the added and replaced files. The hand patches were not part of that copy. Phase 2 closes this.
- The migration rehearsal used PostgreSQL 17.12 and synthetic rows.
- All 1,381 live files in `src`, `db`, `scripts`, `docs/help` and the root config matched the base pack on 2026-12-30. `block1` compares them again in Phase 3.
- RDS automated backup and point-in-time recovery settings are unknown.
- The email provider's remaining credit and sending allowance are unknown.
- How many of the 54 pending colleges will also appear in the spreadsheet is unknown.

## 12. Decisions

Open items need project-owner confirmation. D2, D4 and D5 were settled by the owner on 2026-12-30.

| ID | Decision | Recommendation |
|---|---|---|
| D1 | Go ahead with the bulk-only release? | Yes, unless colleges will import students immediately |
| D2 | Commit the 2026-12-30 follow-up before packing? (OQ-1) | **Settled:** committed and pushed to GitHub `main` on 2026-12-30 |
| D3 | New value for `SMTP_DAILY_SEND_LIMIT`? | Raise it within the provider's allowance. Example: 150 allows up to 140 bulk sends, or about 50 colleges registered and approved in one day |
| D4 | Who does the signed-in check? (OQ-6) | **Settled:** the owner's team |
| D5 | Include the Help Chat fix? (OQ-4) | **Settled:** yes, data and code (section 5) |
| D6 | Also neutralise migration 062 and drop `data/cursor_prompts.sqlite` from the pack? | Yes |
| D7 | How will colleges get their passwords, and who clears the 33 missed verification emails? (OQ-10) | The owner's team gives passwords to colleges separately and clears the missed emails before the first large upload. Resend those emails after raising the limit, or in groups well under 30 a day on days without a bulk run (B27) |
| D8 | Also remove the demo password text from the public `/register` page? (B28) | Yes. One file, one line |
