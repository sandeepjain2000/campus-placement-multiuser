# `src/app/dashboard/` — role portals

All signed-in screens. The middleware (`src/middleware.js`) sends a signed-out visitor to `/login` and keeps each role inside its own prefix.

## Shell files

| File | Purpose |
|---|---|
| `layout.js` | Client shell for every dashboard page: sidebar built from `getDashboardMenu(role, user)` (`src/config/dashboardMenu.js`), menu highlight colours (`MenuHighlightProvider`), screen search, notifications dropdown, academic-year switcher (college), impersonation banner, help widget, error boundary, sign-out |
| `page.js` | `/dashboard` → client redirect to `/auth/continue`, which picks the role home |
| `loading.js`, `error.js` | Loading and error boundaries for the dashboard tree |

The role home pages (`student/page.js`, `employer/page.js`, `college/page.js`, `admin/page.js`) render `DashboardFullScreenHub` (`src/components/DashboardFullScreenHub.jsx`): the full-screen section hub. Include the hub and `layout.js` in any UI audit; they are easy to miss.

## Who can open what

| Prefix | Roles | README |
|---|---|---|
| `student/` | `student` (alumni are redirected away from campus-only job paths) | [`student/README.md`](student/README.md) |
| `alumni/` | `student` with `isAlumni` | [`alumni/README.md`](alumni/README.md) |
| `employer/` | `employer` | [`employer/README.md`](employer/README.md) |
| `college/` | `college_admin`; `placement_committee` read-only on overview, getting-started, students, applications | [`college/README.md`](college/README.md) |
| `admin/` | `super_admin` | [`admin/README.md`](admin/README.md) |
| `alerts/`, `feedback/` (+ `feedback/new`), `my-exports/`, `help/` | Every signed-in role (`SHARED_DASHBOARD_ROUTES` in the middleware) | this file |

Role homes come from `ROLE_HOME_PATHS` in `src/config/dashboardMenu.js`. The middleware keeps its own copy (it cannot import lucide icons on the Edge runtime). **Change both together.**

Cross-role access redirects to the user's own home. A placement committee user who opens a blocked college path (add student, edit student, anything outside the allowed list in `src/lib/collegeAccess.js`) is redirected to `/dashboard/college/students`.

## Shared pages

| Page | What it does | API |
|---|---|---|
| `alerts/` | Notification inbox (star, delete, read state) | `/api/notifications` |
| `feedback/`, `feedback/new` | Feedback to the platform team and replies | `/api/feedback`, `/api/feedback/[id]` |
| `my-exports/` | Personal data export requests and downloads | `/api/user/data-export` |
| `help/` | Help articles (from `src/content/helpDocumentation.js`) and Ask a question | `/api/help/*` |

## Super Admin proxy login

A super admin can sign in as a college admin, employer or student (`/api/admin/impersonate`). During proxy login the JWT `role` is the target's role and `impersonatorId` holds the real super admin, so the middleware treats the session as the target role. `ImpersonationBanner` shows the state and the way back. Shipped 2026-11-24 (no schema of its own; the same push added migration 118 for menu highlighting). See `docs/project-cortex/work/2026-11-24-proxy-login-push/`.

## Rules

- Keep labels the user sees identical to the menu labels in `dashboardMenu.js`; Known Gaps and test cases name screens by those labels.
- Menu items that point at `#future-…` anchors are placeholders for planned features, not broken links.
- A new role page needs: the page file, a menu entry (if visible), an API that checks the same role, and a `qa/routes-by-role.js` refresh.
