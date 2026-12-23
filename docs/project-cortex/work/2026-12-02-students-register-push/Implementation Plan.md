# AWS push — Register in card, SA Students, sort fixes (plan only, 2026-12-02)

Status: **Plan only. Not executed.** No AWS change, no push, no Vercel deploy until the owner says go.

Full plan: workspace `aws deploy/AWS-PUSH-PLAN-2026-12-02-ph.md`.

## Summary

- Ship `main` `b11d1dc` (diff `0189596..b11d1dc`, 29 files) to `app.placementhub.online`, Path B.
- Includes: Register link inside the login card, Super Admin Students page + `GET /api/admin/students`, Newest/Oldest + Name sort wiring, filter menu widen, `createdAt` in list APIs.
- **Schema: none.** Migration tip stays 118. **Backfill: none.** No new env names.
- **Verified on live AWS DB 2026-12-02 (read-only):** all 9 tables / every column the new code reads exist (`MISSING_TOTAL=0`); Students query runs (11 rows); 21 active users, 0 unverified. Script: `aws deploy/push-2026-12-02-ph/schema-check.sh`. Re-run just before the swap.
- Known gap: Students API caps at 5,000 rows with no notice. Not a blocker.

## Open questions for the owner

1. AWS only, or `deploy.bat` for Vercel first so both match?
2. Ship `b11d1dc` as-is?
3. Prune oldest `placementhub-old-*` if disk is tight?

## Log

Create `Implementation Log.md` here when executing.
