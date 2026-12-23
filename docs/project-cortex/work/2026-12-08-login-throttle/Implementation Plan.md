# Plan — ship the sign-in throttle to AWS (2026-12-08)

Status: **Executed 2026-12-08.** See `Implementation Log.md` (section "AWS push"). Full plan: workspace `aws deploy/AWS-PUSH-PLAN-2026-12-08-ph-throttle.md`.

- **Ship:** git `398670d` (4 files: `auth.js`, `loginThrottle.js`, 2 tests). AWS app swap only (Path B).
- **Schema / backfill:** none. No new env var. Counts live in the memory of the single PM2 process.
- **Checked read-only before the push:** AWS code equalled `6b98e88` (0 mismatches over 1,247 files); the push changed exactly 4 files; nginx sets `X-Real-IP $remote_addr` for `app.placementhub.online`; AWS runs one fork process.
- **Decisions taken:** limits kept as shipped (10 per email, 50 per IP); one correct sign-in check on production, no pause test; the two older PH backups removed at the end (standing rule: keep live + newest backup).
- **Unlock any time:** `pm2 restart placementhub` clears all counts.
