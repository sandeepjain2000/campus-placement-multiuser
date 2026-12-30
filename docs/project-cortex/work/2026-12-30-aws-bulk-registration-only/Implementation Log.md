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

Next: owner decisions D1, D3, D6, D7 and D8 in the plan.
