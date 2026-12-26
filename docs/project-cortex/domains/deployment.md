# Domain: Deployment

## Responsibility

AWS setup and every push since, and Vercel deploy rules.

## Central sources

| Path | Role |
|------|------|
| `deploy.bat` | Vercel deploy |
| `push-vercel-env.ps1` | Vercel env values |
| `STATUS.md` | Current versions on each host |
| `domains/push-checklist.md` | What must ship with the next push |

## Confirmed behaviour

AWS first-time setup — plan for 2026-10-19.

Current state is in `STATUS.md`: AWS live on `6410734` plus three UI-only fixes (`20261223-ui`, 2026-12-23); Vercel still the travel deploy `dpl_5AaX7TZHm6X5N7aDfRYy4FiD3DxB` until the SWC build fix ships. Shared database has migrations 128 and 129. GitHub `main` is `256e4c4`.

## UI-only AWS release (2026-12-23) — executed on AWS only

Pack: `aws deploy\push-2026-12-23-ph-ui\placementhub-20261223-ui.tar.gz` (sha256 `C67E3BCD…4EF2`). Base is live `6410734`. Only these source files differ from the previous live tree:

- `src/components/DocumentationHelpWidget.jsx` — Help panel description no longer says "like Cursor on docs/help".
- `src/app/dashboard/admin/feedback/page.js` — Title and From cells wrap so long feedback text stays in its column.
- `src/app/component-styles.css` — `.feature-ideas-body` is a full-width column so the idea title is not clipped.

App swap only. No SQL. InternSafar was not restarted. Rollback folder `~/placementhub-old-20261223-1200`. The same three UI edits are also in the local working tree. Later local work (clarifications fallback, college reports) was not shipped to AWS. Certifications Entry went to Vercel on 2026-12-24 after migration 125 on the shared database. AWS still needs 125 with its code pack. A normal app rollback leaves `student_certifications` in place. Migration 126 was applied to the shared database on 2026-12-24 and Job Search Preferences went to Vercel the same day. AWS still needs 126 with its code pack. A normal app rollback leaves the 126 columns. Not interested went to Vercel on 2026-12-26 after migration 127 on the shared database (`dpl_3fSeemNz6T4GCV6wYV7Txh7U1QXw`). Later the same day the working tree, including PH-FN-23, was redeployed as `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6`. AWS still needs 127 with its code pack. A normal app rollback leaves `student_opportunity_exclusions`.

## College onboarding pack (2026-12-24) — prepared, not deployed

Pack: `aws deploy\push-2026-12-24-college-onboarding\placementhub-20261224-college-onboarding.tar.gz` (sha256 `03A7D0D7…AC64C`). Base is live `6410734` plus `20261223-ui`. Schema through 119. No migration. Compared with live `src`, exactly 15 paths change: the college onboarding API and completion form, registration lock, setup-pending guards, simplified verification redirect, and PH-UI-35. Unrelated local work, including the later middleware alumni change and the data-entry student-file rewrite, is not in the pack. Token is added on the server only after an authorised swap. AWS deploy is not authorised. Live 2026-12-24: AWS still 404 for the onboarding API and `/register/complete`. Vercel working-tree deploy `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF` includes the onboarding routes and still returns 503 `integration_disabled` with the token unset. Rollback is the Path B folder restore; see that pack’s `ROLLBACK.md`.

Historical first-time note: **server setup finished on 2026-10-21.** The runnable steps are the Word guide. Do not change `@` or `www`.

## What must stay up

- `https://placementhub.online/` keeps showing the existing homepage.
- `https://www.placementhub.online/` keeps its current DNS. On 2026-10-19 it redirected and the apex name answered.
- InternSafar stays online on port 3000. Do not restart it, stop all processes, reboot, or resize the server.
- The guide is not published on the homepage. It stays in the repo and in Downloads.

## Where it runs

It will be the same server, and it will be the same database and the same EC2. The only thing different is the domain: `https://app.placementhub.online/`.

