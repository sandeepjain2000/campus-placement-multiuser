# Email retry queue (2026-12-30)

**Status:** on Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` and GitHub `main`. Live on AWS as `20261230-mail-queue` (2026-12-30), with migration 133 and a crontab entry every 5 minutes.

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

Capacity was exhausted with temporary slot rows. With two slots free only the two most urgent went out. Stored content was encrypted and cleared afterwards. Only the expected 401 refusals reached `platform_error_logs`. Test accounts were removed. Inbox receipt confirmed 2026-12-30 by a Gmail check of `placementhubsupport@gmail.com` (`in:anywhere`, individual messages): 4 of 4 received once, none in Spam, order +33, +32, +34, +31 (Gmail times 2:18:03, 2:18:58, 2:19:01, 2:19:58 PM IST), no test-related bounce. The one bounce notice found was dated 29 Dec and unrelated.

## Earlier missed emails

See `Reconciliation Report.md`.

## AWS

- **AWS:** `20261230-mail-queue`, live 2026-12-30 09:07 UTC. The `20261230-bulk-registration` tree plus only the email retry queue from `7615144` (13 files added, 17 modified). Scripts: workspace `aws deploy/push-2026-12-30-mail-queue/` and `~/push-2026-12-30-mailq/`.
- **AWS schema:** backup `~/ph-db/ph_backup_20261230-0907.dump` (91 tables), then migration 133 before the swap. No backfill; 268 delivery log rows unchanged. `~/ph-db/ph-tables.txt` now lists 94 tables. No env change.
- **AWS schedule:** crontab `*/5 * * * * /bin/bash /home/ubuntu/placementhub-mail-queue-cron.sh`. It reads `CRON_SECRET` from the live `.env` and logs only active or failed runs to `~/placementhub-mail-queue-cron.log`.
- **AWS checks:** public pages 200, admin pages redirect to `/login`, protected APIs 401, authorised cron run 200, reconciliation report found 33 emails. InternSafar was not restarted. No signed-in check and no test email on AWS.
- **AWS rollback:** `bash ~/push-2026-12-30-mailq/rollback.sh 20261230-0907`. It removes the crontab entry, restores `~/placementhub-old-20261230-0907` and leaves the tables. Waiting emails then stay unsent.
