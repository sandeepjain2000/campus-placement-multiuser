# Cortex changelog

Changes to this folder, not to the product.

## 2026-12-11

- Logged PH-QA-02 in `09-work/project-health/Known Gaps.md`: the 297 generic rows were removed from the main test workbook (42 concrete manual cases added, 568 → 313); still open: specific cases that pass on a page load, and cases expecting CGPA/backlog/season rules to block applying.
- Repo cleanup on GitHub main: developer notes password removed from source and test files (PH-SEC-01); `backups/`, the nested `internship-portal/`, `PlacementHub-Test-Cases - Copy.xlsx` and `PlacementHub-Manual-Test-Set.xlsx` untracked (kept on disk, gitignored); TC-24-004 retired; TC-ET-06-001 no longer names the email provider. Logged PH-QA-01 (two Delta cases use core accounts).
- `08-quality/README.md`: owner rule for test data on Vercel (keep the demo data; a test run removes only what it created).

## 2026-11-24

- Added and executed work folder `09-work/2026-11-24-proxy-login-push/` — GitHub `0189596` Super Admin proxy login + AWS Path B + additive migration **118** (no account blank-fill). Rollback `~/placementhub-old-20261124-0432`. InternSafar PID unchanged.

## 2026-11-13

- Added and executed work folder `09-work/2026-11-13-aws-catchup/` — AWS app catch-up from Vercel working tree. **No schema / no backfill.** Rollback `~/placementhub-old-20261113-1147`.

## 2026-11-06

- Added and executed work folder `09-work/2026-11-06-published-desc-push/` — AWS app push `657ea3e` (published description-save fix). **No schema / no backfill.** Vercel not executed.

## 2026-11-02

- Logged Super Admin Colleges/Employers name-button outline fix in project-health Implementation Log.
- Noted omitted Tailwind Preflight and `.admin-entity-name-btn` in `02-architecture/stack-and-environments.md`.
- Added work folder `09-work/2026-11-02-env-sync-push/` for env sync of `4ed6263…` (migration `117`, no account backfill).
- AWS production execute logged there (Part M + Part D). Vercel still not executed.

## 2026-10-22

- `/` opens sign-in on AWS, Vercel, and local. The old Vercel demo landing is saved at `saved-demo-landing/page.js` and is not served.
- PlacementHub Vercel deploy is `deploy.bat` plus `.env.vercel.local` only. The account is `lawcarelegal20-6778`. There is no standing `.vercel` folder. InternSafar stays on `placementhubsupport-7197`.

## 2026-10-21

- Core accounts are not for testing. Tests use a genuine account. No production process may touch the 20 core accounts. A demo, if needed, is expected on Vercel.
- Recorded that sign-in does not send mail for the 20 AWS core accounts, and that tests must not send mail to a bounce address.
- Named `https://app.placementhub.online/` and the same EC2, server, and database.
- Replaced the RDS console snapshot step with a server dump taken before Placement Hub changes. A Placement Hub-only dump comes only after those tables exist.
- Rollback also drops `sync_job_posting_is_visible` when nothing else uses it.
- Deploy commit is whatever `git log -1` prints on `main`, not `dd6e3a5`.
- Recorded the live file-bucket check: no bucket policy, public access blocked, no CORS configuration.

## 2026-10-19

- Built Placement Hub Project Cortex from the InternSafar Cortex layout (numbered folders, index, decisions, operations, work hub).
- Kept the 2026-10-10 project-health notes where they already were.
- Recorded the AWS first-time plan in `07-operations/deployment.md`. No secret values.
