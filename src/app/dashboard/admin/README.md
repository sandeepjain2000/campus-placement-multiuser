# `dashboard/admin/` — super admin

Role `super_admin`. Operates the whole platform: onboarding, directory, support, settings, audit. APIs: `src/app/api/admin/*`. Each handler checks `role === 'super_admin'`; about half use `requireSuperAdmin()` from `src/lib/adminAuth.js`, the rest check the session inline. Prefer `requireSuperAdmin()` in new handlers.

## Pages (menu label → folder → main API)

| Menu section | Label | Folder | Main API |
|---|---|---|---|
| Overview | Platform overview | `overview/` | `/api/admin/dashboard` |
| | Getting Started | `getting-started/` | `GettingStartedPage` |
| Platform Directory | Colleges | `colleges/` | `/api/admin/colleges` (server-side paging since 2026-12-30; college profile screen: `components/admin/AdminCollegeProfileScreen.jsx`) |
| | Employers | `employers/` | `/api/admin/employers` (server-side paging since 2026-12-30) |
| | Students | `students/` | `/api/admin/students` (server-side paging since 2026-12-02) |
| | Placement listings | `placement-listings/` | `/api/admin/placement-listings` (+ compose email to a listing) |
| | Marketplace | `marketplace/` | `AdminMarketplacePage` → `/api/admin/marketplace/providers`, `/services`, `/orders` |
| | Users | `users/` | `/api/admin/users` (setup-pending activation refusal is shown on save) |
| | Archived students | `archived-students/` | `/api/admin/archived-students` |
| Communication & Support | Email templates (system templates + versions) | `email-templates/` | `/api/admin/email-templates` |
| Operations & Risk | Onboard colleges & employers | `pending-registrations/` | `/api/admin/pending-registrations` (approve / reject; sets `registration_approved_at`, migration 119) |
| Operations & Risk | Bulk College Registration | `bulk-college-registration/` | `/api/admin/bulk-college-registration/**` (CSV/Excel upload, registration, tracking; migrations 130, 131 and 132) |
| | Feedback inbox | `feedback/` | `/api/feedback` |
| | Error logs | `error-logs/` | `/api/admin/error-logs` (`platform_error_logs`) |
| | Email logs | `email-logs/` | `/api/admin/email-logs` (`mail_delivery_logs`), `/api/admin/email-logs/queue` (`mail_queue`) |
| | Audit reports | `audit-reports/` | `AuditReportsPage` → `/api/audit/*` |
| | Menu highlighting | `menu-highlight/` | `/api/admin/menu-highlight` (+ `/entities`), migration 118 |
| | Settings | `settings/` | `/api/admin/settings` (platform settings, CV Review, Skill Dictionary and Certification catalogue tabs), `/api/admin/job-alerts` (Job alerts tab: campus modes, the platform email switch and emergency stop, pilot recipients, opportunities left out), `/api/auth/change-password` |

Related admin APIs without their own page: `/api/admin/impersonate` (+ `/stop`) for proxy login (writes an audit log entry), `/api/admin/resume-review/usage` (CV review usage, shown inside Settings by `components/admin/ResumeReviewSettingsTab.jsx`; Skill Dictionary tab is `SkillDictionarySettingsTab.jsx`; Certification catalogue tab is `CertificationCatalogueSettingsTab.jsx`, API `/api/admin/settings/certification-catalogue`).

## Rules that are easy to break

- **Lists must be complete.** Do not run `useDataTableQuery` over one page of a capped API. Follow `colleges/page.js` or `employers/page.js` and `docs/project-cortex/domains/ui-ux.md` → "Lists and data tables". Lists that still have caps: PH-FN-36.
- **Approval sets two things.** Approving a registration activates the user (`users.is_active`) and stamps `registration_approved_at`. "Active" vs "pending" labels for colleges and employers come from `src/lib/adminOrganizationActive.js` / `collegePlatformStatus.js`; do not compute them separately on a page.
- **Proxy login** writes an audit entry and keeps the real admin in `impersonatorId`. Never let a proxied session change the super admin's own account.
- **Platform settings** merge DB values (`platform_settings`) over client-safe defaults (`platformSettingsDefaults.js`). Validation is in `adminSettingsValidate.js`.
- **Help Chat corpus** must not contain developer-only text or demo credentials (PH-SEC-03, fixed on Vercel and the shared DB 2026-12-16; AWS still open).
