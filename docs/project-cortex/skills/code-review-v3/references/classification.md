# Layer classification (logical, not folder names)

Assign every reviewed file to exactly one bucket: `frontend`, `backend`, or `api`.

Do **not** classify by looking for folders literally named `FrontEnd`, `frontend`, `backend`, or `Backend`. In monorepos and Next.js apps (e.g. everything under `src/`), use role of the file:

## api
HTTP route handlers and transport adapters — e.g. `src/app/api/**`, `**/route.js` that export GET/POST/PATCH/DELETE for HTTP, RPC/controller entrypoints whose primary job is request/response.

## frontend
UI surfaces — pages, layouts, client/server React components, hooks used by UI, CSS modules / global styles for product UI, client config that only shapes menus/navigation/theme, public UI assets referenced by pages. Examples: `src/app/**/page.js`, `layout.js`, `src/components/**`, `*.jsx`/`*.tsx` UI modules, `src/app/globals.css`.

## backend
Server-side domain logic that is not an HTTP route — DB access, mail, auth helpers, jobs/cron workers, S3/storage, schema ensure scripts, pure services under `src/lib/**` (unless the file is clearly UI-only presentation helpers with no server I/O; then frontend). Prefer **backend** when the module talks to DB, secrets, queues, or other services.

## Tie-breakers
1. If path is under `app/api` or is a Next.js Route Handler → **api**.
2. Else if the file primarily renders UI or only exports React components/hooks for screens → **frontend**.
3. Else if it performs server I/O, persistence, authz policy, or background work → **backend**.
4. When still ambiguous, open the file and classify by dominant responsibility; record the reason in scope notes. Never invent a fourth product bucket.

Reports must keep Frontend / Backend / APIs separated in category sections **and** in Findings-by-File sections using these buckets.