- InternSafar: existing public address → Nginx → port 3000.
- Placement Hub: subdomain → the same public address → Nginx → port 3001.
- Nginx chooses by the requested name.
- One new A record, for the subdomain only, in Namecheap (Domain List → Manage `placementhub.online` → Advanced DNS). Host is the label only, such as `app`. Value is the existing address, written in the guide as `<ELASTIC_IP>`.
- Do not change `@`, `www`, or the nameservers. Do not also add the name in Route 53.

The owner does not need a new AWS account login for these steps. Namecheap is required for the DNS record. Secret values are typed on the server, not into this file.

File storage stays on the bucket Placement Hub already uses on Vercel. InternSafar uses that same bucket. Do not create a new bucket, and do not change its policy or CORS for this setup. Checked from the server on 2026-10-21: no bucket policy, public access blocked, no CORS configuration. `s3-student-read.json` is not applied. Leave the bucket as it is.

## Order of work

1. Leave the homepage DNS alone.
2. Use `https://app.placementhub.online/`.
3. Use the existing server. No second public IP.
4. Own folder and settings. The public URL is `https://app.placementhub.online/`. Pack the commit `git log -1` prints on `main`. Do not pack `dd6e3a5`.
5. Create Placement Hub tables. Do not copy Supabase rows yet.
6. Scan Supabase. Copy every row only if the only accounts left are the core accounts the owner lists, and every activity count is zero. If that is not true, stop.
7. Build with extra swap memory. Do not resize.
8. Start Placement Hub on port 3001 beside InternSafar on 3000.
9. Add the one Namecheap A record.
10. Turn on HTTPS for the subdomain only.
11. Check the subdomain app, the homepage, and InternSafar.

## Server check before starting (read-only, 2026-10-19)

| Check | Result |
|-------|--------|
| InternSafar process | Online. Only port 3000 is listening. Port 3001 is free |
| Release | Live app contains the current release markers (“Finish internship”, “Currently hired”). Node is 22 |
| Disk | About 16 GB free of 29 GB. The guide’s minimum is 3 GB free |
| Swap | Off. Add the guide’s 4 GB swap when setup starts. Do not resize |
| Homepage and InternSafar | Both answered |

### Old project copies — decision

The home folder has the live app, the latest upload archive, and **five** older full copies of the InternSafar app (about 1.1 GB each). The newest old copy is the rollback copy from today’s InternSafar deploy. **Keep it.**

The four older copies are redundant project code. They are not required for Placement Hub, and they are not filling the disk. **Do not delete them before setup.** Database JSON backups are small. Settings backups are tiny and must not be copied into git. Leave both.

Before any Placement Hub change, take one dump of the current database on the server. That is the baseline. It is not an RDS console snapshot. Do not restore it to undo Placement Hub. A Placement Hub-only dump is taken only after those tables exist, and before their data is loaded. Do not thin older backups first.

## Data and undo

- Schema comes from the Supabase table list in the guide, not from replaying every migration.
- After a full copy, still reset platform settings, because the copied row is QA data.
- Do not also insert a SuperAdmin or load a reference-only file after a successful full copy.
- Rollback removes only Placement Hub: subdomain DNS, its Nginx site, its process, its schedule line, and its tables.
- Do not restore the whole database snapshot. That would roll InternSafar back too.
- Do not use `DROP TABLE ... CASCADE`. The guide checks foreign keys and views first, then drops only Placement Hub tables inside one transaction. It then drops `sync_job_posting_is_visible` if nothing else still uses it. If the drop fails, nothing is committed.
- Leave the swap file, a shared file bucket, and any key that InternSafar or the homepage still uses.
- Keep the renamed code folder (`chmod 700`) until the checks pass. It contains settings.
- Confirm InternSafar’s table list, its user count, and a real sign-in. A homepage response alone is not enough.

The drop script has not been run. Placement Hub’s tables are on the shared database as of 2026-10-21. They hold reference lists and one Super Admin, `admin@placementhub.com`. The other Placement Hub accounts were not copied. InternSafar’s tables and accounts were left as they were. Do not run the drop script unless the owner asks to remove Placement Hub.

## GitHub

The guide already on GitHub uses placeholders and has no secrets. Its rollback text is older than the file on this PC and in Downloads.

If Ctrl+H is used to put real values into the guide, that updated file is not pushed.

## Vercel

