# Email retry queue

Emails that cannot go out because the daily limit (`SMTP_DAILY_SEND_LIMIT`, default 30) is used up are stored and sent later, most urgent first. Every email sent through `sendMail` in `src/lib/mailer.js` passes through here.

| File | Role |
|---|---|
| `policy.js` | Priority per email type, waiting time, retry limits, error classification |
| `queue.js` | Capacity reservations, storing, claiming, retrying, recovery, admin actions |
| `validate.js` | Account, link, key and offer checks before a delayed send |
| `payload.js` | Encryption of stored content (key derived from `NEXTAUTH_SECRET`) |
| `trigger.js` | Background run after API responses, at most once a minute per instance |
| `reconcile.js` | Read-only report on emails missed before the queue existed |
| `notice.js` | Wording shown to the person whose action queued an email |

## Order and waiting time

| Priority | Emails | Waits up to |
|---|---|---|
| Critical (10, 15) | Password reset, then registration verification | 36 h, 72 h |
| High (20) | Approval, enrollment key, student welcome | 7 days |
| Important (30) | Rejection, offers, selection, interviews, drives | 5 days |
| Normal (50) | Anything not listed | 3 days |
| Low (70) | Registration received, bulk notices, confirmations | 2 days |

Within a priority the oldest goes first. A new email cannot take capacity owed to a waiting email of the same or higher priority.

Not queued: `*_yop_copy` copies, and emails whose caller reports the failure or keeps its own record (login support, manual shares, interview slot notices, guest confirmations, sponsorship receipts, college setup links, Bulk College Registration). A caller opts out with `queue: { skip: true }`.

## Guarantees

- **Capacity:** each send reserves a slot in `mail_send_slots` under one advisory lock.
- **Duplicates:** one live queued email per account and type (or per identical content). A newer link replaces a waiting one.
- **Retries:** up to 5, after 5 min, 30 min, 2 h and 6 h. Waiting for capacity uses no retry. A run stops after 3 failures in a row. Critical and High emails are also queued when the first send fails temporarily.
- **Interruptions:** a claim older than 10 minutes is recovered. Before sending began it returns to the queue. After sending began it is marked sent if a log proves it, otherwise `unknown` (Unconfirmed) and never resent automatically. Timeouts and 5xx replies are treated the same way.
- **Checks:** expired verification links are dropped. A password reset link that was never delivered is replaced by a fresh one-hour link, only while the original request is untouched, the password is unchanged and no newer request exists.
- **Content:** cleared once sent, cancelled or expired. Never returned by the API.

## Scheduling

- `GET|POST /api/cron/mail-queue` with `Authorization: Bearer $CRON_SECRET`. Vercel runs it daily at 00:05 UTC. AWS needs a crontab entry.
- `trigger.js` covers retries in between whenever the app receives API traffic.
- `MAIL_QUEUE_WORKER=off` stops automatic sending. `on` enables it outside production. Each host only sends what it queued (`scope`).

## Admin

`/api/admin/email-logs/queue` (Super Admin) backs the panel on Email Logs (`src/components/admin/MailQueuePanel.jsx`). `GET ?view=reconciliation` and `node scripts/mail-reconciliation-report.js` produce the report. Earlier missed emails are never sent automatically.

## Schema and tests

`db/migrations/133_mail_queue.sql`. Without it, `sendMail` behaves as before. Tests: `__tests__/`.

## Job-alert email context (2026-12-30, off by default)

`job_alert_notice` (Instant Job Alerts, `src/lib/jobAlerts/`) is **not queued** and has the lowest priority. It uses the capacity reservation but not the retry queue, and it is stricter than any other context. The flags live in `policy.js` (`STRICT_CONTEXTS`):

| Flag | Effect |
|---|---|
| `noSmtpFallback` | A provider failure never falls back to SMTP |
| `requireZepto` | Sent only through the approved provider API; skipped when it is not configured |
| `keepSlotOnUncertain` | An uncertain outcome keeps its capacity slot counted instead of releasing it |
| `exactRecipientOnly` | Skipped when a redirect, override or demo/bounce rewrite would change the recipient |

`reserveSlot(context, opts)` accepts optional `ceiling`, `state`, `guard`, `onGranted` and `timeoutsMs`, run inside the existing transaction and lock. Only the job-alert claim passes them; every other caller behaves exactly as before. `sendMail` accepts `queue.reservedSlotId` (a slot the caller already reserved, never reserved twice) and the pre-dispatch guards `abortSignal`, `deadlineAt` and `preSendCheck`. A handed-over slot is refused when migration 133 is missing.
