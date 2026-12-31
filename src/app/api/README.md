# `src/app/api/` — JSON API

288 `route.js` handlers (counted 2026-12-30). The middleware does **not** protect `/api/*` by role: every handler must check the session and role itself. The middleware only adds security headers and, for placement list/detail APIs, `Cache-Control: no-store` (`isPlacementApiPath` in `src/lib/placementReadRoute.js`).

## Handler conventions

```js
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const dynamic = 'force-dynamic';

async function __platform_GET(request) {
  const session = await getServerSession(authOptions);
  const gate = assertCollegeStaff(session);            // role gate from src/lib/*Access.js
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const tenantId = await resolveCollegeStaffTenantFromSession(session); // tenant from the DB, not the client
  // ... query(..., [tenantId, ...])
}

const __platformApiHandlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_college_students' });
export const GET = __platformApiHandlers.GET;
```

| Convention | Where |
|---|---|
| Wrap handlers in `withApiHandlers` so thrown errors and failed responses land in `platform_error_logs` (super admin Error logs). 258 of 267 handlers do. `npm run audit:error-logs` lists the rest; `npm run wire:api-error-logging` wraps new ones | `src/lib/platformErrorRoute.js`, `platformErrorLog.js` |
| User-facing error text must not leak SQL, stack traces or vendor names | `publicApiError.js`, `respondPlatformError()` |
| Role gates | `collegeAccess.js` (`assertCollegeStaff`, `assertCollegeWriter`), `adminAuth.js` (`requireSuperAdmin`), `dataEntryAccess.js`, inline `session.user.role` checks |
| Tenant scope | `sessionTenant.js` (`resolveCollegeStaffTenantFromSession`, `resolveStudentPlacementTenantIds`), `tenantContext.js`, `employerTieUp.js` for employer → campus |
| Input validation | `apiInputValidation.js`, `validators.js`, `inputConstraints.js`, `validationErrorCode.js`; keep messages aligned with `src/content/formFieldRegistry.js` (`npm run scan:validation-alignment`) |
| Transactions | `transaction(async (client) => …)` from `src/lib/db.js` |
| Audit trail | `writeAuditLog()` in `auditLog.js` for admin and data-changing actions |

## Groups

| Group | Handlers | Who may call | Notes |
|---|---|---|---|
| `admin/` | 43 | `super_admin` | Directory, approvals, settings, logs, impersonation, marketplace admin, CV review usage, certification catalogue, bulk college registration |
| `college/` | 73 | `college_admin` (writes) / `placement_committee` (reads) | Largest group. Tenant from session. Student certifications are read-only. Preference suggestions: `students/preference-suggestions`. Read-only skill analytics for `college_admin`: `reports/skills` |
| `employer/` | 58 | `employer` | Every campus-specific write checks an approved tie-up. Student certifications are read-only. `applications/student-profile` omits `willingToTravel` and still returns `willingToRelocate` and `preferredJobTypes` |
| `student/` | 49 | `student` | Apply, CVs, CV review, job tracker, AI search, offers, certifications, preference suggestions, Not interested (`opportunity-exclusions`), read-only skill analytics (`skill-insights`). Alumni offers and interviews are limited to alumni jobs. Campus PPO, mentorship, internship feedback, clarifications and drive applications refuse alumni |
| `student/alert-preferences` | 1 | `student` (pilot users only see anything) | Own job-alert email switch. User id comes from the session, never the body. `GET`/`PATCH`. Added 2026-12-30 (local only) |
| `admin/job-alerts` | 1 | `super_admin` | Job alerts control: campus modes, platform email switch (the emergency stop), pilot recipients, what the cutover rule skipped. `GET`/`PATCH` one action per request, audited. The three approval routes `college/drives`, `college/internships` and `college/jobs` call `handleApproval` and export `maxDuration = 120` (the email job is sized against it). Added 2026-12-30 (local only) |
| `auth/` | 9 | Public | `[...nextauth]` (wrapped to force session-only cookies), `captcha`, `register`, `verify-email`, `forgot-password`, `reset-password`, `change-password` (signed in) |
| `public/` | 6 | Public | `departments`, `jobs`, `registration-job-aid`, `site-config`, `support-message` (login support form). Expose public fields only |
| `registration/complete` | 1 | Public, token-based | Finish setup of a college account PlacementHub created: optional contact name and password. Stored phone, city and state are not overwritten |
| `user/` | 3 | Any signed-in user | `communication-email`, `data-export`, `onboarding` |
| `notifications`, `feedback`, `discussions`, `clarifications`, `menu-highlight`, `screens/*`, `s3/view`, `platform/report-error` | 1–2 each | Any signed-in user (role-specific branches inside) | `s3/view` redirects to a 30-minute signed URL for any object in the configured bucket. **It checks sign-in only, not ownership** (PH-SEC-04 in Known Gaps) |
| `marketplace/` | 2 | College / employer buyers | `catalog`, `orders` |
| `audit/` | 3 | `college_admin` (own tenant, `resolveAuditScope` in `auditScope.js`) / `super_admin` | `log-entries`, `reports` (+ export) |
| `hiring-assessment`, `academic-taxonomy` | 1 each | Signed-in; writes super admin only | |
| `help/` | 2 | **No session check** | `ask` (Help Chat, DeepSeek / RAG over `documentation_help_chunks`; 500-character question limit; per-user or per-IP rate limit in `src/lib/helpChatLimits.js`), `faq` (keyword search only). Must never return developer-only text or credentials (PH-SEC-03) |
| `cron/semester-rollover` | 1 | `CRON_SECRET` / `SEMESTER_ROLLOVER_CRON_SECRET` bearer | Scheduled semester rollover |
| `cron/mail-queue` | 1 | `CRON_SECRET` bearer | Sends due queued emails. Admin side: `admin/email-logs/queue` |
| `demo/` | 12 | Only when `isDemoDataApiEnabled()` (`demoDataAccess.js`) + session | Demo data creation and purge for sandbox use. Never on production data |
| `debug/` | 2 | Only when `DEBUG_INGEST_ENABLED` | Client debug log ingest |
| `guided-runner/` | 3 | Only when the guided runner is enabled (`guidedRunnerConfig.js`) | Local QA runner state (SQLite) |
| `developer-notes/` | 2 | Team password | Unlock / lock the `/developer` and `/data-entry` pages (signed HttpOnly cookie) |
| `data-entry/` | 5 | Super admin or college admin (`dataEntryAccess.js`) | Raw data entry |
| `test-email` | 1 | Non-production only | SMTP smoke |

## Rules

- A new handler needs: session check, role gate, server-side tenant scope, `withApiHandlers`, and a safe error message. Add it to this table if it starts a new group.
- Endpoints that send mail must go through `src/lib/mailer.js` / `src/lib/email/emailService.js`, which apply the demo / bounce guard (`demoMailSafe.js`). Do not call a mail provider directly.
- Changing a response shape: search `src/app/dashboard`, `src/components`, `qa/` and `src/**/__tests__` for every caller first.
- A list endpoint with a `LIMIT` must return `total`, accept `page`, and filter and sort before paging. No silent caps. Examples: `admin/colleges/route.js`, `admin/employers/route.js`. Helpers: `src/lib/adminListPaging.js`. Standard: `docs/project-cortex/domains/ui-ux.md` → "Lists and data tables".
