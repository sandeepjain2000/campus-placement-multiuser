# `src/lib/email/` — transactional email templates

React Email templates rendered to HTML + text, then delivered by `src/lib/mailer.js`.

| File | Role |
|---|---|
| `emailService.js` | `renderEmail()` and the central send path (render → `sendMail`) |
| `index.js` | Re-exports the send helpers |
| `appOrigin.js` | Absolute app origin for links in emails (`NEXT_PUBLIC_APP_URL` / `NEXTAUTH_URL`) |
| `sendVerification.js` | Registration email verification |
| `sendJobAlertNotice.js` | Generic "you have new alerts" email for Instant Job Alerts (template `JobAlertNoticeEmail.jsx`). Rendered once per job; sent only with a slot the caller already reserved, to the exact login address, never through SMTP. Not part of the normal send path: see `src/lib/jobAlerts/README.md` |
| `sendPasswordReset.js` | Forgot password link |
| `sendStudentWelcome.js` | Welcome + temporary password when a college adds a student |
| `sendApplicationStatus.js` | Application received / status update |
| `sendInterviewInvite.js` | Interview invitation |
| `sendOfferLetter.js` | Formal offer email (letter body as plain text) |
| `templates/*.jsx` | `PlacementHubLayout` (shared frame) + one template per email above |

Other email sources outside this folder: system templates editable by the super admin (`system_email_templates`, versions in migration 116, `src/lib/systemEmailTemplates.js`, `emailTemplateRender.js`), college message templates, sponsorship auto-emails, placement drive emails, bulk student notify.

## Delivery path (`src/lib/mailer.js` → `sendMail`)

1. Resolve the recipient's `communication_email` if the address belongs to a user or tenant.
2. `demoMailSafe.js` rewrites demo logins and known bounce domains to the safe inbox. This runs even when Test environment is off and `OUTBOUND_EMAIL_OVERRIDE` is unset.
3. Test environment / `OUTBOUND_EMAIL_OVERRIDE` redirect (unless the caller opts out).
4. Send with ZeptoMail if configured, else SMTP. Every attempt is written to `mail_delivery_logs` (super admin Email logs).
5. Each send reserves a daily slot. At the limit the email is stored in the retry queue (`src/lib/mailQueue/README.md`) and `sendMail` returns `skipped: true, queued: true`. Give a new email type a priority in `mailQueue/policy.js`.

## Rules

- Never name the provider ("ZeptoMail", "Zepto") in subject, body, or any message shown on screen. Use "email" / "we've emailed you".
- Never run a flow that mails a bounce address (`arjun.verma@iitm.edu`, `test-notifications@nitt.edu`, `qa-create-check@placementhub.online`, `@campus-placement.work`). PlacementHub and InternSafar share one sending account.
- Add new emails as a template here (or a system template) and send through `sendMail`; never call a provider SDK directly.
