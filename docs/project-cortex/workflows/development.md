# Development workflow

How a change moves from idea to live. Standing plan / build / verify prompts: workspace folder `Development prompts for cursor to use/` (filenames are swapped relative to contents; go by content).

## 1. Before editing

1. Read `../PROJECT_INDEX.md`, the matching skills in `../SKILLS_MAP.md`, then the matching `../domains/` file, then the README of the folder you will change.
2. Trace UI → API → `src/lib` → SQL. Search `src/lib` for an existing helper before writing one.
3. Check every caller of anything whose shape you change (`rg` across `src` and `qa`).
4. Note unrelated uncommitted changes (the working tree is usually far ahead of GitHub) and leave them alone.
5. UI work: read the local skills in `.agents/skills/` (shadcn, frontend-design, web-design-guidelines, tailwind-design-system) and use the primitives in `src/components/ui`.

## 2. Build

- Smallest change that fits the existing architecture. No parallel flows, no duplicate helpers.
- Keep frontend and backend validation consistent; keep auth, tenant scoping, audit fields.
- New API handler: follow the checklist in `src/app/api/README.md`.
- New menu item: follow `src/config/README.md`.
- Schema change: follow `database-changes.md`.
- No vendor names on screen; no mail to bounce addresses; no core-account changes.

## 3. Verify (locally)

| Check | Command |
|---|---|
| Lint | `npm run lint` (or `npx eslint <files>`) |
| Unit / integration | `npm run test:jest` (or a single file) |
| Production build | `npm run build` (webpack) |
| Smoke | `npm run test:smoke` (Playwright, needs `npm run dev`) |
| Browser | Open the changed screens with a genuine QA account: main path, filters, empty state, phone width |

Report results in four groups: passed, failures caused by the change, failures that already existed, checks that could not run.

## 4. Record

- Update the folder README(s) and the Cortex page that owns the fact (`../CONTEXT_UPDATE.md`).
- Bugs found but not fixed: `../work/project-health/Known Gaps.md`.
- Items that must ship with the next push: `../domains/push-checklist.md`.

## 5. Ship (only when the owner asks in that message)

| Step | How |
|---|---|
| Commit / push to GitHub | Only on request. Never force-push |
| Vercel | `deploy.bat` (env values first with `push-vercel-env.ps1`). Never run `vercel` directly |
| Shared DB migration | `node scripts/db_exec_sql_file.js …` (this is live on Vercel at once) |
| AWS | Path B: pack the commit, staging build, rename-swap, `pm2 restart placementhub --update-env`; migrations on RDS in the documented order. Plan + log in a new `work/<date>-<name>/` folder (`templates/Feature Folder.md`). Do not restart InternSafar |
