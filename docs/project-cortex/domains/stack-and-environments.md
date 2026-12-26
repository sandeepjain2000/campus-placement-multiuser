# Domain: Stack and environments

## Responsibility

Runtime stack and where each environment runs.

## Central sources

| Path | Role |
|------|------|
| `package.json` | Versions and scripts |
| `domains/deployment.md` | Deploy and rollback |
| `STATUS.md` | Current versions on each host |

## Confirmed behaviour

Confirmed from `package.json`, the code and the deploy logs (refreshed 2026-12-22). No secret values.

| Area | Choice |
|------|--------|
| App | Next.js 16 App Router (`src/app`), React 19, JavaScript only (no TypeScript). Webpack for dev and build (`next dev --webpack`, `next build --webpack`). Import alias `@/` → `src/`. `babel.config.js` is for Jest only. `next.config.mjs` sets `experimental.forceSwcTransforms` so Next keeps SWC, plus `webpackMemoryOptimizations` and `webpackBuildWorker` so the Vercel 8 GB build does not compile the app with Babel |
| UI | Tailwind 4 + shadcn / AdminCN primitives on Base UI (`src/components/ui`). Tailwind Preflight is omitted (`src/styles/shadcn.css`) so legacy `globals.css` stays in charge; raw `<button>`s keep UA borders unless reset. Admin directory name controls use `.admin-entity-name-btn` in `globals.css` |
| Auth | NextAuth 4 credentials + JWT, session-only cookie. See `auth.md` |
| Database | PostgreSQL via `pg` (no ORM). Supabase for local + Vercel; AWS RDS for AWS. See `database.md` |
| Files | S3 (one bucket shared with InternSafar, public access blocked, presigned URLs) |
| Mail | Email provider API first, SMTP fallback; every send logged. Do not put the vendor name on screens |
| AI | DeepSeek (search, CV review, Suggest Skills, Help Chat); older NVIDIA → OpenAI chain for screen search and help FAQ. See `integrations.md` |
| Tests | Jest (`src/**/__tests__`), Playwright (`qa/tests`), guided runners, Excel workbooks. See `testing.md` |

| Host | Code | Database | Notes |
|------|------|----------|--------|
| Local `npm run dev` (port 3000) | Working tree | Shared Supabase from `.env.local` | Do not blank that file. Local writes are visible on Vercel |
| Vercel `campus-placement-omega.vercel.app` | Working tree at the last `deploy.bat` | Shared Supabase | Deploy only with `deploy.bat`; env values with `push-vercel-env.ps1`. Demo host for the core accounts |
| AWS `https://app.placementhub.online` | Packed commit (Path B swap), PM2 process `placementhub`, port 3001, Nginx by host name | RDS instance InternSafar already uses | Live since 2026-10/11. Placement Hub tables use plain names. InternSafar tables use `ip_` / `ism_` prefixes. InternSafar runs on port 3000 on the same EC2 and must not be restarted by PH work |

AWS did not get a new server or a new database. Deploy steps and history: `deployment.md`. Current versions on each host: `STATUS.md`.
