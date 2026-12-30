# Domain: Super admin

## Responsibility

Platform administration: onboarding, directory, support, settings, AI switches, menu highlighting, email templates, proxy login.

## Central sources

| Path | Role |
|------|------|
| `src/app/dashboard/admin/` | Admin pages |
| `src/app/api/admin/` | 43 handlers (11 for bulk college registration) |
| `src/lib/adminAuth.js` | `requireSuperAdmin` |
| `src/lib/impersonation.js` | Proxy login |
| `src/lib/platformSettings.js` | JSON settings namespaces |

## Pages (confirmed 2026-12-23)

| Menu section | Label | Folder | Main API |
|---|---|---|---|
| Overview | Platform overview | `overview/` | `/api/admin/dashboard` |
| | Getting Started | `getting-started/` | `GettingStartedPage` |
| Platform Directory | Colleges | `colleges/` | `/api/admin/colleges` |
| | Employers | `employers/` | `/api/admin/employers` |
| | Students | `students/` | `/api/admin/students` |
| | Placement listings | `placement-listings/` | `/api/admin/placement-listings` |
| | Marketplace | `marketplace/` | `/api/admin/marketplace/providers`, `/services`, `/orders` |
| | Users | `users/` | `/api/admin/users`. Saving **Account active** on a college that has not set its password is refused; the form shows that refusal, including the support reference (PH-UI-35, local only). |
| | Archived students | `archived-students/` | `/api/admin/archived-students` |
| Communication & Support | Email templates | `email-templates/` | `/api/admin/email-templates` |
| Operations & Risk | Onboard colleges & employers | `pending-registrations/` | `/api/admin/pending-registrations` |
| Operations & Risk | Bulk College Registration | `bulk-college-registration/` | `/api/admin/bulk-college-registration/**` |
| | Feedback inbox | `feedback/` | `/api/feedback` |
| | Error logs | `error-logs/` | `/api/admin/error-logs` (`platform_error_logs`) |
| | Email logs | `email-logs/` | `/api/admin/email-logs` (`mail_delivery_logs`), `/api/admin/email-logs/queue` (`mail_queue`) |
| | Audit reports | `audit-reports/` | `/api/audit/*` |
| | Menu highlighting | `menu-highlight/` | `/api/admin/menu-highlight` (+ `/entities`), migration 118 |
| | Settings | `settings/` | `/api/admin/settings` (platform settings, CV Review, Skill Dictionary and Certification catalogue tabs) |

Related admin APIs without their own page: `/api/admin/impersonate` (+ `/stop`), `/api/admin/resume-review/usage`, `/api/admin/settings/certification-catalogue`.

The isolated Bulk College Registration Super Admin `admin@example.test` is local-only. Do not create it on the shared Vercel database or on AWS.

Certification catalogue (Vercel 2026-12-24): SuperAdmin can add, edit, deactivate, activate, delete, reset to the built-in list, and restore missing starter entries. Saves send `baseVersion` and return 409 on a stale version. Impersonation is refused. General settings GET omits `certificationCatalogue`. Signed-in SuperAdmin catalogue smoke was not run: no authorised SuperAdmin test account was configured.

## Manage Employers pagination (2026-12-30)

Local only, uncommitted (owner asked for local only on 2026-12-30). Not on GitHub, Vercel or AWS. Page `/dashboard/admin/employers`.

- Paging, search, verification filter and sort run on the server across every employer. 25 rows by default; 10, 50 or 100 can be chosen.
- Search covers company, industry, email and contact name. Each row shows the sign-in email under the company name.
- CSV export covers every page. After an edit, approval or (de)activation the list reloads, so a row that no longer matches the filter leaves it.
- `?view=<id>` links still open any employer, including one on another page.

## Manage Colleges pagination (2026-12-30)

Live on AWS as `20261230-colleges-paging` (2026-12-30). Uncommitted in the local working tree; not on GitHub or Vercel. Page `/dashboard/admin/colleges`.

- Paging, search, status filter and sort run on the server across every college. 25 rows by default; 10, 50 or 100 can be chosen.
- Search covers college name, email, contact name, city and NAAC. Each row shows the college admin's sign-in email under the name.
- **Inactive** still includes every college that is not active. The SQL rule `COLLEGE_ACTIVE_SQL` lives beside the resolver in `src/lib/collegePlatformStatus.js`.
- CSV export covers every page. The Audit reports college filter loads every college.

## Bulk College Registration (2026-12-30; Vercel `dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5` and GitHub `main`)

Page `/dashboard/admin/bulk-college-registration`. It replaces the removed BIZATHON automation. Code and rules: `src/lib/bulkCollegeRegistration/README.md`.

