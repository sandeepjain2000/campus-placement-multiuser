# `src/app/` — routes

Next.js 16 App Router. Every folder with a `page.js` is a page; every `route.js` under `api/` is an API handler.

## Root files

| File | Purpose |
|---|---|
| `layout.js` | Root HTML shell. Reads the CSP nonce from the `x-nonce` header (set by the middleware), runs the theme init script, wraps the app in Base UI `CSPProvider` (inline style tags disabled), `AuthProvider`, `ThemeProvider`, `ToastProvider`, and mounts `ClientErrorGuard`, `PreventWheelOnNumberInputs`, `TruncationTitleEnhancer`, `GuidedRunnerShell` |
| `page.js` | `/`. The middleware redirects `/` to `/login` or the signed-in role's home before this renders |
| `globals.css`, `component-styles.css` | Legacy design system classes (`.card`, `.btn`, `.data-table`, hub styles). Still primary chrome on many screens |
| `error.js`, `global-error.js`, `loading.js` | App-level error and loading boundaries |
| `icon.png`, `favicon.ico` | Browser icons |

## Route areas

| Path | Who | What | README |
|---|---|---|---|
| `login/`, `sign-in/` | Public | Sign-in (captcha, throttle messages, support contact form). Scoped CSS `ph-login-gemini.css`, `login-admincn.css` | — |
| `register/`, `register/complete/` | Public | College / employer self-registration and completion after email verify | — |
| `forgot-password/`, `reset-password/` | Public | Password reset by emailed link | — |
| `auth/continue/route.js` | Signed-in | Post-sign-in hop that sends the user to their role home | — |
| `dashboard/` | Signed-in, role-gated | All role portals | [`dashboard/README.md`](dashboard/README.md) |
| `api/` | Mixed | JSON API handlers | [`api/README.md`](api/README.md) |
| `developer/`, `developer-notes/` | Team password (unlock cookie) | Database schema viewer, form-field registry, use-case tables | — |
| `data-entry/` | Team password, then super admin or college admin (`lib/dataEntryAccess.js`) | Raw data entry: users, student profiles, drives, offers | — |
| `demo-accounts/` | Public (demo) | Demo login list; hidden by env flags in production | — |
| `about/`, `contact/`, `features/`, `help/`, `jobs/` | Public | Marketing / public job pages and help | — |

`developer/` and `data-entry/` are gated in `src/middleware.js` by `requiresDevNotesUnlock()`; the unlock page is `developer/unlock/`.

## Rules

- Keep Playwright / guided-runner IDs and visible labels stable; `qa/` selects by them.
- A page under `dashboard/<role>/` must also be added to `src/config/dashboardMenu.js` if it should appear in the sidebar. Then run `node scripts/sync_routes_by_role.mjs` to regenerate `qa/routes-by-role.js` (used by the blank-screen Playwright spec).
- CSP (built in the root `securityHeaders.mjs`): scripts need the request nonce, and `<style>` elements need it too. `style={{…}}` props and style attributes are allowed. Put page CSS in a same-origin CSS file rather than an inline `<style>` block.
- New public pages are not protected by the middleware's role checks; any data they show must come from `api/public/*` endpoints that expose only public fields.
