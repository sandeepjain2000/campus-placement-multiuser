# Email retry queue (2026-12-30)

**Status:** on Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` and GitHub `main`. AWS: authorised by the owner on 2026-12-30, not deployed when this was committed.

## Why

At the daily limit of 30, emails were skipped silently. On 2026-12-29 AWS skipped 99.

## What was built

Code and rules: `src/lib/mailQueue/README.md`.

- **Database:** migration 133 adds three tables. No existing table or row changes, so no backfill.
- **Scheduling:** `/api/cron/mail-queue`. Vercel runs it daily at 00:05 UTC, after the limit resets. AWS runs it from crontab every 5 minutes. A background run after API traffic covers the gaps.
- **Env:** reuses `CRON_SECRET` and `NEXTAUTH_SECRET`. `MAIL_QUEUE_WORKER` is optional and unset.

## Tests

- 453 Jest tests passed across 36 suites covering mail, registration, approval and student creation (1 pre-existing skip), including 22 for the queue: limit exhaustion, next-day recovery, priority order, concurrency, duplicates, expired links and interrupted sends.
- Production build and lint on the changed files passed.
- Isolated browser check as Super Admin: empty state, search, filter, retry, cancel, send now, log details, report and CSV, approval warning, mobile width. The cron route then sent queued verification, approval and enrollment key emails in priority order.

## Vercel test (08:48–08:50 UTC)

| Alias | Email | Path |
|---|---|---|
| `placementhubsupport+33` | Reset your password | Sent directly. A second request was queued and cancelled after its link was withdrawn |
| `placementhubsupport+32` | Reset your password | Requested twice, queued once, link aged, sent first with a fresh link |
| `placementhubsupport+34` | Your PlacementHub Account is Ready | Queued, sent second |
| `placementhubsupport+31` | PlacementHub — your data export is ready | Queued first, sent last |

Capacity was exhausted with temporary slot rows. With two slots free only the two most urgent went out. Stored content was encrypted and cleared afterwards. Only the expected 401 refusals reached `platform_error_logs`. Test accounts were removed. Inbox receipt is for the owner to confirm.

## Earlier missed emails

See `Reconciliation Report.md`.
