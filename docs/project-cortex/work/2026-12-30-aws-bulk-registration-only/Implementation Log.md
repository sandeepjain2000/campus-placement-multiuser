# Implementation log: AWS Bulk College Registration only

## 2026-12-30: plan written, redundant EC2 folders removed

**Plan.** `Implementation Plan.md` written after read-only checks of the EC2 host and the AWS database. No pack built, no schema applied, no env change, no deploy, no mail. The full assessment in `../2026-12-30-aws-migration-assessment/` was left unchanged.

**Cleanup (owner asked: keep one live folder and one latest backup per app).**

- Removed `~/placementhub-old-20261208-1050` (2.5 GB), the older Placement Hub rollback. Its code predates the sign-in throttle. Its `.env` was identical to live. It also held April 2026 source backups and the frozen nested `internship-portal` copy.
- Removed the empty staging folder `~/placementhub-new`.
- Checked first that `placementhub` runs from `~/placementhub`, that the kept rollback has a build, and that no process, crontab, Nginx, systemd or PM2 config used the target.
- Kept: `~/placementhub`, `~/placementhub-old-20261223-1200`, `~/internship-portal`, `~/internship-portal-old-20261104115812`. InternSafar had no redundant app folder.
- Disk went from 65% (10 GB free) to 56% (13 GB free). Both PM2 process IDs were unchanged and both sites returned 200.
- Left in place because they are not app folders (about 6 MB together): `~/db-backups`, `~/ph-db`, `~/logs`, `~/ip-cron-harden`, `~/internsafar-aws` (old InternSafar setup and wipe scripts) and three `~/push-2026-*` script folders. The 54 MB `~/placementhub-20261223-ui.tar.gz` and loose old scripts also remain.

## 2026-12-30: owner answers

- D4 settled: the owner's team does the signed-in check.
- D5 settled: the Help Chat fix (PH-SEC-03) is part of the plan, covering both the 10 rows and the code. The code is needed because the old fallback path still reads developer content after the rows are deactivated.
- Re-checked AWS read-only: `SMTP_DAILY_SEND_LIMIT` is not set anywhere on the server. Recorded where the limit comes from.
- Nothing applied on AWS.

## 2026-12-30: shared passwords

- The owner asked to allow one password for several colleges in a file. That change is in the local working tree, needs no migration and ships with this pack. Updated B14, B17 and D7.
- Nothing applied on AWS.

## 2026-12-30: second review against AWS

- D2 settled: the feature source was committed and pushed to GitHub `main`. Vercel runs `dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5`.
- Compared the live AWS schema with the shared database. No column, constraint, index or trigger that this release needs is missing. Migrations 130–132 remain the only schema work.
- Re-checked all 97 accounts and 66 colleges. No backfill is needed.
- All 1,381 live source, migration, script, help and config files match the base pack. 117 Jest tests passed on a local copy of the AWS code with the bulk files added.
- Added B27–B30 and D8, and corrected the `block1` note in Phase 3.
- Nothing applied on AWS.

## 2026-12-30: further owner answers

- D3 settled: keep the daily email limit at 30 for now.
- D6 settled: ship the disabled migration 062, drop `db:reset-passwords` and leave out `data/cursor_prompts.sqlite`.
- D7 settled: the owner's team handles password delivery and the 33 missed verification emails. Neither is part of this release.
- D8 settled: remove the demo password text from `/register`.
- D1 is still open. The owner asked what the student import condition means.
- Nothing applied on AWS.

## 2026-12-30: simpler student import added

- D9 settled: the owner added the simpler student import for now.
- Checked AWS read-only: 26 students in 5 colleges. Every column the import writes exists. No schema change and no backfill.
- Migration 124 stays out. The import stores the gender spelling the old screens use.
- Ran the real import route on a local copy of the AWS tables. A three-field import worked, and re-importing an existing student with blanks kept stored values, skills, verification and the password hash.
- Found four problems (F1–F4, PH-FN-31 to PH-FN-34) and confirmed a small fix for each on the same copy.
- Added D10–D12 and B31–B38.
- Nothing applied on AWS.

## 2026-12-30: final review

- D10 settled: ignored for now, so new students keep today's starting password and no env value is added.
- D12 settled: ignored for now. The 15 records stay unchanged.
- D1 approved on condition that the final review finds nothing missing.
- Final review of the code, migrations, push checklist and deploy scripts found no further missing file, schema change or backfill. The only open item is D11, which was not answered.
- Nothing built and nothing applied on AWS.

## 2026-12-30: released to AWS

**Decisions.** D11: include F1–F4 and also fix F1–F3 in the main code. D1: continue to AWS without a second approval if every local test passes.

**Pack.** workspace `aws deploy/push-2026-12-30-bulk-registration/`, `placementhub-20261230-bulk-registration.tar.gz` (sha256 `703F3C22…7BD2`). Base `20261223-ui`; feature source `9f08475` plus the uncommitted F1–F3. `assemble.cjs` builds it and `expected-diff.txt` lists all 59 differences: 36 added (including the bulk module README), 22 modified, 1 removed. The same 59 matched against the live tree on EC2.

**Local rehearsal** on a throwaway PostgreSQL 17.12 database aligned to the 88 AWS tables, with synthetic accounts, a local mail sink and local stand-in file storage. Outbound connections were blocked.

- 173 Jest tests in 10 targeted suites passed. A wider run of the older suites in the base pack had 3 failures that also fail on the untouched base.
- 8 import checks passed: three fields, old template, blank re-import, mismatches, export round trip, F1, F4 and the help corpus.
- Production build passed. The browser run covered menu, templates, CSV and Excel previews, registration, capacity stop, resume, resend, verify, approve, sign-in, password reset, history, register again, interruption, retry, paging, export and mobile width.
- Public sign-up and Super Admin college creation worked. Help Chat returned no developer content.
- A student imported with three fields signed in, saved My Profile and uploaded a CV. The college list, profile view and edit form opened.
- The old code verified, approved and signed in a bulk college on the migrated schema. Migrations 120–129 then applied and kept the bulk rows.

**AWS.**

- Built beside live with the 1536 MB heap. `xlsx` and all 12 bulk APIs present.
- Re-check matched the plan: 97 users, 26 students, 88 tables, 72 `ip_users`.
- Backups: `~/ph-db/ph_backup_20261230-0815.dump` (88 tables, mode 600) and `~/placementhub.env.backup-20261230-0815`. `~/ph-db/ph-tables.txt` was regenerated; it predates the three new tables, so regenerate it again next time.
- Applied 130, 131, 132. Now 91 tables, the three new ones empty. **119 + 130–132; 120–129 pending.** No backfill, no env change.
- Deactivated 10 developer help rows. Keys saved in `~/ph-db/help_deactivated_20261230-0815.txt`. 28 `help` rows stay active.
- Swapped. Rollback folder `~/placementhub-old-20261230-0816`. Manual rollback: `bash ~/push-2026-12-30-bulk/rollback.sh 20261230-0816`.
- Signed-out checks passed: `/login` 200; `/register` 200 without the demo password; bulk page redirects to `/login`; bulk GET APIs and the import template 401; bad verify token redirects as before; Help Chat returns no developer content; PM2 stable; InternSafar PID unchanged.
- No account created, no student imported and no mail sent.
- Removed the uploaded tar, build log and empty staging folder. Kept `~/placementhub-old-20261223-1200`, because deleting it was not approved. Disk 65% used (10 GB free).

Next: the owner's team does the signed-in check and the first real registration (plan, Phases 5 and 6). F1–F3 are still uncommitted locally and not on Vercel.
