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
