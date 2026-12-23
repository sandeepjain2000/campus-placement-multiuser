# `src/config/` — navigation and screen registry

| File | What | Used by |
|---|---|---|
| `dashboardMenu.js` | `menuConfig` per role (sidebar sections, labels, icons, hrefs), `getDashboardMenu(role, user)` (alumni and placement committee variants), `ROLE_HOME_PATHS`, `ROLE_PROFILE_PATHS`, active-item helpers | `dashboard/layout.js`, `DashboardFullScreenHub.jsx`, `MobileHamburgerMenu.jsx`, `MenuHighlightProvider.jsx`, `lib/menuHighlight.js`, `qa/routes-by-role.js`, `scripts/sync_routes_by_role.mjs`, `scripts/generate-static-mockup-menus.js`, `scripts/audit-table-filters.mjs` |
| `screenRegistry.js` | Every menu screen plus extra routes not in the sidebar, for the header screen search. `buildScreenRegistry()`, `filterScreensForRole()` | `ScreenSearchBar.jsx`, `/api/screens/registry`, `/api/screens/ai-match` |
| `devScreenIds.js` | Dev-only screen labels (S-1, S-2, …) by path; longest prefix wins | `DevScreenTag.jsx` |

Tests: `__tests__/dashboardMenuJobTracker.test.js`.

## Rules

- **Menu change checklist:** edit `menuConfig` → check the role prefix rule in `src/middleware.js` still allows the path → if a role home changed, update the middleware's own `ROLE_HOME_PATHS` copy (Edge runtime cannot import lucide icons) → run `node scripts/sync_routes_by_role.mjs` so `qa/routes-by-role.js` matches → add any non-menu route to `screenRegistry.js`.
- Menu labels are used by Playwright tests, help docs and the product manual. Renaming a label means updating those too.
- Placement committee sees a reduced menu (`getDashboardMenu`); its write limits are enforced in the middleware and APIs, not by hiding items.
