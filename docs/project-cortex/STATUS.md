# Status

Current state first; the 2026-10 setup checks are kept below as history. Sources: `domains/deployment.md`, `work/project-health/Known Gaps.md`, `git log`.

## Current (2026-12-24)

| Item | State | Last checked |
|------|--------|----------------|
| Cortex | Restructured to the InternSafar pack layout: `PROJECT_INDEX.md`, `FOLDER_STRUCTURE.md`, `domains/`, `workflows/`, `work/`. Today's product changes recorded | 2026-12-23 |
| GitHub `main` | Working tree pushed 2026-12-24 after the Vercel deploy. Product commit `86467ff`. Includes Job Search Preferences, Certifications Entry, and college onboarding with the token unset. Earlier split commits on top of cleaned `4b86861` remain. Owner-approved force-push on 2026-12-23 replaced `b08bad6` | 2026-12-24 |
| Local `main` | Matches GitHub `main` after the 2026-12-24 working-tree push | 2026-12-24 |
| Vercel | Working tree deployed with `deploy.bat` on 2026-12-24 (`dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`) after migration 126. Includes Job Search Preferences, Certifications Entry, and college onboarding with the token unset. Earlier the same day: form-control font inherit (`dpl_BUYtVrfjPEbAH6ENoPq38xuYGkg8`); search combobox and CSS font `@import` (`dpl_3LabRtVu3FdSgQALr2PLgcZ2Ac2S`); Certifications Entry (`dpl_8hw9Se5zKgiLUKzXWhkm8i2MXzdN`). `DEEPSEEK_API_KEY` set | 2026-12-24 |
| Shared Supabase database (local + Vercel) | Migrations through 123 applied (120 Job Tracker drafts, 121 CV reviews, 122/123 retention). **124 applied** (gender CHECK present; stored values `male`/`female`/null). **125 applied 2026-12-24** (`student_certifications` present). **126 applied 2026-12-24** (`preferred_job_titles` and `preferred_work_modes` present; existing 14 profiles left blank) | 2026-12-24 |
| AWS `app.placementhub.online` | Live on port 3001 beside InternSafar (3000). Code `6410734` plus three UI-only fixes (2026-12-23): help-panel wording, Feedback inbox wrapping, Feature Ideas title layout. Migrations through 119. Rollback `~/placementhub-old-20261223-1200`. Disk ~64% | 2026-12-23 |
| AWS backlog | 120; 121 → 122 → code → `post-deploy/123`; 124; 125; 126; `DEEPSEEK_API_KEY`; `CRON_SECRET`; `SANDBOX_DEFAULT_PASSWORD`; PH-SEC-01 env; PH-SEC-03 developer help rows; college onboarding Phase 2 pack prepared 2026-12-24, not deployed; `COLLEGE_ONBOARDING_API_TOKEN` still unset | 2026-12-24 |
| Application outcomes and alumni access (2026-12-23) | Vercel production 2026-12-23 (`campus-placement-ezcwa44xb`). On GitHub `main` in split commits. PH-FN-06 to PH-FN-10. CV review notice `cvreview-v5-2026-12-23`, Suggest Skills `skills-v2-2026-12-23`, AI search `v2-2026-12-23`. Vercel approves `cvreview-v5-2026-12-23,cvreview-v4-2026-12-16,cvreview-v3-2026-12-16` and `skills-v2-2026-12-23,skills-v1-2026-12-16`; CV review and Suggest Skills AI are available. `CRON_SECRET` is set on Vercel. SuperAdmin can approve the current consent notice on Platform Settings → CV review | 2026-12-23 |
| Kiro review fixes (2026-12-23) | On Vercel with the 2026-12-24 working-tree deploy: 062 retired; 121/122 guarded; 123 in `post-deploy/`; Help Chat length and per-caller limits; FAQ AI fallback removed; vendor name removed from screens; semester-rollover cron fails closed; stray files ignored. AWS still pending | 2026-12-24 |
| Suggest Skills (PH-SEC-02) | Rebuilt in the working tree (`src/lib/skillSuggest/`, Skill Dictionary). Deploy status not recorded | 2026-12-22 |
| Open security findings | PH-SEC-04 (`/api/s3/view` no ownership check), PH-SEC-05 (env-page screenshot in git, unverified), PH-SEC-03 on AWS | 2026-12-22 |
| Tests | Jest 2644 passing, 18 skipped (2026-12-24). Targeted Jest after migration 126: 70 passing. Playwright 20 specs in `qa/tests`, including `certifications-entry.spec.js`. Local `loginThroughUi` now waits for the login page to settle. Session Diagnostics rejection reports keep the reason; the 2026-12-24 Vercel working-tree deploy includes that payload | 2026-12-24 |
| Job Search Preferences | Migration 126 applied to the shared database 2026-12-24. Deployed to Vercel the same day with `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`. AWS not deployed; AWS still needs 126 with its code pack | 2026-12-24 |
| Certifications Entry | Migration 125 applied to the shared database. Deployed to Vercel 2026-12-24, including the search combobox, the form-control font inherit fix, and the later working-tree redeploy `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`. AWS not deployed; AWS still needs 125 with its code pack | 2026-12-24 |
| College onboarding Phase 2 | On Vercel after `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`, including the simplified completion form and PH-UI-35. Local and Vercel `GET/POST /api/integrations/college-onboarding/registrations` return 503 `integration_disabled` with `COLLEGE_ONBOARDING_API_TOKEN` unset. AWS `/register/complete` and the onboarding API still return 404. A Phase 2-only AWS pack is prepared at `aws deploy/push-2026-12-24-college-onboarding/` and is not deployed. `COLLEGE_ONBOARDING_API_TOKEN` remains unset locally, on Vercel and on AWS. Live AWS schema through 119 already has the columns that code needs. Read-only AWS check 2026-12-24 of the 18 BIZATHON colleges did not write the database | 2026-12-24 |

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
