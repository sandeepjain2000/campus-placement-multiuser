# `src/app/dashboard/alerts/` — Inbox and alerts

Shared by every signed-in role (`SHARED_DASHBOARD_ROUTES` in `src/middleware.js`). Reads `/api/notifications` (latest 50, no paging): read, star, trash, restore, delete permanently.

| Piece | Notes |
|---|---|
| `page.js` | The inbox. An opened alert shows an **Open** action when its stored link is a same-site path. The link goes through `src/lib/safeInternalPath.js`, shared with the notification bell, so an external, protocol-relative, scripted or malformed link is ignored. |
| `JobAlertEmailPreference` (`src/components/alerts/`) | The "Email about new alerts" card. Renders nothing unless `/api/student/alert-preferences` says the signed-in user is in the owner-confirmed email pilot. |

Return after sign-in: opening this page while signed out sends the person to `/login?next=%2Fdashboard%2Falerts`, and after sign-in they come back here. Exactly that one value is allowed (`src/lib/alertsReturn.js`; used by `middleware.js`, `src/app/login/page.js` and `src/app/auth/continue/route.js`). Anything else goes to the role home as before.

Tests: `__tests__/page.test.jsx`.
