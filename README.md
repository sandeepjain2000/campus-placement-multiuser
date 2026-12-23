# Placement Hub (`campus-placement-multiuser`)

Multi-tenant campus placement platform. Students, college placement offices, and employers work in one system; a super admin runs the platform. Package name in `package.json` is `campus-placement`.

**Context last checked against the code:** 2026-12-22.

| If you need | Open |
|---|---|
| AI / agent entry point (start here) | [`docs/project-cortex/PROJECT_INDEX.md`](docs/project-cortex/PROJECT_INDEX.md) |
| What the product does, role by role | [`docs/product/placementhub-functionality.md`](docs/product/placementhub-functionality.md) |
| Where every folder's code lives | [`docs/project-cortex/FOLDER_STRUCTURE.md`](docs/project-cortex/FOLDER_STRUCTURE.md) |
| Agent rules (Vercel account, UI quality, skills) | [`AGENTS.md`](AGENTS.md) |
| Product tone / design system | [`PRODUCT.md`](PRODUCT.md), [`DESIGN.md`](DESIGN.md) |

Every main folder has its own `README.md` describing what lives there and the rules for changing it. Start with the folder you are about to edit.

## Run locally

```bash
npm install
npm run dev          # http://localhost:3000 (webpack dev server)
npm run build        # production build (webpack)
npm run lint
npm run test:jest    # unit tests under src/**/__tests__
npm run test:smoke   # Playwright blank-screen + auth specs (needs the dev server)
```

`npm run dev` reads `.env.local`. That file holds the real database, auth and storage values. **Never blank, overwrite or recreate it.** Local and Vercel use the same Supabase database, so anything you create locally shows on the Vercel site.

`/` opens the sign-in page (or the role's home if already signed in). There is no public landing page in this app; the old demo landing is saved at `saved-demo-landing/page.js` and is not a route.

## Stack

| Area | Choice |
|---|---|
| Framework | Next.js 16 App Router (`src/app`), React 19, **JavaScript** (no TypeScript app code) |
| UI | Tailwind 4 + shadcn / AdminCN primitives in `src/components/ui`, legacy `globals.css` classes still in use |
| Auth | NextAuth 4 credentials provider, JWT session (`src/lib/auth.js`), route guard in `src/middleware.js` |
| Database | PostgreSQL through `pg` (`src/lib/db.js`). Supabase for local + Vercel, shared RDS on AWS |
| Files | AWS S3 (`src/lib/s3.js`) |
| Mail | ZeptoMail API with SMTP fallback (`src/lib/mailer.js`). Never show the vendor name on screen |
| AI | DeepSeek (opportunity search, CV review, skill suggestions, help chat), NVIDIA / OpenAI chain for older helpers |
| Tests | Jest (unit), Playwright (`qa/tests`), guided runners and Excel workbooks (`qa/`, `docs/test-cases/`) |

## Where it runs

| Host | Database | How it is deployed |
|---|---|---|
| Local `npm run dev` | Supabase (from `.env.local`) | — |
| Vercel `campus-placement-omega.vercel.app` | Same Supabase as local | `deploy.bat` in this folder only (account `lawcarelegal20-6778`) |
| AWS `app.placementhub.online` | Shared RDS with InternSafar (port 3001 beside InternSafar on 3000) | "Path B" code pack, see `docs/project-cortex/domains/deployment.md` |

A GitHub push does **not** deploy anything. Do not commit, push or deploy unless the owner asks in that message.

## Folders

| Folder | What it is |
|---|---|
| `src/` | Application code (pages, API routes, components, shared logic) |
| `db/` | Schema, numbered SQL migrations, seeds |
| `scripts/` | Maintenance, seeding, audits, doc generators |
| `qa/` | Playwright specs, guided runners, test-case generators and results |
| `qa2/` | Expanded test matrix + AI browser-agent runner |
| `docs/` | Product manual, Project Cortex, help export, test workbooks, mockups |
| `public/` | Static assets (brand mark, logos, help images) |
| `supabase/` | Old Supabase CLI migration track (superseded by `db/migrations`) |
| `adhoc/`, `scratch/` | One-off debugging helpers, not part of the app |
| `saved-demo-landing/` | Archived demo landing page (not served) |
| `prompts/`, `cybersecurity/` | Audit prompts and the ZAP security report |
| `backups/`, `data/`, `nvidia_keys/` | Local only, gitignored. `data/` and `nvidia_keys/` hold secrets: do not read into docs |
| `internship-portal/` | **Frozen** nested copy of InternSafar. Do not edit. The live InternSafar app is the sibling folder `../internship-portal` |
