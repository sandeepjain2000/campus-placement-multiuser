# Status

Current state first; the 2026-10 setup checks are kept below as history. Sources: `domains/deployment.md`, `work/project-health/Known Gaps.md`, `git log`.

## Current (2026-12-23)

| Item | State | Last checked |
|------|--------|----------------|
| Cortex | Restructured to the InternSafar pack layout: `PROJECT_INDEX.md`, `FOLDER_STRUCTURE.md`, `domains/`, `workflows/`, `work/`. Today's product changes recorded | 2026-12-23 |
| GitHub `main` | `b08bad6` (2026-12-15, repo and test-case cleanup). Local split commits are not on GitHub. A normal push is rejected because local history was rewritten; publishing the cleaned history needs an owner-approved force-push | 2026-12-23 |
| Local `main` | Split commits on top of `4b86861` (2026-12-23). The earlier 67 commits have `data/cursor_prompts.sqlite` and the hardcoded DB URL in `scripts/run_seed.js` removed from history. Not pushed | 2026-12-23 |
| Vercel | Working tree deployed with `deploy.bat` on 2026-12-23 (`campus-placement-ndri1wmhz`), including PH-FN-06 to PH-FN-10. Earlier deploys: Job Tracker + AI opportunity search (2026-12-14), CV review + retention (2026-12-16), UI/function fixes (2026-12-17/18). `DEEPSEEK_API_KEY` set | 2026-12-23 |
| Shared Supabase database (local + Vercel) | Migrations through 123 applied (120 Job Tracker drafts, 121 CV reviews, 122/123 retention). 124 (gender) status not recorded | 2026-12-18 (log) |
| AWS `app.placementhub.online` | Live on port 3001 beside InternSafar (3000). Code `6410734` (sign-in throttle, 2026-12-08). Migrations through 119. Rollback `~/placementhub-old-20261208-1050`. Disk ~56% | 2026-12-08 (log) |
| AWS backlog | 120; 121 → 122 → code → `post-deploy/123`; 124 decision; `DEEPSEEK_API_KEY`; `CRON_SECRET`; `SANDBOX_DEFAULT_PASSWORD`; PH-SEC-01 env; PH-SEC-03 developer help rows | 2026-12-23 |
| Application outcomes and alumni access (2026-12-23) | Vercel production 2026-12-23 (`campus-placement-ezcwa44xb`). Committed locally in split commits. Not on GitHub until an owner-approved force-push of the cleaned history. PH-FN-06 to PH-FN-10. CV review notice `cvreview-v5-2026-12-23`, Suggest Skills `skills-v2-2026-12-23`, AI search `v2-2026-12-23`. Vercel approves `cvreview-v5-2026-12-23,cvreview-v4-2026-12-16,cvreview-v3-2026-12-16` and `skills-v2-2026-12-23,skills-v1-2026-12-16`; CV review and Suggest Skills AI are available. `CRON_SECRET` is set on Vercel. SuperAdmin can approve the current consent notice on Platform Settings → CV review | 2026-12-23 |
| Kiro review fixes (2026-12-23) | Local only: 062 retired; 121/122 guarded; 123 in `post-deploy/`; Help Chat length and per-caller limits; FAQ AI fallback removed; vendor name removed from screens; semester-rollover cron fails closed; stray files ignored | 2026-12-23 |
| Suggest Skills (PH-SEC-02) | Rebuilt in the working tree (`src/lib/skillSuggest/`, Skill Dictionary). Deploy status not recorded | 2026-12-22 |
| Open security findings | PH-SEC-04 (`/api/s3/view` no ownership check), PH-SEC-05 (env-page screenshot in git, unverified), PH-SEC-03 on AWS | 2026-12-22 |
| Tests | Jest suites under `src/**/__tests__` (2,523 passing on 2026-12-18 per Known Gaps PH-FN-05); Playwright 19 specs in `qa/tests` | 2026-12-18 |

## History — first AWS setup checks (2026-10)

| Item | State | Last checked |
|------|--------|----------------|
| Cortex | Built for Placement Hub. Not a copy of InternSafar’s context pack | 2026-10-19 |
| App then | Vercel + Supabase. AWS setup not started (since done: server 2026-10-21, see above) | 2026-10-19 |
| Homepage | `https://placementhub.online/` answered. `https://www.placementhub.online/` redirected | 2026-10-19 |
| InternSafar on the shared server | Process online, port 3000 only, current release markers present, Node 22 | 2026-10-19 |
| Disk on that server | About 16 GB free of 29 GB then; ~13 GB free after the 2026-12-08 cleanup | 2026-12-08 |
| Swap on that server | None at check time. The setup guide adds 4 GB swap when work starts. The server is not resized | 2026-10-19 |
| AWS guide | Placeholders only. Server backup instead of an RDS console snapshot. Rollback drops Placement Hub tables without CASCADE, then `sync_job_posting_is_visible` if it is unused. Filled-in values stay off GitHub | 2026-10-21 |
| File bucket | Checked from the server. No bucket policy, public access blocked, no CORS configuration. The repo file that allows public student reads (`s3-student-read.json`) is not applied | 2026-10-21 |