- Upload `.csv`, `.xls` or `.xlsx` (2 MB, 1,000 rows, 200 eligible). Excel uses the first visible sheet. CSV row numbers are the physical line where the record starts; blank lines are skipped. Malformed CSV quotes are refused. Only Status exactly `Interested` after trim qualifies. Status is case-sensitive. Preview does not save rows or send mail. Passwords longer than 72 bytes are refused in this module. Different colleges may share a password (since 2026-12-30). This holds for preview, every register action, retry and resume. Rows saved earlier as Repeated password stay excluded in that upload and are never reclassified. Uploading the file again shows them as eligible in a normal preview, once that upload has no outstanding rows. Duplicate preview rows keep the original row number and also state the original row’s outcome, so a later copy is still understandable when the original is off the current page or hidden by a filter.
- The Contact Person / TPO column is not validated (owner, 2026-12-30). Any text is accepted, including a college name, "TPO Cell", initials or a designation. A blank cell uses the college name for the account name, and the column itself is optional. Names that split cleanly lose titles and trailing designations; other text is kept as typed, cut to 100 characters. 10-digit Indian mobiles become `+91…`.
- Registration runs in groups of 10 while the page is open. It stops when 10 or fewer emails remain in the daily limit.
- Retry covers failed creation. Resend covers unverified pending accounts. Resume compares the supplied file with history and continues only outstanding rows. An identical file with outstanding rows must be resumed. A later different file that repeats the same email and college is stored as `linked`.
- Pending or failed rows whose college now exists are left stored until Update tracking or processing closes them. Outstanding counts ignore those rows. That path creates no account and sends no email.
- A deleted account can be registered again once, after confirmation, if the original college is also gone.
- Tracking reads verification live, defaults to 10 rows, and can show 25 or 50. Already Registered rows show the matching college account’s verification when email and college name both match; this upload’s email status stays Not Sent. A student email or a different college name does not inherit another account’s verification. A blank verification expiry is still usable, matching `/api/auth/verify-email`. History is one college timeline built from related records and genuine audit rows; the first page is 400 events, with Load older history when more remain. Attempt history stays in `audit_logs` (`BULK_COLLEGE_ATTEMPT`, `BULK_COLLEGE_BATCH_CREATED`, `tenant_id` NULL).
- Register, retry, resend and register-again reserve one daily email slot before sending. Concurrent requests cannot exceed the remaining allowance or use the 10-email reserve. A failed or skipped send releases the slot. An unconfirmed send keeps the slot until it is 5 minutes old. An invalid replacement file keeps the previous preview and selection.
- Without migrations 130, 131 and 132 the page reports that it is unavailable. 131 and 132 were applied to the shared database on 2026-12-30 before the Vercel deploy. All three were applied on AWS later the same day with the partial release. The same day the two showcase uploads and the 16 Demo college accounts they created were removed from the shared database so the page can start empty.

## Email retry queue (2026-12-30)

On Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` and GitHub `main`. Live on AWS as `20261230-mail-queue` (2026-12-30), with migration 133 and a crontab entry every 5 minutes. Rules: `src/lib/mailQueue/README.md`.

- Email Logs opens with the **Email retry queue** panel (`src/components/admin/MailQueuePanel.jsx`): priority, status, retries, last attempt, next attempt and reason. Linked delivery log rows show the same details.
- Actions: **Send due emails now**, **Retry** (one more attempt for failed or unconfirmed emails) and **Cancel**. Each writes an audit row.
- **Previously missed emails** is a read-only report with CSV download. It sends nothing.
- Approving, rejecting, resending verification or creating a college at the daily limit shows a warning that the email is queued.

## Approval

```mermaid
flowchart LR
  P[Pending registrations] --> A{Super admin}
  A -->|approve| OK[is_active true]
  OK --> T[Trigger stamps registration_approved_at]
  A -->|reject| R[registration_rejected_at]
```

- Approving activates the user and stamps `registration_approved_at`.
- "Active" vs "pending" labels come from `adminOrganizationActive.js` / `collegePlatformStatus.js`.
- Creating a college from super admin sends mail. Do not use a bounce address.

## Platform settings

`platform_settings` merges DB values over client-safe defaults (`platformSettingsDefaults.js`). Validation is in `adminSettingsValidate.js`. Settings tabs include CV Review and Skill Dictionary.

## Menu highlighting

Migration 118 `menu_highlight_config`. Admin can highlight menu items for roles (`menuHighlight.js`).

## Proxy login

See `auth.md`. The banner must remain visible while impersonating. Never let a proxied session change the super admin's own account.

## Constraints

- Each admin handler checks `role === 'super_admin'`. Prefer `requireSuperAdmin()` in new handlers.
- Do not display secret values on admin screens.
- Do not name the email vendor on screen.
- Help Chat corpus must not contain developer-only text or demo credentials (PH-SEC-03).

## Related domains

auth, integrations, ai-opportunity-search, resume-strength-review, skill-suggest.

## Inspect before modifying

The admin page and the matching `/api/admin/*` route.
