# `src/` — application code

Everything the Next.js app runs. JavaScript only (`.js` / `.jsx`). Import alias `@/` maps to `src/` (`jsconfig.json`).

| Path | Responsibility | README |
|---|---|---|
| `app/` | App Router pages, layouts and API route handlers | [`app/README.md`](app/README.md) |
| `components/` | Shared React components, incl. shadcn/AdminCN primitives in `components/ui/` | [`components/README.md`](components/README.md) |
| `lib/` | Server and client logic: auth, DB, tenancy, domain rules, mail, S3, AI | [`lib/README.md`](lib/README.md) |
| `config/` | Role menus, screen registry, dev screen IDs | [`config/README.md`](config/README.md) |
| `content/` | Static content: help articles, developer notes, field registry, use-case catalog | [`content/README.md`](content/README.md) |
| `hooks/` | Client hooks (see table below) | this file |
| `styles/` | `shadcn.css` (Tailwind layer for shadcn; Preflight deliberately omitted) | this file |
| `middleware.js` | Edge route guard: CSP nonce + security headers, role-owned `/dashboard/*` prefixes, `/login` bounce, developer-page unlock | [`../docs/project-cortex/domains/auth.md`](../docs/project-cortex/domains/auth.md) |
| `instrumentation.js` | Next.js startup hook | — |

## `hooks/`

| Hook | Used for |
|---|---|
| `useDataTableQuery.js` | Server-side table paging/sorting/filter state (pairs with `lib/dataTableQuery.js`, `lib/tableQueryPresets.js`) |
| `useTableRowSelection.js` | Row checkboxes + bulk action bar (`components/table/TableBulkActionBar.jsx`) |
| `useEmployerPostingCampuses.js` | Approved campuses an employer can post to |
| `useOpportunitySearch.js` | Student browse-page search box (keyword + optional AI, `lib/aiSearch/`) |
| `useSearchableOpportunityList.js` | Applies the search spec to the list a browse page already holds |
| `useIsMobile.js` | Breakpoint check for mobile layouts |
| `useResolvedBrandLogoUrl.js` | Tenant / employer logo with fallback |

Tests: `hooks/__tests__/`.

## `styles/`

`shadcn.css` loads Tailwind's theme/utilities for the shadcn primitives. **Preflight is not imported**, so the older `app/globals.css` and `app/component-styles.css` stay in charge of base styles. A raw `<button>` therefore keeps browser borders unless something resets it.

## Rules for code in `src/`

- Live code wins over any doc. If a README here disagrees with the code, fix the README.
- API routes check the session and role themselves (`getServerSession(authOptions)` + a role gate). The middleware only guards page paths.
- Every query that touches tenant data must be scoped by the tenant resolved on the server (`lib/sessionTenant.js`, `lib/tenantContext.js`), never by a tenant id sent from the browser alone.
- Do not show the mail vendor name ("ZeptoMail") in any screen text, toast or API message.
- UI work follows `AGENTS.md` (UI quality standard + mandatory local skills) and `DESIGN.md`.