PlacementHub and InternSafar deploy to different Vercel accounts. A GitHub push does not deploy PlacementHub.

Run `deploy.bat` in this folder. It reads `.env.vercel.local` and deploys as `lawcarelegal20-6778`. Do not run `vercel` yourself, and do not keep or read `.vercel\project.json`. InternSafar uses the sibling folder’s `deploy.bat` and the account `placementhubsupport-7197`.

**Env values on Vercel (2026-12-14):** do not add them in the dashboard. Put the keys in `.env.vercel.production.local` (gitignored), run `push-vercel-env.ps1` in this folder (same token, account and project checks as `deploy.bat`; prints names only), then run `deploy.bat`. Steps: `ai-opportunity-search.md` → "Vercel env values".

`/` opens the sign-in page on AWS, Vercel, and local. The old Vercel demo landing is saved at `saved-demo-landing/page.js` and is not served.

## Next sync push (2026-11-02)

Plan + log: `work/2026-11-02-env-sync-push/`.

- **AWS:** executed 2026-11-02 — commit `4ed6263…`, additive `project_attachments` (`117`), no account backfill. Old app: `~/placementhub-old-20261102-1206`.
- **Vercel:** not executed in that pass. Still use `deploy.bat` only when the owner asks.

## AWS app push (2026-11-06) — executed

Plan + log: `work/2026-11-06-published-desc-push/` (+ workspace `aws deploy/AWS-PUSH-PLAN-2026-11-06-ph.md`).

- **AWS:** executed 2026-11-06 — commit `657ea3e` (published description-only save fix). **No schema / no backfill.** Old app: `~/placementhub-old-20261106-1154`.
- **Vercel:** not executed in that pass.

## AWS catch-up from Vercel (2026-11-13) — executed

Plan + log: `work/2026-11-13-aws-catchup/` (+ workspace `aws deploy/push-2026-11-13-ph/`).

- **AWS:** executed 2026-11-13 — app pack of working tree matching Vercel (register/verify/mail, browse-gate messaging, related UI). **No schema / no backfill** (migration tip still `117`). Old app: `~/placementhub-old-20261113-1147`.
- **Env:** did not copy Vercel `OUTBOUND_EMAIL_OVERRIDE`; AWS `testEnvironment` remains **No**.
- **Disk note:** EC2 root was tight after swap; safe cache/tmp reclaim left ~3G free. Older `placementhub-old-*` folders still present.

## AWS Active-status + import template (2026-11-14) — executed

Plan + log: `work/2026-11-14-active-status-push/` (+ workspace `aws deploy/push-2026-11-14-ph/`).

- **AWS:** executed 2026-11-14 — git `c988cf2` (college Active vs inactive-admin heal + Pending approval UI + student import template sample). **No schema / no blank-fill.** Old app: `~/placementhub-old-20261114-1137`.
- **Data:** runtime heal flipped 6 college tenants off when no active college admin (not a schema backfill).
- **Vercel:** same product already live from earlier `deploy.bat` the same day.
- **Disk note:** root ~97% after swap; tar removed; older `placementhub-old-*` still present.

## AWS CSV Sections ignore + Verified Yes (2026-11-18) — executed

Plan + log: `work/2026-11-18-csv-sections-push/` (+ workspace `aws deploy/push-2026-11-18-ph/`).

- **Vercel + AWS:** executed 2026-11-18 — git `02055bf` (ignore Sections on student CSV import; template Verified sample Yes). **No schema / no blank-fill.** Old app: `~/placementhub-old-20261118-0942` (later removed before evening push).
- **InternSafar:** not restarted (PID unchanged).

## AWS titles + create attachments (2026-11-18 evening) — executed

Plan + log: `work/2026-11-18-titles-attachments-push/` (+ workspace `aws deploy/push-2026-11-18-ph-titles/`).

- **AWS:** executed 2026-11-18 ~17:48 IST — git `9b4d38d` (truncation title tooltips; project attachments on create). **No schema / no blank-fill.**
- **Disk:** removed older `~/placementhub-old-20261118-0942` before swap; new rollback `~/placementhub-old-20261118-1218` only.
- **InternSafar:** not restarted (PID `206368`).

## AWS proxy login + menu highlight 118 (2026-11-24) — executed

