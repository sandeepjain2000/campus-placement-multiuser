# Domain: Authentication and access

## Responsibility

Sign-in, registration, email verification, sessions, role homes, middleware guards, API authorization, proxy login.

## Central sources

| Path | Role |
|------|------|
| `src/lib/auth.js` | NextAuth options |
| `src/lib/sessionPolicy.js` | Session-only cookie and 24 h JWT |
| `src/lib/loginThrottle.js`, `simpleCaptcha.js` | Sign-in abuse limits |
| `src/middleware.js` | Edge route guard |
| `securityHeaders.mjs` | CSP and security headers |
| `src/lib/collegeAccess.js`, `sessionTenant.js`, `adminAuth.js` | Role and tenant gates |
| `src/app/api/auth/` | NextAuth, captcha, register, verify, reset |
| `src/app/login/`, `register/`, `forgot-password/`, `reset-password/` | Auth UI |

## Confirmed behaviour

### Registration and approval

```mermaid
stateDiagram-v2
  [*] --> Registered: college or employer registers
  Registered --> EmailVerified: verification link used
  EmailVerified --> Approved: super admin approves
  EmailVerified --> Rejected: super admin rejects
  Approved --> SignedIn: sign-in
  Rejected --> [*]
  [*] --> StudentCreated: college adds or imports student
  StudentCreated --> SignedIn: welcome email, then sign-in
```

- College and employer self-register at `/register` (`/api/auth/register`). The new tenant and user are created inactive. A verification email is sent. Public college registration still requires first name, password, and college name; city and state stay optional on that form.
- College accounts created through `src/lib/collegeOnboarding.js` stay setup-pending until `/register/complete`. Since the external integration API was removed on 2026-12-29, no route creates them. Creation stores college name, email, a valid phone, and a real contact name only. Generic designations are not stored as names. The completion form shows those stored values, asks for an optional contact name plus password, and does not ask for city or state. A blank completion does not erase a stored name or phone. City and state can be added later in college settings. After completion the account still waits for super admin approval. On Vercel since 2026-12-24; not on AWS.
- Bulk College Registration (`src/lib/bulkCollegeRegistration/service.js`, Vercel 2026-12-29) creates the same inactive, unverified college account as public registration, without captcha and without the registration-received and approval-needed emails. The password comes from the uploaded file, and several colleges may share one (since 2026-12-30, on Vercel and GitHub). Verification, approval, sign-in and password reset are unchanged.
- After email verification, the account still cannot sign in until a super admin approves it.
- Approval sets `users.is_active`; a DB trigger stamps `registration_approved_at` (migration 119).
- Students are created by their college (Add Student or CSV) and receive a welcome email with a starting password. Since 2026-12-23 that starting password comes from `SANDBOX_DEFAULT_PASSWORD` (`src/lib/sandboxCredentials.js`); without it, new students are refused.
- Since 2026-12-30, verification, password reset, approval, enrollment key and welcome emails blocked by the daily limit are queued (`src/lib/mailQueue/`). A queued verification link that expires (48 hours) is dropped, so a Super Admin must resend it. A reset link that was never delivered is replaced by a fresh one-hour link when sent, only if the request is untouched and the password unchanged.
- **Process check (2026-12-22):** approval does not depend on documents uploaded after sign-in, so there is no chicken-and-egg today. If a future rule requires documents before approval, sign-in after email verification (with posting hidden) must be allowed first.

### Sign-in (`src/lib/auth.js`)

```mermaid
flowchart TD
  A[Email + password + captcha] --> B{Captcha ok?}
  B -->|no| X[Refuse]
  B -->|yes| C{Throttled?}
  C -->|yes| X
  C -->|no| D{User found and password matches?}
  D -->|no| E[Record failure] --> X
  D -->|yes| F{email_verified_at set?}
  F -->|no| X
  F -->|yes| G{is_active?}
  G -->|no| X
  G -->|yes| H[JWT session cookie]
  H --> I[Role home]
```

1. Captcha (`simpleCaptcha.js`): token + answer must match.
2. Throttle (`loginThrottle.js`): 10 failures per email or 50 per IP in 15 minutes. In-memory per server instance; `pm2 restart placementhub` clears it on AWS.
3. User lookup by email, then bcrypt password check (failures counted).
4. `email_verified_at` must be set.
5. `is_active` must be true. If not: `registration_rejected_at` → rejected message; otherwise "pending approval".

