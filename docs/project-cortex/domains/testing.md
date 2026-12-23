# Domain: Testing

## Responsibility

Test layers, accounts, mail safety and test-data rules.

## Central sources

| Path | Role |
|------|------|
| `qa/README.md` | QA folder |
| `docs/test-cases/` | Workbooks |
| `domains/testing-case-map.md` | Every main-workbook case and its recorded status |

## Confirmed behaviour

Test workbooks: `docs/test-cases/`. Playbooks: `qa/docs/`.

Do not treat one script’s pass count as the whole suite. Say which runner ran.

## Test layers (2026-12-22)

| Layer | Where | Run |
|---|---|---|
| Unit / integration (Jest) | `src/**/__tests__/` (lib, API routes, components) | `npm run test:jest` (2,523 passing on 2026-12-18) |
| Playwright | `qa/tests/` (19 specs: auth, blank screens per role, apply, offers, impersonation, criteria suites C2–C13) | `npm run test:smoke`, `npm run test:blank-screens`, `npx playwright test <spec>` (needs `npm run dev`; one worker) |
| Workbook runners | `qa/runners/run-placementhub-*.mjs` → results in `qa/data/`, written back with `qa:xlsx-update` | `npm run qa:xlsx-suite` / `-remaining` / `-blocked` / `-delta` |
| Guided / voice | `qa/runners/guided/`, playbooks in `qa/guided/` | `npm run test:guided:help` |
| CV review quality | `qa/resume-review-eval/` (synthetic CVs) | `node qa/resume-review-eval/run-eval.mjs` |
| Manual only | Listed in `qa/data/placementhub_manual_only_ids.json`; runners report them as Not Run | A person runs them |

Workbooks and their state: `docs/test-cases/README.md` (main suite 313 cases; delta sheets 06–09 hold manual Job Tracker, AI search, pass-out year and CV review cases). Never regenerate the main or delta workbook. Folder details: `qa/README.md`.

## Core accounts are not for testing (2026-10-21)

Do not test the 20 core accounts. Testing uses a genuine account only.

Leave the core accounts in place. A demo may use them if one is required. A demo is expected on Vercel, not on AWS. No production process may sign in as them, change them, or send mail for them. QA reads `QA_STUDENT_EMAIL` and the other `QA_*_EMAIL` variables in `qa/genuineAccounts.js`, and it refuses a core address.

## No bounce-causing mail (2026-10-21)

Never run a test, script, or manual step that sends mail to an address that will bounce. PlacementHub and InternSafar share one ZeptoMail account.

Sign-in does not send mail. `src/lib/auth.js` blocks sign-in only when `email_verified_at` is empty. The 20 AWS core accounts already have that timestamp, so they can sign in without a message. Do not change those accounts for login.

A new registration does send a verification email, and sign-in stays blocked until that link is used. That is the same kind of send InternSafar needs for a new employer. It is not required for these 20 accounts.

Do not run forgot-password, student welcome, apply, offer, interview, bulk student email, data export, or super-admin college create when the delivery address is one of these:

| PlacementHub account | Delivery address | Result |
|---|---|---|
| arjun.verma@iitm.edu | arjun.verma@iitm.edu | Bounce if unguarded |
| sneha.rao@nitt.edu | test-notifications@nitt.edu | Bounce if unguarded |
| Any new fake inbox, including qa-create-check@placementhub.online and @campus-placement.work | That fake inbox | Bounce if unguarded |
| The other 18 core accounts | A real personal inbox | Real inbox |

**Code guard (2026-11-17):** `src/lib/demoMailSafe.js` rewrites demo logins and known bounce domains to that real inbox even when Test environment is No and `OUTBOUND_EMAIL_OVERRIDE` is unset. Still do not run bounce-causing mail tests on purpose.

**Page-load Passes (2026-12-23, PH-QA-02):** `qa/runners/manualOnlyGuard.mjs` turns a **Pass** whose only evidence is a page load into **Not Run**. Only cases whose expected result is just that a page opens stay **Pass**. Recorded main-suite results: Pass 22, Not Run 143, Fail 2, Blocked 104.

One send can skip `communication_email` routing: student opportunity email (`skipCommunicationRouting`). The bounce/demo guard still applies to typed addresses that match the risk list. Do not type a bounce address there.

## Test data on Vercel: keep demo data, clean only what a run created (owner, 2026-12-14)

Vercel and local share one Supabase database, so anything a test leaves there shows on the Vercel site.

- **Keep (demo data, do not delete or change in tests):**
  - Brightpath Labs (Testing) (`alias1@placementhub.online`) internships published to Westbridge Institute (Testing) on 2026-12-14: React Frontend Developer Intern, Node JS Backend Developer Intern, Data Analyst Intern, Machine Learning Intern, Digital Marketing Intern, Software Testing Intern, UI UX Design Intern. Two duplicate copies (React, Node JS) were closed, not deleted.
  - alias2's default CV **`Meera Iyer CV`** (synthetic text PDF, added 2026-12-16 at the owner's request; opens and can be reviewed). It keeps the browse lists open for alias2.
  - alias2's synthetic CV review test CVs (added 2026-12-16, owner request, not default): `ZZ-QA-ERRORS` (planted spelling, grammar, tense, vague-text, missing-phone/years/skills, mixed-date and repeated-line errors) and `ZZ-QA-S4-DATA` (eval fixture S4, planted spelling and grammar errors). Synthetic names inside the files (Ravi Kumar Synthetic, Rahul Synthetic) do not match the account name, so the AI step will see those names.
  - alias2's old placeholder CV row (label `ZZ-QA-TMP`, file `zz-qa-dummy-cv.pdf`): still active but no longer default. Its file does not exist in storage, so it cannot be opened, reviewed or used to apply.
  - The alias accounts themselves (alias1 employer, alias2 student, alias3 alumnus, alias4 Westbridge college admin). The owner sets and changes their passwords; tests do not.
- **A test run removes only records that run created**, and only after it records its result: its own applications, drafts, uploads, notifications from its own steps. Never remove keep-list data, other people's data, or anything created before the run.
- **If a test would change keep-list data** (apply to, close, edit or approve those postings; replace alias2's CV), ask the owner first.
- InternSafar has its own rule (alias accounts saved and restored, dated plus-addresses deleted after the case): `internship-portal/docs/ai-context/domains/testing.md`.
