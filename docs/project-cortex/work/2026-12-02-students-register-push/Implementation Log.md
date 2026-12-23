# Implementation Log — AWS push 2026-12-02 (executed)

Plan: `Implementation Plan.md` (+ workspace `aws deploy/AWS-PUSH-PLAN-2026-12-02-ph.md`, scripts in `aws deploy/push-2026-12-02-ph/`).

## Result

- **AWS:** executed 2026-12-02. Git `b11d1dc` (Register link in login card, Super Admin Students page + `GET /api/admin/students`, Newest/Oldest + Name sort wiring, filter menu widen, `createdAt` in list APIs).
- **Schema / backfill: none.** Migration tip stays 118.
- **Rollback folder:** `~/placementhub-old-20261202-1135` (previous rollback `~/placementhub-old-20261124-0432` kept, no prune needed).
- **InternSafar:** not restarted (PID `206368`, 0 restarts, before and after).
- **Vercel:** not touched in this pass. No git push (tree was already on `origin/main`).

## Schema check (read-only, live AWS DB, run twice: planning and again just before the swap)

- All 9 tables and every column the new code reads exist (`MISSING_TOTAL=0`).
- Real Students query shape ran: 11 active student rows.
- 21 active users, 0 with `email_verified_at` NULL. No account blank-fill needed.
- `menu_highlight_config` present, 1 row.

## Steps

1. Packed `git archive` of `b11d1dc` (prefix `placementhub/`, no `.env*`, no nested `internship-portal`): `placementhub-20261202-1644.tar.gz`, sha256 `F2B58E08…CF8D`, 54,146,803 bytes. File list compared with the 2026-11-24 pack: only tmp / bak / report files were absent; Students files added.
2. Upload checksum on server matched.
3. Edited marker checks in `block1-extract.sh` and `block3-swap.sh` (they asserted 11-24 files) to assert the Students route and page.
4. First build attempt was interrupted from the client. Live app was never touched. Orphaned `bash -s` + `npm ci` (staging cwd only) stopped, `~/placementhub-new` removed, then re-extracted and rebuilt with the build **detached** (`nohup`, log file) so a dropped connection cannot orphan it.
5. `BLOCK2_OK`, then swap by rename, `pm2 restart placementhub --update-env`, `pm2 save`.
6. Removed uploaded tar, temp build script and log, and the empty staging folder.

## Smoke (no sign-in, no mail)

| Check | Result |
|-------|--------|
| `/login` | 200 |
| `/api/admin/students` (no session) | 401 (route exists) |
| `/api/admin/colleges` (no session) | 401 |
| `/dashboard/admin/students` (no session) | 307 to sign-in (page exists) |
| `internsafar.com` | 200 |
| PM2 | `placementhub` online (PID 355348), `internsafar` online (PID 206368, 0 restarts) |
| New-process log | Only the SQLite experimental warning. Earlier "Failed to find Server Action" lines predate the restart |

## Not verified

- Signed-in checks: Students list loads and College filter works, Newest/Oldest and Name sorts, Register placement in the card. Needs a Super Admin sign-in. Do not use the 20 core accounts; use a genuine account (`qa/genuineAccounts.js`).
- Disk after: root 64% used, ~10.3 GB free.

## Process bug noted

`GET /api/admin/students` caps at 5,000 rows with no notice. AWS has 11 active students today, so not a problem yet.

## Pagination push (2026-12-02 evening, executed)

Fixes the process bug above. The silent `LIMIT 5000` is gone.

### Change (git `336a860`)

- `GET /api/admin/students`: `page`, `limit` (default 50, max 100, same as admin Colleges / Employers), `sort` (whitelisted `name_asc` / `name_desc` / `date_desc` / `date_asc`, `sp.id` tie-break), `collegeId` (UUID, 400 if invalid), `q` (server search, LIKE wildcards escaped). `LIMIT … OFFSET …` + separate `COUNT(*)` with the same filters. Response `{ students, total, totalAll, page, limit, sort, colleges }`; `total` is the real filtered count, `totalAll` the unfiltered active count, `colleges` the filter options (colleges that have active students).
- `src/app/dashboard/admin/students/page.js`: fetches one page (50) at a time; search (300 ms debounce), sort and College filter go to the server and reset to page 1; "Showing X–Y of N"; Previous / Next; jumps back if a page is past the end.
- `ExportCsvSplitButton`: `getRows` may return a Promise. Students export walks every page (100 per request) for the filtered or full scope.

### Verification

- Lint clean; local `next build` passed.
- Temp Jest test against the real route on the local DB (session mocked, every SQL asserted `SELECT`; deleted after): 8/8 — signed-out and wrong role 401; `total` = DB count (13); all 13 unique across pages of 5; page 2 no overlap; past-end page empty with right total; limit capped at 100; per-college totals match; unknown college empty, bad id 400; search finds a known student, `%` literal; `name_desc` is the reverse of `name_asc`; `date_desc` newest first; bad sort falls back.
- Vercel via `deploy.bat`: build id changed; `/login` 200, API 401 signed out, page 307 signed out.
- AWS: pack sha256 `C8D5BBA2…C91A` matched on server; schema re-check `MISSING_TOTAL=0`; detached build `BLOCK2_OK`; swap rollback `~/placementhub-old-20261202-1211`; `/login` 200, API 401, page 307, InternSafar 200; new process logged only the SQLite warning. Temp tar / script / log / staging removed.

### Not verified

- Signed-in Previous / Next, search, sort, College filter and CSV export in a browser (needs a genuine Super Admin, not a core account). With 11 (AWS) / 13 (local) students and 50 per page, the Previous / Next bar does not show yet; the paging path was exercised by the test at `limit=5`.