Plan + log: `work/2026-11-24-proxy-login-push/` (+ workspace `aws deploy/push-2026-11-24-ph/` / `AWS-PUSH-PLAN-2026-11-24-ph.md`).

- **GitHub:** `0189596` Super Admin proxy login (pushed to `main` before AWS).
- **Schema:** additive **118** `menu_highlight_config` (table was missing on AWS). **No account blank-fill.**
- **AWS:** Path B staging build → rename-swap. Rollback `~/placementhub-old-20261124-0432` (kept prior `20261118-1218`; disk ~55% so prune skipped).
- **InternSafar:** not restarted (PID `206368` unchanged).
- **Vercel:** proxy login already live from earlier `deploy.bat`.

## AWS Register in card + SA Students + sort fixes (2026-12-02) — executed

Plan + log: `work/2026-12-02-students-register-push/` (+ workspace `aws deploy/push-2026-12-02-ph/` / `AWS-PUSH-PLAN-2026-12-02-ph.md`).

- **AWS:** executed 2026-12-02 — git `b11d1dc` (Register link inside login card, Super Admin Students page + API, Newest/Oldest + Name sort wiring, filter menu widen, `createdAt` in list APIs). **No schema / no blank-fill.** Migration tip stays 118. Live AWS DB checked read-only twice (all columns the new code reads exist; 21 active users, 0 unverified).
- **Rollback:** `~/placementhub-old-20261202-1135` (prior `20261124-0432` kept; disk 64% after, no prune needed).
- **Build:** run detached (`nohup` + log) after a client interrupt left an orphaned `npm ci`; orphan stopped and staging rebuilt from scratch. Use this pattern for long builds.
- **InternSafar:** not restarted (PID `206368`).
- **Not verified:** signed-in Students list / sorts / Register placement (needs a genuine Super Admin sign-in, not a core account).
- **Vercel:** not touched in this pass.

## Students server-side pagination (2026-12-02 evening) — executed

Log: `work/2026-12-02-students-register-push/Implementation Log.md` (section "Pagination push"). Scripts: workspace `aws deploy/push-2026-12-02-ph-paging/`.

- **Change:** `GET /api/admin/students` takes `page`, `limit` (max 100), `sort`, `collegeId`, `q`; `LIMIT/OFFSET` + separate `COUNT(*)`; returns `{ students, total, totalAll, page, limit, sort, colleges }`. Students page pages on the server (50 per page, Previous/Next); CSV export fetches every page. Replaces the silent `LIMIT 5000`.
- **Order:** local (build + temp route test, 8/8) → Vercel `deploy.bat` → AWS Path B → GitHub.
- **Git:** `336a860`. **Schema / backfill: none** (live AWS DB re-checked read-only first).
- **AWS:** rollback `~/placementhub-old-20261202-1211`. Disk 72% after the swap (~8 GB free).
- **Cleanup (same day, owner asked):** removed the two older PH rollbacks `~/placementhub-old-20261202-1135` and `~/placementhub-old-20261124-0432` (~4.8 GB). Checked first that no process, crontab or nginx config used them. Kept: live `~/placementhub`, newest PH rollback `~/placementhub-old-20261202-1211`, live `~/internship-portal`, InternSafar rollback `~/internship-portal-old-20261104115812` (not touched). Disk 72% → **55%, 13 GB free**. Both apps kept the same PIDs, no restart.
- **InternSafar:** not restarted (PID `206368`).

## Approval status fix + migration 119 (2026-12-02 / 03) — executed

Log: `work/2026-12-02-approval-status/Implementation Log.md`. Plan: workspace `aws deploy/AWS-PUSH-PLAN-2026-12-02-ph-approval-status.md`.

