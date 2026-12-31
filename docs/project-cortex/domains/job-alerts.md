# Instant Job Alerts

Status (2026-12-31): live on Vercel and AWS with email off. Migration 134 is applied to the shared database and AWS (tables empty, every campus Off). Job alert email stays disabled until the owner approves D12 and gate G-3 (below) is closed.

Not an AI feature. It is rule-based: when a college approves an opportunity, eligible students on that campus get an in-app alert. Specs: `.kiro/specs/instant-job-alerts/` (requirements v3, design v2, tasks v2).

## Behaviour

- Trigger: a college approves a drive (`api/college/drives`), an internship (`api/college/internships`) or a job (`api/college/jobs`). Hook: `src/lib/jobAlerts/process.js` `handleApproval`.
- Per-campus mode (Super Admin, Platform Settings, **Job alerts** tab): Off (default), In-app only, In-app and email. Off keeps the legacy campus-wide broadcast. A confirmed Off or a missing migration 134 keeps the legacy path. If the state cannot be read, nothing runs (no legacy broadcast either).
- Recipients: same eligibility as the Opportunities pages (CGPA, backlogs, branch, batch, CV including legacy resume, placement locks, internship selection lock, Not interested, alumni vs campus). Bulk loaders keep it at 8 queries for 10 or 1000 students.
- Alert: one in-app alert per student per opportunity (unique `job_alert_deliveries`). Link is the fixed path `/dashboard/alerts`. Signing in from that link returns to Alerts (exact allowlist `src/lib/alertsReturn.js`).
- Alumni fix (D7): the legacy approval broadcast `notifyStudentsOfTenant` no longer sends to alumni.

## Cutover rule (what is NOT alerted)

Switching a campus on never alerts anything approved earlier. An event is eligible only when it is `armed`, or the posting `published_at` or drive `created_at` is on or after `activated_at`. `approved_at` before `activated_at` is skipped. Prior-visibility evidence (an application, draft, Not interested, or a surviving legacy broadcast title) also skips. Skipped events show to the Super Admin as "Opportunities left out".

Residual risk: an opportunity approved, removed, re-added as pending before activation and re-approved after, with no evidence, can alert once (at most 2 pending rows on the shared database when checked).

## Email (pilot only)

- Gates: platform switch (`platform_settings.jobAlertEmailEnabled`, emergency stop, read from the database before each send), campus mode In-app and email, migration 133 and 134, provider configured, runtime rule, per-user opt-in, owner-confirmed pilot.
- Pilot: at most 3 recipients (D16). Super Admin confirms a login email; only its sha256 is stored (`job_alert_user_prefs.pilot_email_hash`). Reserved, test, demo and bounce addresses are rejected. Mail goes to the login email only. A person whose `communication_email` differs is skipped, never redirected. Changing the login email ends the confirmation.
- Caps: one email per person per 24 h, per-approval and per-day caps, capacity ceiling 15 of the shared email limit, claimed atomically under the `mail-queue-capacity` lock in one transaction (`claim.js`).
- Mail policy `job_alert_notice` (`mailQueue/policy.js`): LOW priority, not queued, no SMTP fallback, ZeptoMail only, exact recipient only, uncertain result keeps the slot counted, never retried. Generic body, no opportunity details.
- Runtime rule (`config.js`): sends only when `VERCEL_ENV=production`, or in the isolated test exception (env name `JOB_ALERT_EMAIL_ISOLATED_TEST=1` plus a local provider URL plus a `ph_isolated_*` database). Local development and AWS-by-accident cannot send.
- Job: runs once per event via `after()` (`emailJob.js`). Routes set `maxDuration = 120`. Start limit 20 s, per-send abort at 35 s with a backstop, circuit breaker after 3 consecutive failures. Estimated worst case 88 s (an estimate until measured on Vercel). `__tests__/bounds.test.js` ties the constants to the three route files.

## Gates before real email (all open)

| Gate | Meaning |
|---|---|
| G-1 | Owner approves D12 (actual delivery) |
| G-2 | Done 2026-12-31: migration 134 applied to the shared database and AWS (133 present on both) |
| G-3 | Separately authorised single-recipient runtime pilot on the real runtime, to measure provider latency and confirm `after()` completes within `maxDuration` |
| G-4 | Two or three owner-confirmed genuine QA aliases added as pilot recipients |
| G-5 | Super Admin turns the platform switch on and a campus to In-app and email |
| G-6 | Result of G-3 reviewed; constants adjusted if needed |

Never use the 20 core accounts or a bounce address for any of these.

## Connection safety

Vercel runs a pool of one. Claim, eligibility and slot insert run on one client in one transaction. Do not call `getCapacity()` or the global pool inside that transaction (deadlock). Never add a second advisory lock.

## Files

`src/lib/jobAlerts/` (README there), `src/lib/email/sendJobAlertNotice.js`, `src/lib/email/templates/JobAlertNoticeEmail.jsx`, `api/admin/job-alerts`, `api/student/alert-preferences`, `components/admin/JobAlertsSettingsTab.jsx`, `components/alerts/JobAlertEmailPreference.jsx`, `db/migrations/134_instant_job_alerts.sql` (tables `job_alert_campus_settings`, `job_alert_events`, `job_alert_deliveries`, `job_alert_user_prefs`, `job_alert_email_attempts`).

## Testing

Needs a local Postgres (none is installed by default). The job-alert suites clone `ph_isolated_ja_template` into a throwaway database per suite. Build the template: `PH_ISOLATED_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:<port>/ph_isolated_test node qa/jobAlerts/setup-isolated-db.mjs`. Existing `*.pg.test.js` suites drop and rebuild `ph_isolated_test`, so the template is kept separate. Run Jest, ESLint and `next build --webpack` through `node node_modules/...` when the folder path contains `&`.

Browser walkthrough: `node qa/jobAlerts/browser-walkthrough.cjs` (production build first). It uses a cloned database, a local HTTP sink instead of the email provider, synthetic accounts and random passwords. 35 checks; screenshots go to `../_job-alerts-evidence/`.

## Known limitations

- Provider latency unmeasured (G-3). Jest uses a template walker instead of the real react-email renderer; the browser run covers the real renderer.
- Pilot only. No bulk email.
- Skipped opportunities (cutover rule) and the residual duplicate case above.
- Pre-existing, not changed: SMTP fallback can duplicate other mail contexts; `communication_email` is unverified; slot release on uncertain results for other contexts.
