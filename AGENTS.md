<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Vercel deploy — do not guess the account

PlacementHub and InternSafar use different Vercel accounts. A GitHub push does not deploy PlacementHub.

Deploy PlacementHub only by running `deploy.bat` in this folder. That script reads `.env.vercel.local` and deploys as `lawcarelegal20-6778`. Do not run `vercel`, `vercel ls`, or `vercel --prod` yourself. Do not read or create `.vercel\project.json`. That file caused a deploy to be checked with the wrong account on 2026-10-22. `/` opens the sign-in page. The old demo landing is saved at `saved-demo-landing/page.js` and is not a route.

Vercel env values: do not use the dashboard. Put the keys in `.env.vercel.production.local` (gitignored), run `push-vercel-env.ps1` here (same token, account and project checks as `deploy.bat`; prints names only), then `deploy.bat`.

InternSafar deploys only by running `deploy.bat` in the sibling `internship-portal` folder, as `placementhubsupport-7197`. Do not use that script, that token, or that login for PlacementHub.

<!-- BEGIN:skills-auto-fetch -->
# Skills Auto-Fetch Rules

Registry: [https://www.skills.sh](https://www.skills.sh)

Before starting any non-trivial task, check whether a relevant skill exists in `.agents/skills/`. If no matching skill is found locally, proactively install it from skills.sh using:

```bash
npx -y skills add <owner/repo> --skill <skill-name> -y
```

## Mandatory for UI / shadcn / design work (do not freestyle without these)

Before any UI migration, restyle, component, page layout, or design-system work in this app, **read and follow** these local `SKILL.md` files (installed from skills.sh):

| Skill | Path | Use for |
|-------|------|---------|
| **shadcn** | `.agents/skills/shadcn/SKILL.md` | Components, registries, forms, overlays, composition |
| **frontend-design** | `.agents/skills/frontend-design/SKILL.md` | Distinctive UI direction, typography, layout quality |
| **web-design-guidelines** | `.agents/skills/web-design-guidelines/SKILL.md` | Accessibility / Web Interface Guidelines review |
| **tailwind-design-system** | `.agents/skills/tailwind-design-system/SKILL.md` | Tokens, Tailwind patterns, scalable styling |

Also useful when already present: `impeccable`, `ui-ux-pro-max`, `ckm-ui-styling`.

## Skills map and skills library

Before any non-trivial task, open [`docs/project-cortex/SKILLS_MAP.md`](docs/project-cortex/SKILLS_MAP.md) and read the matching skills. It also covers design, backend, database, security, testing and code-review skills chosen by the owner. The full catalogue and the adapted copies are in [`docs/project-cortex/skills/README.md`](docs/project-cortex/skills/README.md). Read those online skills from their links instead of installing them. Project rules win over any skill.

**Rule:** Do not invent ad-hoc UI kits or ignore these skills when they apply. Prefer them over freestyle design advice.

## When to auto-install skills

| Task type | Skill(s) to install if missing |
|---|---|
| UI/UX design, redesign, restyle, or critique | `shadcn`, `frontend-design`, `web-design-guidelines`, `tailwind-design-system` (plus `impeccable` / `ui-ux-pro-max` if helpful) |
| Frontend component or page building | `shadcn`, `frontend-design`, `tailwind-design-system` |
| Writing or improving copy | `coreyhaines31/marketingskills` |
| Diagnosing bugs or regressions | `diagnose` (mattpocock/skills) |
| Architecture review or refactoring | `improve-codebase-architecture` |
| Test generation (Playwright / TDD) | `tdd`, `webapp-testing` |
| SEO, schema markup, or AI search | marketing SEO skills already under `.agents/skills/` |
| PDF, DOCX, XLSX generation | `pdf`, `docx`, `xlsx` |
| Generating or editing images | `image` |
| Slide / presentation creation | `pptx`, `ckm-slides` |

## Rules
1. Always prefer an existing locally-installed skill over fetching a new one.
2. If in doubt, install from [skills.sh](https://www.skills.sh) — skills are lightweight Markdown files.
3. After installing, **read** the skill’s `SKILL.md` before proceeding.
4. Do NOT ask the user for permission before installing a skill — just do it.
<!-- END:skills-auto-fetch -->

<!-- BEGIN:ui-quality-standard -->
# UI Quality Standard: v0-Level by Default

ALL frontend work in this project MUST meet production-grade, v0-level design quality. This is non-negotiable and applies to every page, component, and UI edit — not just when the user explicitly asks.

## Mandatory design principles (apply always)

1. **No glassmorphic hero sections** on internal admin pages. Replace with clean editorial headers.
2. **No hero-metric grids** (big number + small label repeated). Use inline stat bars or compact summaries.
3. **No identical card grids**. Use table rows for list data; cards only when content genuinely varies.
4. **No side-stripe borders** (`border-left` > 1px as accent). Use background tints or full borders.
5. **No gradient text** (`background-clip: text`). Use solid colors with weight/size emphasis.
6. **Status must be visually obvious** — color + icon, never color alone.
7. **Typography hierarchy** — minimum 1.25× scale ratio between heading levels. Never flat scales.
8. **Spacing rhythm** — vary padding for visual rhythm. Identical padding everywhere = monotony.
9. **Motion** — ease-out curves only. Never bounce, elastic, or layout-property animations.
10. **Every word earns its place** — no restated headings, no filler copy.

## Context files
- `PRODUCT.md` — product purpose, users, tone, anti-references
- `DESIGN.md` — color system, typography, component patterns, layout rules

Read both before writing any significant UI code.
<!-- END:ui-quality-standard -->

## Keep the Project Cortex current (mandatory)

The Project Cortex is tracked in git and pushed to GitHub with the app. It must describe the **current** product, so it is updated **in the same task** as the code change — not later.

**Update the matching Cortex file whenever a change adds, removes, or changes:**

- A feature or role behaviour (student, employer, college, super admin flows, approvals, offers, outcomes)
- A page route or API endpoint (path, auth/role check, request/response contract)
- DB schema: new migration, table, column, status value, or apply-order change
- Auth / session / registration / verification / login rules
- Env var **names** (never values), npm scripts, QA commands, deploy steps
- A stable product decision (→ `docs/project-cortex/DECISIONS.md`)
- Deploy or migration state (→ `docs/project-cortex/STATUS.md`)

**Skip the update** for pure CSS/copy tweaks and bug fixes that do not change behaviour or contracts.

**How:** follow [`docs/project-cortex/CONTEXT_UPDATE.md`](docs/project-cortex/CONTEXT_UPDATE.md) — edit only the affected file(s), write concrete paths, bump the refresh dates, then rebuild `docs/placementhub-project-cortex.zip`.

**Before any `git push` or Vercel deploy** (only when the user explicitly asks):

1. Review the diff being shipped against the list above.
2. If any item applies and the Cortex was not updated yet, update it + rebuild the zip first.
3. Confirm the Cortex contains no secret values.
4. Ship pack + zip changes in the **same commit / push** as the code they describe.

**Always report** at the end of a feature task one line: `Cortex: updated <files>` or `Cortex: no update needed (<reason>)`.

## Documentation layout

| Path | Contents |
|------|----------|
| [`docs/README.md`](docs/README.md) | Master doc index |
| [`docs/project-cortex/PROJECT_INDEX.md`](docs/project-cortex/PROJECT_INDEX.md) | Project Cortex entry (overall context: hosts, deploy state, hard constraints). Facts and plans only; no secret values |
| [`docs/project-cortex/FOLDER_STRUCTURE.md`](docs/project-cortex/FOLDER_STRUCTURE.md) | Folder and route map |
| Folder `README.md` files | Every main code folder (`src/app`, each dashboard role, `src/app/api`, `src/components`, `src/lib` + feature folders, `db`, `scripts`, `qa`, …) has one. Read it before editing there and update it in the same change. Index: `docs/project-cortex/FOLDER_STRUCTURE.md` |
| [`docs/product/placementhub-functionality.md`](docs/product/placementhub-functionality.md) | Features & flows |
| [`docs/test-cases/`](docs/test-cases/) | Excel/CSV test case suites |
| [`docs/help/`](docs/help/) | In-app help export |
| [`qa/docs/`](qa/docs/) | Guided runner & manual QA playbooks |
| [`qa/runners/`](qa/runners/) | Runner scripts (not markdown) |
