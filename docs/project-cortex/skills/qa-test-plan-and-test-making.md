# QA: test plan and test making

> **Placement Hub copy, 2026-12-29.** Source: workspace `prompts/PROMPT (QA test plan and test making).md`. Project rules in `AGENTS.md` and `docs/project-cortex/PROJECT_INDEX.md` win over anything below.
>
> **Project email rule.** Test only with a genuine QA account read through `qa/genuineAccounts.js` (`QA_STUDENT_EMAIL` and the other `QA_*_EMAIL` variables). Never sign in as, change, or send mail for the 20 core accounts. Never create an account with, or send mail to, an invented address, a generated address, a `.example` or `@example.*` address, or `@campus-placement.work`. Those addresses bounce. Where a new account is unavoidable, ask the owner for an alias of a real mailbox. Full rules: `domains/testing.md`.
>
> **Running tests.** Local runs use the database shared with Vercel. Ask before any run that sends mail, touches production or makes broad changes to shared data.

Announce mode: Verify/QA (do not expand product scope beyond the named feature under test).

Target app: Placement Hub (`campus-placement-multiuser/`).
Do NOT blank .env files. Do NOT commit/push unless explicitly asked.
Do NOT apply a migration or run a seed script without asking. Read `docs/test-cases/README.md` and `qa/README.md` first.

## Phase 1 — Test plan (required)

- Read the feature/change under test (diff, acceptance criteria, routes).
- Follow risk-based planning (use [test-plan-generation.md](test-plan-generation.md)).
- Produce a short test plan: overview, in-scope / out-of-scope, risks, test types (unit/integration/e2e/manual), entry/exit, environment needs, coverage matrix (requirement → case).
- Trace every case to a requirement or user-visible behaviour.
- Cover the Placement Hub roles involved (student, alumni, employer, college, super admin).
- Keep Playwright / existing qa/ IDs and helpers when they already exist.

## Phase 2 — Test data (when needed)

- Follow [test-data-generation.md](test-data-generation.md) for non-email fields: factories/fixtures, deterministic seeds when useful, minimal focused data, cleanup in teardown. Do not use Faker, or any generator, to invent an email address.
- Follow the project email rule at the top of this file.
- Never put production secrets into fixtures.

## Phase 3 — Make / update tests

- Add or update automated tests where the repo already has a pattern (qa/, playwright, unit tests).
- For UI-only changes, include focused smoke steps (login as role, open route, critical control still works).
- For API/DB changes, include valid, invalid, null/omit, edit path, and tenant/role isolation checks where applicable.
- Do not rewrite unrelated suites.

## Phase 4 — Run and report (Verification-style buckets)

Run what the environment allows:
- affected typechecks / targeted lint
- production build if relevant
- automated tests for the change
- focused smoke for changed behaviour
- diff/format sanity

Also consider: existing records; timezone/date if touched; auth/session.

Report separately:
1. Checks that passed
2. Failures caused by this change
3. Pre-existing failures
4. Checks that could not run (env unavailable) — say what was missing

Never fold a failure into "passed". Do not claim success if === FAIL === / === BLOCKED === appeared on any migrate-related check you were allowed to run.

## After QA

- List files changed (plan docs, tests, fixtures only as needed)
- Remaining risks and recommended next step
