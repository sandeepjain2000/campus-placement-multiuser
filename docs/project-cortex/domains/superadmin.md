# Domain: Super admin

## Responsibility

Platform administration: onboarding, directory, support, settings, AI switches, menu highlighting, email templates, proxy login.

## Central sources

| Path | Role |
|------|------|
| `src/app/dashboard/admin/` | Admin pages |
| `src/app/api/admin/` | 32 handlers |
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
| | Feedback inbox | `feedback/` | `/api/feedback` |
| | Error logs | `error-logs/` | `/api/admin/error-logs` (`platform_error_logs`) |
| | Email logs | `email-logs/` | `/api/admin/email-logs` (`mail_delivery_logs`) |
| | Audit reports | `audit-reports/` | `/api/audit/*` |
| | Menu highlighting | `menu-highlight/` | `/api/admin/menu-highlight` (+ `/entities`), migration 118 |
| | Settings | `settings/` | `/api/admin/settings` (platform settings, CV Review, Skill Dictionary and Certification catalogue tabs) |

Related admin APIs without their own page: `/api/admin/impersonate` (+ `/stop`), `/api/admin/resume-review/usage`, `/api/admin/settings/certification-catalogue`.

Certification catalogue (Vercel 2026-12-24): SuperAdmin can add, edit, deactivate, activate, delete, reset to the built-in list, and restore missing starter entries. Saves send `baseVersion` and return 409 on a stale version. Impersonation is refused. General settings GET omits `certificationCatalogue`. Signed-in SuperAdmin catalogue smoke was not run: no authorised SuperAdmin test account was configured.

## College registration direction (2026-12-29)

The BIZATHON Automation screen and its APIs were removed on 2026-12-29 because the external automation approach is superseded. The owner intends a **Bulk College Registration** screen here: upload CSV or Excel, review, and explicitly register colleges that are approved automatically and receive a password-setup email. It is not built. The retained service in `src/lib/collegeOnboarding.js` still leaves accounts awaiting approval after setup. See `DECISIONS.md`.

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
