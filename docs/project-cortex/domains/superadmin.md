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
| | Email logs | `email-logs/` | `/api/admin/email-logs` (`mail_delivery_logs`) |
| | Audit reports | `audit-reports/` | `/api/audit/*` |
| | Menu highlighting | `menu-highlight/` | `/api/admin/menu-highlight` (+ `/entities`), migration 118 |
| | Settings | `settings/` | `/api/admin/settings` (platform settings, CV Review, Skill Dictionary and Certification catalogue tabs) |

Related admin APIs without their own page: `/api/admin/impersonate` (+ `/stop`), `/api/admin/resume-review/usage`, `/api/admin/settings/certification-catalogue`.

Certification catalogue (Vercel 2026-12-24): SuperAdmin can add, edit, deactivate, activate, delete, reset to the built-in list, and restore missing starter entries. Saves send `baseVersion` and return 409 on a stale version. Impersonation is refused. General settings GET omits `certificationCatalogue`. Signed-in SuperAdmin catalogue smoke was not run: no authorised SuperAdmin test account was configured.

## Bulk College Registration (2026-12-29, Vercel `dpl_4D4mNj5kJxAw2t6J2MqgtnPzBoSz`)

Page `/dashboard/admin/bulk-college-registration`. It replaces the removed BIZATHON automation. Code and rules: `src/lib/bulkCollegeRegistration/README.md`.

- Upload `.csv`, `.xls` or `.xlsx` (2 MB, 1,000 rows, 200 eligible). Excel uses the first visible sheet. Only Status exactly `Interested` qualifies. Every row is saved when registration starts.
- Titles are removed from contact names, initials are accepted and a designation alone is refused. 10-digit Indian mobiles become `+91…`.
- Registration runs in groups of 10 while the page is open. It stops when 10 or fewer emails remain in the daily limit.
- Retry covers failed creation. Resend covers unverified pending accounts. Resume compares the supplied file with history and continues only outstanding rows.
- A deleted account can be registered again once, after confirmation, if the original college is also gone.
- Tracking reads verification live. Attempt history is in `audit_logs` (`BULK_COLLEGE_ATTEMPT`, `BULK_COLLEGE_BATCH_CREATED`, `tenant_id` NULL).
- Without migration 130 the page reports that it is unavailable.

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
