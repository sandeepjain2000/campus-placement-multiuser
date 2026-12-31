# `src/lib/jobAlerts/` — Instant Job Alerts

Targeted alerts when a college approves a drive, internship, project, hackathon or alumni job, and an optional, pilot-only email that says "you have new alerts". Context and decisions: `docs/project-cortex/domains/job-alerts.md`. Spec: `.kiro/specs/instant-job-alerts/` in the workspace.

**Default state: everything is off.** No campus has a mode, the platform email switch is disabled, and no email can be sent from any local, preview or test runtime. Email also needs the owner's separate approval (D12).

| File | Role |
|---|---|
| `process.js` | `handleApproval`, the one entry point called by the three college approval routes. Never throws on the new path. |
| `config.js` | Campus state read with three outcomes (installed, not installed, read failure), the platform email switch, readiness, and `jobAlertEmailRuntimeAllowed` (Vercel production only, plus a locked isolated-test exception). |
| `limits.js` | Caps, ceiling, timeouts and the worst-case timeline tied to the routes' `maxDuration`. |
| `cutover.js` | The conservative cutover rule and the prior-visibility evidence check. |
| `activation.js` | Changing a campus mode: one transaction, snapshot (`baseline` and `armed`), activation time last. |
| `recipients.js` | Opportunity re-check and set-based recipient selection (a fixed number of queries). |
| `deliver.js` | Alert wording and links, and the single statement that writes the ledger and the notification. |
| `claim.js` | Email eligibility, the atomic capacity claim (inside the existing `reserveSlot` transaction), the pre-send revalidation, attempt settlement. |
| `emailJob.js` | The post-response job: once per event, sequential, start limit, per-send cancellation, circuit breaker. |
| `pilot.js` | Owner-confirmed pilot recipients: address hash, masking, address validation, the limit of three. |
| `preferences.js` | A pilot user's own email switch. |
| `adminControl.js` | Super Admin overview and actions (modes, platform switch, pilot recipients). |

## Rules that must not be broken

1. **Inside a transaction use only the transaction client.** The pool is one connection on Vercel (`db.js`). No global `query`, no second `transaction`, no `sendMail`, no network call inside one. One advisory lock key (`mail-queue-capacity`), taken first. `SET LOCAL lock_timeout` and `statement_timeout` on the claim. The single-connection suite (`claim.singleconn.pg.test.js`) has a detector for nested use.
2. **Never call per-student eligibility functions in a loop.** Bulk loaders live next to the per-student functions and are covered by `recipients.parity.pg.test.js`.
3. **A read failure is not Off.** `readJobAlertState` returns `error`; `handleApproval` then does nothing at all (no legacy broadcast, no alert, no email). A confirmed Off, or a confirmed missing table, keeps today's behaviour.
4. **Job-alert email never leaves through SMTP, never follows a redirect, and is never retried.** The context `job_alert_notice` is `noSmtpFallback`, `requireZepto`, `exactRecipientOnly` and `keepSlotOnUncertain` in `mailQueue/policy.js`.
5. **Do not name the email provider on any screen.**
6. **Do not apply migration 134 to a shared database, or enable email, without the owner's separate approval.**

Folder-level tests: `src/lib/jobAlerts/__tests__/`. Run them with the isolated database (`docs/project-cortex/domains/job-alerts.md`, section "Testing").