- **Change:** git `bfc8c0e`. New registrations no longer show "Reactivate"; deactivated accounts no longer show "Pending approval" or appear in Onboard colleges & employers.
- **Schema:** migration **119** (`users.registration_approved_at` + trigger), additive. **Blank-fill:** local/Vercel 39 rows, AWS 8 rows (active college admins / employers), by a temporary script removed afterwards.
- **Order:** local DB → Vercel → GitHub → AWS DB → AWS Path B.
- **AWS rollback:** `~/placementhub-old-20261203-1230` (also kept `20261202-1211`). Disk 63% after. InternSafar not restarted (PID `206368`).
- **DB rollback if ever needed:** `DROP TRIGGER trg_users_registration_approved_at ON users;` stops stamping; the column is ignored by older code.
- **Cleanup (2026-12-03, owner asked):** removed older PH rollback `~/placementhub-old-20261202-1211` after checking nothing used it. Kept live `~/placementhub` + newest rollback `~/placementhub-old-20261203-1230`; InternSafar folders untouched. Disk 63% → 55% (13 GB free). Checked same day: no temp fill files left on EC2, no accounts created on AWS since 2026-11-20 (no test accounts), new PH process logged only the SQLite startup warning.

## CSP + logo rehost security (2026-12-04) — executed

Log: `work/2026-12-04-security-csp-logo/Implementation Log.md`. Plan: workspace `aws deploy/AWS-PUSH-PLAN-2026-12-04-ph-security.md`. Scripts: `aws deploy/push-2026-12-04-ph-security/`.

- **Change:** git `a6bed5f` (docs tip `f0490e8`). Tight CSP (self + S3 only), HSTS on static, SSRF-safe logo rehost, inline styles → `component-styles.css`.
- **Schema / backfill: none.** S3 env already present on EC2.
- **Order:** GitHub + Vercel first (same session), then AWS Path B.
- **AWS:** rollback `~/placementhub-old-20261204-1202` (kept `20261203-1230`). Disk ~64% after. InternSafar not restarted (PID `206368`).
- **Verify:** login 200; CSP has no bare `https:` in img/connect; no logo/CSP errors in PM2 log (only pre-existing Server Action / JWT / SQLite noise).

## Sign-in throttle (2026-12-08) — executed on GitHub, Vercel and AWS

Log: `work/2026-12-08-login-throttle/Implementation Log.md`.

- **Change:** git `398670d`. 10 failed sign-ins per email or 50 per IP in 15 minutes pause further attempts for that email or IP. In-memory counts, **no schema change, no backfill**.
- **Shipped:** GitHub `main`, Vercel (`deploy.bat`) and **AWS Path B** (app swap only, no SQL, no backfill). Packed `6410734` (same code as `398670d`); sha256 `2C4A5853…2962`; live folder equals GitHub HEAD on all 1,250 code files (0 mismatches).
- **AWS rollback:** `~/placementhub-old-20261208-1050` (newest backup). Removed the two older backups `~/placementhub-old-20261203-1230` and `~/placementhub-old-20261204-1202` and the empty `~/placementhub-new` left by the 4 Dec push. Disk 64% → 56% (13 GB free). InternSafar not restarted (PID `206368`). New PH process logged only the SQLite startup warning.
- **Unlock any time:** `pm2 restart placementhub` clears all throttle counts (sessions stay signed in).
- **Note for deploys:** `deploy.bat` makes the Vercel CLI rewrite `.env.local` each run. Check it still has its keys (`DATABASE_URL`, `NEXTAUTH_*`) after a deploy.

## Vercel build OOM (2026-12-26) — SWC forced; deploy pending

- **What failed:** two `deploy.bat` attempts after GitHub `256e4c4`. Vercel log: `Disabled SWC as replacement for Babel because of custom Babel configuration "babel.config.js"`, then `Next.js build worker exited` with `SIGKILL` and an Out of Memory report. Production stayed on `dpl_5AaX7TZHm6X5N7aDfRYy4FiD3DxB`.
- **Cause:** `babel.config.js` exists for Jest. Next treats it as an app Babel config, turns SWC off, and compiles with Babel. That path filled the 8 GB Vercel build machine. Retrying the same tree could not change that.
- **Fix in tree:** `next.config.mjs` sets `experimental.forceSwcTransforms`, `webpackMemoryOptimizations` and `webpackBuildWorker`. Jest still uses `babel.config.js`.
- **Local proof:** `next build --webpack` listed those three experiments, did not print the SWC-disabled warning, compiled in 48s, and generated 188 static pages. Targeted Jest 77 passing. `.env.local` still 25 keys.

## Shared database migrations 128 and 129 (2026-12-26)

