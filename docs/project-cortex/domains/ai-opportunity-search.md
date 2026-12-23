# Domain: AI opportunity search

## Responsibility

Student opportunity search on browse pages.

## Central sources

| Path | Role |
|------|------|
| `src/lib/aiSearch/` | Search intent, notice, scoring |
| `src/app/api/student/opportunity-search/` | API |

## Confirmed behaviour

Facts only. No secret values. Specs: `.kiro/specs/ai-nl-job-search/` (workspace root).

## What it is
One search box on Drives, Internships, Alumni Jobs, Projects and Hackathons. Local search always runs in the browser. DeepSeek is called only when a student submits a longer, descriptive query. DeepSeek returns a validated intent; a deterministic scorer then ranks the list the page already loaded. It never ranks, writes or reads student data. Help Chat is separate (`help-chat.md`).

## Env names (set per environment; values are never written in docs)
| Name | Meaning | Default |
|------|---------|---------|
| `DEEPSEEK_API_KEY` | Secret. Missing or shorter than 10 characters means AI is off and local search still works | none |
| `AI_SEARCH_ENABLED` | Kill switch. `false`, `0`, `off`, `no` or `disabled` turns AI off | on |
| `DEEPSEEK_API_BASE_URL` | https only | `https://api.deepseek.com` |
| `DEEPSEEK_SEARCH_MODEL` | Model name (names have changed before) | `deepseek-flash` |
| `AI_SEARCH_RATE_LIMIT_PER_MIN` | DeepSeek calls per user per minute | 10 |
| `AI_SEARCH_DAILY_TOKEN_BUDGET` | Optional per-process daily token cap | no cap |
| `AI_SEARCH_PRICE_IN_PER_M`, `AI_SEARCH_PRICE_OUT_PER_M` | USD per 1M tokens, estimates only | 0.30, 1.20 |

## Kill switch
Set `AI_SEARCH_ENABLED=false` and restart. Students then keep local search; no request leaves the app.

## What is sent
Only the text the student typed, after a first-use notice (wording in `src/lib/aiSearch/notice.js`, version-tracked). No user id, profile or résumé. The request times out at 8 seconds.

## Limits and caveats
- The rate limiter and usage counters are in memory, per server instance. Serverless or multi-instance hosting means each instance counts separately, so limits are approximate and counts can be lost on restart.
- Usage summaries are `info` rows in `platform_error_logs` with context `api_ai_search_usage`. A summary is written only when the hour changes **and** another call reaches that instance. Calls in an hour with no later traffic, or on an instance that stops (every serverless cold instance), are never written. The rows are not complete or authoritative; DeepSeek's own console is the spend view.
- Route overhead before DeepSeek is about 0.9 to 1.2 s locally (session, profile, audience and browse-gate database checks against a remote database).
- No migration, table or schema change is needed for this feature.

## Alumni annual-pay filter
Standard behaviour since 2026-12-15. There is no flag or env variable; the temporary `ALUMNI_ANNUAL_PAY_FILTER_ENABLED` constant was removed.
- **Precondition met:** the S.1 label fix is done. Alumni salary shows per year in the table, CSV, email and the public job page.
- **Rules (also used on Drives and, for monthly stipends, Internships):**
  - A band matches if any part of it overlaps the figure.
  - "More than", "over", "above" and "under" exclude the figure itself; "at least", "up to" and a bare "8 LPA" include it.
  - Both ends of a range are inclusive.
  - "Per month" figures are converted ×12 on Jobs and Drives.
  - A bare amount with no unit or period is shown as "Not applied: pay".
  - Jobs without a salary are excluded and offered back ("include N without pay").

## Verified locally (2026-12-14)
- App recognises the key from `.env.local` (no value printed).
- One direct DeepSeek request: HTTP 200, model `deepseek-flash`, 690 ms, 555 prompt and 51 completion tokens, valid JSON, nothing dropped by the validator.
- Signed-in browser check (genuine test student and alumnus, `next dev --webpack`): one request through the real route, 200, body only page and text, 5.2 s round trip, correct job ranked. Notice, decline, rate limit, error, disabled, cancel, Escape and 12 s timeout states, 375 px and keyboard path all checked (AI failure states with a browser-side mock).
- Not verified: a real 429 from the limiter, a usage row actually written, any Vercel or AWS environment.

## Vercel env values (how to push them)
Do not add them in the Vercel dashboard. Use the push script so the account and project are checked the same way as `deploy.bat`:
1. Put only the keys to push in `campus-placement-multiuser/.env.vercel.production.local` (one `KEY=value` per line; gitignored by `.env*`; never commit it).
2. Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\push-vercel-env.ps1` from `campus-placement-multiuser`. It reads the token from `.env.vercel.local`, checks the account is `lawcarelegal20-6778` and the project is PlacementHub (IDs are read from `deploy.ps1`), upserts each key into **Production** (encrypted), then lists names to confirm. It prints key names, HTTP status and value length only.
3. Run `deploy.bat`. Vercel applies new env values only on the next deploy.
4. After the deploy, check `.env.local` still has its keys (`DATABASE_URL`, `NEXTAUTH_*`, `DEEPSEEK_API_KEY`). The CLI rewrites it each run; on 2026-12-14 only `VERCEL_OIDC_TOKEN` changed.

## Release status
| Item | Status |
|------|--------|
| Privacy and compliance approval (O3): notice text in `src/lib/aiSearch/notice.js` and help entry `student-opportunity-search` | **Approved by owner 2026-12-14** (notice version `v1-2026-12-11`; bump `AI_SEARCH_NOTICE_VERSION` if the wording ever changes). Local only 2026-12-23: `v2-2026-12-23` adds DeepSeek's training use and that no fixed API retention period is published |
| Vercel `DEEPSEEK_API_KEY` (Production) | **Done 2026-12-14** via `push-vercel-env.ps1` (HTTP 201, present in Production) |
| Vercel deploy | **Done 2026-12-14** via `deploy.bat`, aliased to `https://campus-placement-omega.vercel.app`. Deployed from the working tree (uncommitted), so GitHub does not match Vercel until the owner approves a commit and push |
| AWS | **Not done.** Add `DEEPSEEK_API_KEY` to the server env and restart, with the code pack. Without the key AWS is keyword-only |
| After release | Sign in on the deployed site as a genuine test student, run one descriptive search, accept the notice, confirm results. Check DeepSeek console spend after the first week |