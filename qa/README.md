# `qa/` — PlacementHub testing

Playwright specs, guided (manual / voice) runners, workbook runners, QA accounts and test data. Unit tests are **not** here: Jest suites live next to the code in `src/**/__tests__/` (`npm run test:jest`).

**Docs:** [`docs/`](docs/) (guided runner quick start, manual playbook). **Data:** [`data/`](data/) (CSV, run results, logs, voice, requirements). **Workbooks:** `docs/test-cases/` ([README](../docs/test-cases/README.md)).

## Layout

```text
qa/
├── tests/                 Playwright specs (21), run by playwright.config.js (localhost:3000, 1 worker)
├── runners/
│   ├── guided/            run-guided.mjs, voice runner, playbook builder, db-log
│   ├── use-cases/         run-use-case.mjs, run-all-use-cases.mjs (UC catalog in src/content/useCaseCatalog.js)
│   ├── batch/             Windows .bat / .ps1 launchers
│   ├── run-placementhub-*.mjs   workbook runners (xlsx suite, remaining, blocked, delta, alias mutations)
│   ├── verify-*.mjs       focused re-checks of recent fixes / a deploy
│   ├── run-job-tracker-checks.mjs
│   └── manualOnlyGuard.mjs     reports manual-only cases as Not Run
├── guided/                config/ + playbooks/ (JSON). run-guided.mjs here only forwards to runners/guided
├── resume-review-eval/    CV review quality evaluation on synthetic CVs
├── fixtures/              e.g. students_import_template.csv, skill-insights/*.json (synthetic API responses)
├── routes-by-role.js      generated from src/config/dashboardMenu.js (node scripts/sync_routes_by_role.mjs)
├── genuineAccounts.js     QA sign-in addresses from QA_* env names. Never the 20 core accounts
├── qaAccountPassword.js, demoLoginPassword.cjs, envLocalValue.cjs   read passwords from .env.local at run time
├── answerLoginCaptcha.js  solves the sign-in captcha in automation
├── C-1 … C-13 *.xlsx/.json, generate_c*/update_c* .py   older criteria suites (role access, CSV export/upload, lifecycle, PDF, alerts, visual tokens)
├── build_*_test_cases_xlsx.py   builders for the import-export, email-template, workflow-negative, extended workbooks
├── artifacts/, video_analysis_superset/   run outputs and screen-recording frames
└── *.py / *.js / *.json at root   one-off runners and results from earlier batches
```

## Playwright specs (`tests/`)

| Spec | Covers |
|---|---|
| `auth.spec.js`, `blank-screens.spec.js`, `screens.spec.js`, `dashboard.spec.js` | Sign-in, every menu route renders for each role |
| `impersonation.spec.js` | Super admin proxy login |
| `internship-apply-e2e.spec.js`, `internship-apply-validate.spec.js`, `offers.spec.js`, `student-cvs-api.spec.js` | Apply flow, offers, CV API |
| `c2_` … `c12_`, `c11_c13_vrt.spec.js` | Criteria suites (CSV export/upload, transactions, validation, PDF, alerts, lifecycle, profile editability, use cases, visual regression snapshots) |
| `skill-insights.spec.js` | Opt-in Skill Insights and college Skill Demand UI checks on intercepted fixtures at 1280×800 and 375×812. Needs `PH_SKILL_INSIGHTS_BROWSER=1`, `PH_SI_{STUDENT,ALUMNI,COLLEGE}_EMAIL` and `PH_SI_PASSWORD` (or `PH_SI_<ROLE>_PASSWORD`). Local server only. Screenshots go to `artifacts/skill-insights/` |

`playwright.prod.config.js` points the same specs at `PLAYWRIGHT_BASE_URL`.

## Common commands

| Command | Purpose |
|---|---|
| `npm run test:jest` | All Jest unit/integration tests |
| `npm run test:smoke` | Playwright blank-screen + auth |
| `npm run test:blank-screens` | Every role's menu routes |
| `npm run qa:xlsx-suite` / `qa:xlsx-remaining` / `qa:xlsx-blocked` / `qa:xlsx-delta` | Workbook runners; results in `qa/data/` |
| `npm run qa:xlsx-update` / `qa:xlsx-delta-update` | Write results back into the workbooks |
| `npm run qa:uc` / `qa:uc:list` / `qa:uc:all` | Use-case runners |
| `npm run qa:verify:deploy` | Re-check fixes against a deployment |
| `npm run test:guided:help` / `test:guided:playbook-list` | Guided runner |
| `npm run qa:guided:db-log` | SQLite step log (`db/sqlite/guided_testing.sqlite`) |

Voice setup: `pip install -r qa/data/requirements/requirements-voice.txt`. Full guided doc: [`docs/guided-runner-quickstart.md`](docs/guided-runner-quickstart.md).

## Rules

- **Accounts:** sign in only with `genuineAccounts.js` (QA_* env names). Never test with, change, or send mail for the 20 core demo accounts; they are kept for demos on Vercel.
- **Mail:** no flow that mails a bounce address (`arjun.verma@iitm.edu`, `test-notifications@nitt.edu`, `qa-create-check@…`, `@campus-placement.work`). Forgot password, welcome, apply confirmation, offers, interview invites, bulk email and data export all send mail.
- **Workbooks:** never regenerate the main or delta workbook (see `docs/test-cases/README.md`). Manual-only cases are reported as Not Run, not Pass.
- **Reporting:** report results against the whole workbook (run / not run / manual-only), never a single runner's count as "all tests".
- **Passwords** are read from `.env.local` at run time; never write them into a workbook, JSON result or doc.
- **Sign-in helper:** `answerLoginCaptcha.js` `loginThroughUi` waits for the login page to finish the `?email=` replace and for the captcha question before filling the form. Do not open `/login` and then immediately open `/login?email=` in the same page.
- Runners use the shared Supabase database, so anything they create is visible on Vercel. Clean up with the purge scripts only when the owner agrees.

## Instant Job Alerts scripts (`qa/jobAlerts/`, 2026-12-30)

Local only, isolated database only. They refuse to run against anything but `localhost` / `ph_isolated_test` (`PH_ISOLATED_TEST_DATABASE_URL`) and never read env files.

| Script | Use |
|---|---|
| `setup-isolated-db.mjs` | Rebuilds the full-schema template database `ph_isolated_ja_template` from `db/schema.sql` and every migration (134 included). Each job-alert test suite clones its own throwaway database from it, so the older suites that drop and rebuild `ph_isolated_test` cannot collide with it |
| `check-isolated-schema.mjs` | Read-only check that the template has the schema pieces job alerts depend on |
| `apply-migration-isolated.mjs <file>` | Applies one migration twice to the isolated database to prove it is re-runnable |
| `describe-tables.mjs <table...>` | Read-only: required columns and checks of tables in the template |

`npm run` and `npx` fail in this folder because of the `&` in its name: call the tools through `node` (for example `node node_modules/jest/bin/jest.js`). Details and the exact test commands: `docs/project-cortex/domains/job-alerts.md`.