- **Rule:** do not deploy code that writes a new column until that column exists on the database the host uses. Travel code had already been on Vercel without 128; job-type saves on local returned 503 without 129.
- **Schema:** applied `128_student_willing_to_travel.sql` then `129_student_preferred_job_types.sql` to the shared Supabase database with `node scripts/db_exec_sql_file.js`. Preview before apply: both columns absent; 127 table present; 14 profiles. After apply: `willing_to_travel` boolean nullable, no default; `preferred_job_types` `TEXT[]` nullable, no default; all 14 rows `NULL`. No blank-fill. AWS was not touched.
- **Local check after apply:** restarted `next dev` so `hasColumn` was not cached as missing. alias2 PUT of job types Full-time / Internship / Contract and travel Yes returned 200 and GET persisted both. Preferences UI Save section showed Profile saved and Full-time, with no 503 and no unhandled-rejection toast. alias2 job types were restored to empty afterwards. Verified stayed false; Branch stayed null.
- **AWS:** still needs 128 and 129 with the matching code pack. A normal app rollback leaves both columns.

## Extended job preferences (2026-12-26) — local code; 129 applied on shared database

- **Schema:** `129_student_preferred_job_types.sql` applied 2026-12-26. See the 128/129 section above.
- **Missing 129 (other hosts):** GET maps job types to `[]`; a non-empty save returns 503 and does not write other preference fields; omitted or empty job types still allow other profile saves.
- **Migration fixtures:** both 128 and 129 absent; only 128; only 129; both present. Isolated Postgres was unavailable (`PH_ISOLATED_TEST_DATABASE_URL` unset, local 5432 closed), so the four combinations used mocked `hasColumn` fixtures.

## Willingness to travel (2026-12-26) — Vercel code; 128 applied afterwards

- **Schema:** `128_student_willing_to_travel.sql` applied 2026-12-26, after the earlier Vercel deploy that shipped the travel UI without the column.
- **Deploy:** first `deploy.bat` attempt failed because the Vercel build worker was killed (`SIGKILL`). The retry succeeded: account `lawcarelegal20-6778`, production READY `dpl_5AaX7TZHm6X5N7aDfRYy4FiD3DxB`, aliased to `https://campus-placement-omega.vercel.app`. GitHub was not pushed. No `.vercel` folder left.
- **`.env.local` after deploy:** same 25 names; `DATABASE_URL`, `NEXTAUTH_SECRET` and `NEXTAUTH_URL` still present.
- **Smoke at that deploy:** `/` redirected to `/login`. alias2 GET profile returned travel `null` and relocate `true`. Preferences showed Willing to travel, Not specified, helper text and Willing to relocate. Internships loaded. No Yes/No save, apply, or mail.
- **Missing 128 (while it was absent):** GET still works; Yes/No save returns 503; omitted or Not specified travel still allows other profile saves.

## PH-FN-23 and Not interested redeploy (2026-12-26) — Vercel only

- **Deploy:** `deploy.bat` (`deploy.ps1`), account `lawcarelegal20-6778`, production READY `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6`, aliased to `https://campus-placement-omega.vercel.app`. No new migration. GitHub was not pushed. No `.vercel` folder left.
- **`.env.local` after deploy:** same 25 names; `DATABASE_URL`, `NEXTAUTH_SECRET` and `NEXTAUTH_URL` still present.
- **Smoke:** `/` redirected to `/login`. Signed-out POST `/api/student/opportunity-exclusions` returned 401. alias2 internships and drives, plus4 projects, and alias3 alumni jobs showed Hidden opportunities (1). Applied internship and alumni-job rows had no Not interested. PH-FN-23 CSV probes returned 422 and the review sessions were deleted. No hide, apply, or mail on those accounts.
- **AWS: not done.** Needs the code pack. PH-FN-23 has no schema change. Not interested still needs migration 127 on AWS.

## Not interested (2026-12-26) — shared database + Vercel only

