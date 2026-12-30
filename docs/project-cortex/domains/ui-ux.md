# Domain: UI / UX

## Responsibility

Restyle Placement Hub pages **in place**. Keep live behaviour: APIs, auth, Playwright IDs, filters and labels.

## Central sources

| Path | Role |
|------|------|
| `src/app/**` | Pages |
| `src/components/ui/**` | shadcn / AdminCN primitives |
| `src/components/**` | Feature components |
| `src/app/globals.css`, `src/styles/shadcn.css` | Global styles |
| `src/config/dashboardMenu.js` | Role menus |
| `.agents/skills/shadcn`, `frontend-design`, `tailwind-design-system`, `web-design-guidelines` | Mandatory UI skills |
| [../SKILLS_MAP.md](../SKILLS_MAP.md), `../skills/` | Further UI skills, the redesign procedure, and the visual design and SaaS prompts |
| `PRODUCT.md`, `DESIGN.md` | Purpose, users, tone, design principles |

## Composition by surface

| Surface | Required pattern |
|---|---|
| Auth / simple form | `Card` + `Field` + `Input`/`InputGroup` + `Button` + `Alert` |
| Multi-section form | Form pattern + `Tabs` / `Field` / `Input` / `Textarea` / `Button` |
| List / browse | `Card` shell + `Table` (or card rows) + `Button` / `Badge` / `Alert` |
| Detail / picker modals | `Dialog` + `DialogHeader` / `Footer` |
| Row actions | `Button` (`size="icon-sm"`) |

```mermaid
flowchart TD
  T[User-named template for this batch] --> S[Read local UI skills]
  S --> P[Compose with src/components/ui]
  P --> K[Keep APIs, auth, labels, Playwright IDs]
  K --> V[Verify in the running app]
```

## Lists and data tables: never hide rows (owner, 2026-12-30)

**Incident:** Manage Colleges called `GET /api/admin/colleges`, which returned the newest 50 colleges by default, and then searched, filtered, sorted and exported only those in the browser. The screen said "50 of 50". When AWS passed 50 colleges on 2026-12-29, older colleges disappeared and looked deleted. The same kind of cap had been fixed on Super Admin Students on 2026-12-02. Test data is usually smaller than the cap, so this stays invisible until production grows.

Rules for every new or changed list, table, picker or export:

1. **No silent caps.** If an API limits rows, it returns the real `total` and accepts paging. Raising the limit is not a fix. A deliberate "latest N" preview must say so on screen and link to the full list.
2. **Server-side for lists that can grow.** Directories, logs and anything fed by bulk import page on the server. Search, filters and sort run in SQL before `LIMIT`, and the count uses the same `WHERE`. Add a unique tie-breaker such as `id` to every `ORDER BY`.
3. **Client-side only for complete data.** `useDataTableQuery` is allowed only when the API returns every row. Never apply it to one page of a paged API.
4. **Truthful counts.** The toolbar shows matching of all (`total` of `totalAll`). The table shows the range, for example "Showing 26–50 of 66".
5. **Standard pager.** Use `src/components/table/TablePagination.jsx`: range, rows per page, Previous, "Page X of Y", Next. Changing search, filter, sort or page size returns to page 1. A page past the end moves to the last page. Ignore stale responses.
6. **Export and pickers cover everything.** CSV export includes every matching row across all pages. Dropdowns and pickers load every option or search on the server.
7. **Search what people have.** For people and organisations, search by email and contact name as well as the display name, and say so in the placeholder.
8. **States.** Show loading, no data, no matches and a load error with a way to retry. An error must not look like an empty list.
9. **Test past the cap.** Test with more rows than the page size and the API maximum. Find a row that is not on the first page, and check that the export count equals the total.

Reference: `src/app/api/admin/colleges/route.js`, `src/lib/adminCollegesList.js`, `src/app/dashboard/admin/colleges/page.js`. Reuse the shared helpers in `src/lib/adminListPaging.js` (local only), as `src/app/api/admin/employers/route.js` and `src/app/dashboard/admin/employers/page.js` do. After an in-place edit, reload the page of results so filters and totals stay right. Also `src/app/api/admin/students/route.js` and the Bulk College Registration tracking table. Lists that still break these rules: PH-FN-36 in `../work/project-health/Known Gaps.md`.

## Confirmed behaviour

- UI migration uses only the template the user names for that batch. Every screen in a batch gets the same depth.
- Tailwind 4 + shadcn / AdminCN primitives on Base UI. Tailwind Preflight is omitted (`src/styles/shadcn.css`), so legacy `globals.css` stays in charge.
- Many pages wrap content in `components/mobile/ResponsiveWrapper` (desktop / mobile pairs, `dt_` / `mb_`).
- CSP: scripts and `<style>` elements need the request nonce. `style={{…}}` is allowed.
- The email vendor name must not appear in screen text (PH-UI-34, 2026-12-23).
- `/` opens sign-in. The demo landing is saved at `saved-demo-landing/page.js` and is not a route.
- Menu highlighting is driven by `menu_highlight_config` (migration 118).

## Constraints

- Restyle in place. Do not ship standalone preview screens.
- Preserve labels such as **Approve for campus**.
- Do not invent marketing claim copy.
- Do not edit the nested frozen InternSafar copy.

## Related domains

student, employer, college, superadmin, testing.

## Inspect before modifying

The page, its folder README, and `src/components/ui/`.