Session: JWT strategy, 24 h max age (`JWT_SESSION_MAX_AGE_SECONDS`), **session-only cookie** `placementhub.session.v2` (`__Secure-` prefix in production). JWT carries `id`, `role`, tenant, `isAlumni`, and during proxy login `impersonatorId` / `impersonatorEmail` / `impersonationStartedAt`.

Sign-in itself does not send mail.

### Route guard (`src/middleware.js`, Edge)

Matcher: everything except `_next/static`, `_next/image`, `favicon.ico`, image/txt/xml files and prefetch requests.

1. Per-request CSP nonce (`x-nonce` header) + security headers from `securityHeaders.mjs`.
2. Placement list APIs get `Cache-Control: no-store` (`placementReadRoute.js`).
3. `/developer` and `/data-entry` need the team-password unlock cookie (`developerNotesAuth.js`, password from `DEVELOPER_NOTES_PASSWORD` only). `/data-entry` then also needs super admin or college admin (`dataEntryAccess.js`).
4. `/` → `/login`, or the role home when signed in. `/login` and `/sign-in` bounce signed-in users unless `?force=1`.
5. `/dashboard/*`: each role reaches only its own prefix plus shared routes (`/dashboard/alerts`, `/feedback`, `/my-exports`, `/help`).

| Role | Prefix | Home | Profile |
|---|---|---|---|
| `student` (incl. alumni) | `/dashboard/student`, `/dashboard/alumni` | `/dashboard/student` | `/dashboard/student/profile` |
| `employer` | `/dashboard/employer` | `/dashboard/employer` | `/dashboard/employer/profile` |
| `college_admin` | `/dashboard/college` | `/dashboard/college` | `/dashboard/college/settings` |
| `placement_committee` | `/dashboard/college`, allowed paths only | `/dashboard/college` | `/dashboard/college/overview` |
| `super_admin` | `/dashboard/admin` | `/dashboard/admin` | `/dashboard/admin/settings` |

Alumni redirects (2026-12-23): alumni opening campus drives, internships, projects, hackathons, clarifications, PPO, internship feedback or mentorship are sent to alumni jobs. Non-alumni students opening an alumni job path go to the campus equivalent (`alumniRoutes.js`).

`ROLE_HOME_PATHS` exists in both `src/config/dashboardMenu.js` and the middleware; change both together.

The middleware is a convenience gate. **Every API checks the session and role itself.**

### API authorization

```text
getServerSession(authOptions)
  → role gate   assertCollegeStaff / assertCollegeWriter, requireSuperAdmin, or role check
  → tenant      resolveCollegeStaffTenantFromSession / resolveStudentPlacementTenantIds — from the DB
  → ownership   student owns the CV, employer has an approved tie-up
```

- `COLLEGE_STAFF_ROLES = ['college_admin', 'placement_committee']`; writers are college admins only.
- Employer ↔ college: `employer_approvals` must be approved; per-posting visibility needs each college's approval.
- Exceptions: `/api/help/*` has no session check (public Help Chat). `/api/s3/view` checks sign-in only (PH-SEC-04). Cron uses `CRON_SECRET` and refuses requests when it is unset.

### Proxy login (super admin)

`/api/admin/impersonate` and `/stop` (`src/lib/impersonation.js`). The JWT takes the target's role, with the real super admin in `impersonatorId`. `ImpersonationBanner` shows the state. Audited. Shipped 2026-11-24.

### CSP

Built in the root `securityHeaders.mjs`. Scripts and `<style>` elements need the request nonce. `style={{…}}` props are allowed. Images: `self`, `data:`, `blob:` and the storage host.

## Constraints

- Do not invent roles or session fields.
- Never return raw auth errors or provider details.
- Do not change the 20 core accounts for login.
- Preserve Playwright IDs and existing sign-in behaviour unless asked.

## Related domains

Database (users, tenants), Student, Employer, College, Super admin, Deployment.

## Inspect before modifying

`auth.js`, `middleware.js`, the specific API `route.js`, and the caller page.