- **Schema:** migration `127_student_opportunity_exclusions.sql` applied to the shared Supabase database with `node scripts/db_exec_sql_file.js`. Preview before apply: table missing. After apply: table, kind/target checks, unique student+drive and student+job, and student index present. Re-run was safe. Row count 0 after isolated QA cleanup. AWS was not touched.
- **Deploy:** first `deploy.bat` attempt failed because the Vercel build worker was killed (`SIGKILL`). The retry succeeded: account `lawcarelegal20-6778`, production READY `dpl_3fSeemNz6T4GCV6wYV7Txh7U1QXw`, aliased to `https://campus-placement-omega.vercel.app`. The production build includes `/api/student/opportunity-exclusions`. GitHub was not pushed. No `.vercel` folder left.
- **`.env.local` after deploy:** same 25 names; `DATABASE_URL`, `NEXTAUTH_SECRET` and `NEXTAUTH_URL` still present.
- **Smoke:** `/` redirected to `/login`. Signed-out POST `/api/student/opportunity-exclusions` returned 401. alias2 internships and alias3 alumni jobs loaded with Hidden opportunities; applied rows had no Not interested. No hide, apply, or mail on those accounts.
- **AWS: not done.** Needs the code pack and migration 127. A normal app rollback must leave `student_opportunity_exclusions` in place.

## Certifications Entry (2026-12-24) — shared database + Vercel only

- **Schema:** migration `125_student_certifications.sql` applied to the shared Supabase database with `node scripts/db_exec_sql_file.js`. Preview before apply: table missing. After apply: table, seven CHECK constraints, student FK, and `(student_id, sort_order)` index present. Row count 0 after smoke restore. AWS was not touched.
- **Deploy:** `deploy.bat` (`deploy.ps1`), account `lawcarelegal20-6778`, production READY `dpl_8hw9Se5zKgiLUKzXWhkm8i2MXzdN`, aliased to `https://campus-placement-omega.vercel.app`. Later the same day, search combobox and CSS font `@import` fix: `dpl_3LabRtVu3FdSgQALr2PLgcZ2Ac2S`. Later again, native form controls inherit the app font: `dpl_BUYtVrfjPEbAH6ENoPq38xuYGkg8`, same alias. Working-tree redeploy after migration 126: `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`. GitHub `main` now has that tree (product commit `86467ff`). No `.vercel` folder left.
- **`.env.local` after deploy:** same 25 names; `DATABASE_URL`, `NEXTAUTH_SECRET` and `NEXTAUTH_URL` still present. Backup `.local-secrets/campus-placement-multiuser.env.local.bak-2026-12-24-pre-font-inherit-vercel`.
- **Smoke:** `/` redirected to `/login` with the sign-in form. Five new APIs returned 401 signed out. Alias accounts alias1–alias5 covered employer, student, alumni, college admin and committee. SuperAdmin catalogue was not signed in (`QA_SUPER_ADMIN_EMAIL` unset). Core accounts were not used. A smoke save on alias2 was restored to zero certifications and the profile was re-verified.
- **AWS: not done.** Needs the code pack and migration 125. A normal app rollback must leave `student_certifications` in place.

## Job Tracker + AI opportunity search (2026-12-14) — Vercel only
- **Change:** working tree (uncommitted; GitHub does **not** match Vercel until the owner approves a commit and push). Job Tracker, AI opportunity search, alumni salary label fix (per year).
- **Env:** `DEEPSEEK_API_KEY` pushed to Vercel Production with `push-vercel-env.ps1` (HTTP 201, confirmed present). Privacy notice and help text approved by the owner the same day.
- **Schema:** migration `120_student_application_drafts.sql` present on the Supabase database local uses (read-only check, table + 4 indexes). Per the env-sync plan Vercel uses Supabase too; same instance not separately confirmed.
- **Deploy:** `deploy.bat` (`deploy.ps1`), ready in 4 min, aliased to `https://campus-placement-omega.vercel.app`. `/` and `/login` 200 with the sign-in form, no demo landing; interpret API 401 without sign-in. No `.vercel` folder left.
- **`.env.local` after deploy:** same 21 names; only `VERCEL_OIDC_TOKEN` changed (backup `.local-secrets/campus-placement-multiuser.env.local.bak-2026-12-14-pre-vercel-env`).
- **AWS: not done.** Needs the code pack, migration 120 and `DEEPSEEK_API_KEY` in the server env.
