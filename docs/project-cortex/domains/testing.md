# Domain: Testing

## Responsibility

Test layers, accounts, mail safety and test-data rules.

## Central sources

| Path | Role |
|------|------|
| `qa/README.md` | QA folder |
| `docs/test-cases/` | Workbooks |
| `domains/testing-case-map.md` | Every main-workbook case and its recorded status |
| [../SKILLS_MAP.md](../SKILLS_MAP.md) § Testing | Test plan, test data, manual cases and Playwright skills. The rules on this page win |

## Confirmed behaviour

Test workbooks: `docs/test-cases/`. Playbooks: `qa/docs/`.

Do not treat one script’s pass count as the whole suite. Say which runner ran.

## Test layers (2026-12-22)

| Layer | Where | Run |
|---|---|---|
| Unit / integration (Jest) | `src/**/__tests__/` (lib, API routes, components) | `npm run test:jest` (2,908 passing, 19 skipped on 2026-12-29 after Skill Insights; 2,732 passing, 18 skipped on 2026-12-26). In this folder name, run Jest with `node .\node_modules\jest\bin\jest.js` |
| Playwright | `qa/tests/` (21 specs: auth, blank screens per role, apply, offers, impersonation, criteria suites C2–C13, certifications entry, opt-in skill insights) | `npm run test:smoke`, `npm run test:blank-screens`, `npx playwright test <spec>` (needs `npm run dev`; one worker) |
| Workbook runners | `qa/runners/run-placementhub-*.mjs` → results in `qa/data/`, written back with `qa:xlsx-update` | `npm run qa:xlsx-suite` / `-remaining` / `-blocked` / `-delta` |
| Guided / voice | `qa/runners/guided/`, playbooks in `qa/guided/` | `npm run test:guided:help` |
| CV review quality | `qa/resume-review-eval/` (synthetic CVs) | `node qa/resume-review-eval/run-eval.mjs` |
| Manual only | Listed in `qa/data/placementhub_manual_only_ids.json`; runners report them as Not Run | A person runs them |

Workbooks and their state: `docs/test-cases/README.md` (main suite 313 cases; delta sheets 06–10 hold manual Job Tracker, AI search, pass-out year, CV review and Not interested cases). Never regenerate the main or delta workbook. Folder details: `qa/README.md`.

## Isolated test Super Admin stays off Vercel and AWS (owner, 2026-12-30)

The Bulk College Registration isolated checks used a throwaway Super Admin, `admin@example.test`, only on the local isolated database. Do **not** create, copy, seed or deploy that account, or any other `@example.test` user, onto the shared Vercel/local database or onto AWS. Checked 2026-12-30: the shared database has one Super Admin, `admin@placementhub.com`, and no `@example.test` users.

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
  - The alias accounts themselves (alias1 employer, alias2 student, alias3 alumnus, alias4 Westbridge college admin, alias5 placement committee). The owner sets and changes their passwords; tests do not.
  - Westbridge campus student `placementhubsupport+4@gmail.com` (Karthik Iyer). Owner-authorised showcase account from 2026-12-26. Graduation year 2026. On 2026-12-26 the stored password was aligned to the owner Downloads password file so the account can sign in. The password value is not stored in Cortex.
  - Westbridge showcase listings and records titled `ZZ-QA-SHOWCASE …` (added 2026-12-26). Leave them in place for later feature demos.
- **A test run removes only records that run created**, and only after it records its result: its own applications, drafts, uploads, notifications from its own steps. Never remove keep-list data, other people's data, or anything created before the run.

## Westbridge showcase data (2026-12-23)

Owner-requested showcase rows for alias1–alias5 on Westbridge Institute (Testing). Stored in the shared Vercel/local database. No mail was sent. Core accounts were not changed.

- alias1 Brightpath Labs (Testing) is approved only with Westbridge. Its earlier approved IIT Madras partnership was removed so employer campus-scoped pages open on Westbridge. Brightpath had no IIT Madras listings, drives, or applications.
- Westbridge college profile, season settings, academic year 2026-27, calendar, facilities, drives, opportunities, applications, offers, mentorship, sponsorship, guest lecture, clarifications, discussions, assessments, and feedback now have at least one example.
- Drives: Graduate Software Engineer Drive (approved) and Associate Data Analyst Drive (requested).
- New Brightpath opportunities: Software Engineer, Platform and Senior Backend Engineer (alumni jobs), Campus Operations Analytics Project, Westbridge Campus Innovation Hackathon, and Customer Success Intern (pending college approval).
- Pending employer partnership request: PlacementHub Solutions.
- Second approved Westbridge employer: QA Test Co (`cleandesk399@mail.bu.app`), requested and approved on 2026-12-26 so cross-employer FCFS Unavailable has rows.
- After the 2026-12-26 corrective layout, Meera Iyer (alias2) is the unrestricted campus student. Karthik Iyer (`placementhubsupport+4`) holds the selected Data Analyst Intern, PPO, accepted offers, and placement lock. Arjun Shah (alias3) has alumni-job applications and offers.
- **If a test would change keep-list data** (apply to, close, edit or approve those postings; replace alias2's CV), ask the owner first.

## Westbridge showcase expansion (2026-12-26)

Owner-approved permanent showcase on the shared Vercel/local database. Seed `scripts/seed_westbridge_showcase_2026.js` is idempotent. Rollback IDs and previous values: `work/2026-12-26-westbridge-showcase/rollback-manifest.json`. No mail. AWS and core accounts were not changed.

Corrective layout later the same day: no new accounts; alias6 removed; alias2 unlocked; `placementhubsupport+4` moved to graduation year 2026 and given the lock / FCFS / PPO / accepted-offer / placement-restriction examples.

| Account | Purpose |
|---|---|
| alias1 | Employer listings and applications for Westbridge |
| alias2 | Unrestricted campus student: unused listings, apply, drafts, Not interested, pending offers, unverified profile |
| plus4 | Locked campus student: selected internship, FCFS, PPO, accepted offers, placement restriction |
| alias3 | Alumni jobs, including unused full-time and contract roles |
| alias4 | College approval queues, including pending showcase internships |
| alias5 | Read-only college staff view |

Manual testing guide, with the screens and statuses each account can show: `work/2026-12-26-westbridge-showcase/README.md`.

Vercel check 2026-12-26 after correction: alias2 internships listed 16 roles, Hidden opportunities (1), search, Not interested and Undo; plus4 internships stayed locked to Data Analyst Intern with Not processed (15); plus4 drives showed placement complete; alias3 Alumni Jobs showed 10 jobs available; alias4 and alias5 students listed three Westbridge students and no alias6; alias1 internship applications showed both campus students on the FCFS competition intern; alias1 Unavailable (FCFS) on Westbridge listed Internships (0).

Vercel check 2026-12-26 after the second-employer / assessment pass: alias4 Employers listed Brightpath Approved, QA Test Co Approved, PlacementHub Solutions Pending; alias4 Hiring Assessments showed 11 upload batches and QA Test Co Select / Shortlist rows; alias1 Unavailable (FCFS) on Westbridge listed Internships (1) Arjun Shah confirmed by QA Test Co, Alumni Jobs (1) Karthik Iyer, Placement (1) Arjun Shah; alias1 Assessment Uploads listed the Brightpath showcase CSVs; alias1 Hiring Results Dashboard Drive tab showed Meera Select; alias2 internships listed 17 roles and stayed unlocked. QA Test Co was not signed in.

Vercel check 2026-12-26 after the campus/alumni FCFS correction: plus4 signed in with the owner Downloads password file; profile showed Karthik Iyer and Batch 2024; internships locked to Data Analyst Intern with Not processed (16); drives showed Placement Complete; alumni jobs redirected a campus student away. plus4 apply to Backend Intern returned 403 placement lock. alias2 internships listed 17 roles with Apply and no FCFS lock; drives listed 20 with Apply now. alias2 apply to an alumni job returned 403. alias3 apply to Backend Intern returned 403. alias1 Unavailable (FCFS) showed Internships (0), Alumni Jobs (0), Placement (0). alias1 internship applications listed Meera and Karthik on FCFS Competition Intern. Live Brightpath CSV upload accepted Arjun Shortlist on Backend Intern and Meera Shortlist on Alumni Full Stack Engineer; those probe uploads were deleted afterwards. QA Test Co was not signed in, so a live competing Select was not uploaded.

Vercel check 2026-12-26 after the plus4 Batch correction: profile **Batch** is the joining year. plus4 `joining_academic_year` was leftover `2024` while `batch_year` was 2022, `graduation_year` 2026, and education ran 2022–2026. Shared database now stores joining year 2022. plus4 profile showed Batch 2022 and Graduation year 2026. alias2 profile already showed Batch 2022 and Graduation year 2026. alias1 Unavailable (FCFS) stayed Internships (0), Alumni Jobs (0), Placement (0) because Brightpath still holds every valid Westbridge Select. Cross-employer Unavailable is demonstrated from QA Test Co: Internships Karthik, Placement Meera and Karthik, Alumni Jobs Arjun. QA Test Co was not signed in because the live password is not the alias password and was not changed.

Local check 2026-12-26 after the PH-FN-23 fix: Brightpath Shortlist CSV for Arjun on Backend Intern returned 422, and Meera Shortlist on Alumni Full Stack Engineer returned 422. Probe review sessions were deleted afterwards. After Vercel deploy `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6` the same two probes returned 422 with the campus/alumni messages, and the review sessions were deleted. Read-only Hidden opportunities smoke after that deploy: alias2 internships and drives Hidden opportunities (1); plus4 projects Hidden opportunities (1) with Alumni Directory Project still visible; alias3 alumni jobs Hidden opportunities (1). Applied internship and alumni-job rows had no Not interested.
- InternSafar has its own rule (alias accounts saved and restored, dated plus-addresses deleted after the case): `internship-portal/docs/ai-context/domains/testing.md`.

## Certifications Entry smoke (2026-12-24)

Vercel production smoke used alias1–alias5. `QA_*_EMAIL` variables were unset. Core accounts were not used. A temporary certification on alias2 was deleted afterwards, and college admin re-verified alias2 because a certification save clears the Verified badge. SuperAdmin catalogue was not opened.

Search UI check (2026-12-24): local first, then Vercel after `dpl_3LabRtVu3FdSgQALr2PLgcZ2Ac2S`. alias2 typed `Da` on Certifications, saw ranked catalogue matches with issuers, picked with the keyboard, and cancelled without saving. Jest: `src/lib/certificationCatalogue/__tests__/search.test.js` and `src/components/student/__tests__/StudentCertificationsSection.test.jsx`.

Font inherit check (2026-12-24): local first, then Vercel after `dpl_BUYtVrfjPEbAH6ENoPq38xuYGkg8`. On alias2 Certifications edit, name, issuer, issue month, expiry month, credential ID, URL and description all computed as Outfit 14px. Cancelled without saving. Core accounts were not used.

QA sign-in helper (2026-12-24): `qa/answerLoginCaptcha.js` `loginThroughUi` waits until `/login?email=` has finished its client replace and the captcha question is visible before typing. The earlier font probe also opened `/login` and then immediately opened `/login?email=`. A 2026-12-24 05:32 UTC Session Diagnostics report titled `Unhandled promise rejection` did not store the rejection reason. Replay of that font/login flow on local and Vercel captured no unhandled rejection.

Not interested (2026-12-26): Jest suites for exclusion rules, write API, listing isolation, drive isolation, dashboard fill-after-hide, cleanup, export, and browse page controls. Targeted Jest after the final review: 32 passing. Migration 127 applied to the shared database. Isolated synthetic campus hide/Undo/Restore, persistence, student isolation, application and draft 409, Home fill-after-hide, and 375 px checks passed; QA rows were deleted afterwards. First Vercel deploy `dpl_3fSeemNz6T4GCV6wYV7Txh7U1QXw`. Later the same day redeploy `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6`. Production smoke after the later deploy was read-only on alias2 internships and drives, plus4 projects, and alias3 alumni jobs: Hidden opportunities present, applied rows had no Not interested. Core accounts were not used. Owner manual Vercel check the same day: Browse Internships Hidden opportunities (1) showed Content Intern with Restore; unused ECE Only Intern and Analytics Intern showed Not interested; Applied / Shortlisted internship rows did not. Recorded as Pass on delta TC-NI-001 to 003 with Executed At 2026-12-26. TC-NI-004 to 011 were not evidenced in those screenshots and stay Not Run.

Job Search Preferences (2026-12-24): Jest suites `studentJobPreferences.test.js`, `studentPreferenceSuggestions.test.js`, student profile `partialSave.test.js`, and the two preference-suggestion route tests. Full Jest before this deploy: 2644 passing, 18 skipped. Targeted Jest after migration 126: 70 passing. Migration 126 applied to the shared database. Vercel deploy `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`. Live unauthenticated checks: login 200, `/register/complete` incomplete-link page, preference-suggestions 401, certifications 401, onboarding API 503. Signed-in preference save was not run: `QA_STUDENT_EMAIL` is unset and core accounts were not used.

Vercel SWC build (2026-12-26): after `forceSwcTransforms`, local `next build --webpack` compiled with SWC in 48s and generated 188 static pages. Targeted Jest 77 passing. Vercel deploy `dpl_BSM4BZSxsXd5boyXG5qW54xmt29k` compiled with the same flags in 89s. alias2 Vercel Preferences showed the four job types; PUT of Full-time / Internship / Contract returned 200 and was restored. Core accounts were not used.

Extended job preferences (2026-12-26, local): targeted Jest 127 passing across job-type helpers, salary labels, partial save, travel compatibility, save sections, CSV headers, employer student-profile and data export. Full Jest: 2732 passing, 18 skipped, 1 suite skipped. Migration 128/129 combinations used mocked `hasColumn` fixtures because no isolated Postgres was available. Migrations 128 and 129 were applied to the shared database later the same day. After a `next dev` restart, alias2 PUT of job types and travel Yes returned 200; Preferences Save section showed Profile saved; values were restored. Local browser checks used alias2–alias5 and alias1. alias2 Preferences showed `₹6–9 LPA`, four job types and an in-flow picker at 1280 and 390 px. A non-empty job-type save returned the unavailable message before 129. alias4 edit showed the repaired picker and salary inputs. alias5 saw job types, no salary, and PATCH 403. alias1 Meera modal showed Preferred job type No preference and Expected CTC `₹6–9 LPA`; JSON omitted travel. alias2 internship browse was gated because `branch` is currently null; that gap is recorded separately. A Contact save during checks cleared alias2 Verified; the badge was restored. Preferences, salary and verification matched the pre-check snapshot afterwards.

## Skill Insights (2026-12-29, on Vercel)

| Layer | Where | Result |
|---|---|---|
| Jest: calculation, routes on a fake database, components, menu, source scan, existing Reports contract | `src/lib/skillInsights/__tests__/`, both new routes, `src/app/api/college/reports/__tests__/`, `src/components/skillInsights/__tests__/`, `dashboardMenuSkillInsights.test.js` | 158 passing |
| Jest regression (skills, postings, eligibility, search, applications, navigation) and full run | Existing suites | 1350 in 53 suites, same as baseline. Full: 2908 passing, 19 skipped |
| Read-only SQL. Fixtures are CTE parameters that shadow table names | `PH_SKILL_INSIGHTS_SQL_CHECK=1` with `sqlShadow.pg.test.js` | 11 passing; handlers issued 29 SELECTs and no writes |
| Intercepted browser at 1280×800 and 375×812 | `PH_SKILL_INSIGHTS_BROWSER=1` with `qa/tests/skill-insights.spec.js` (other env names in `qa/README.md`) | 24 passing. Screenshots in ignored `qa/artifacts/skill-insights/` |
| Live local checks on six showcase accounts | Temporary script on a server that ran every statement read-only | 47 passing |
| Lint and build | Changed files; `next build --webpack` | 0 errors, 5 existing warnings; build passed |

**Skill Demand page move (2026-12-29):** 180 targeted Jest tests passed. The 10 college cases of `skill-insights.spec.js` passed at 1280×800 and 375×812. Live local checks with alias4 covered the Home hub, sidebar and mobile menu, Back, filters, the empty state, CSV export, and Reports paging, search and export. Home and Reports made no skill demand request. Warm API responses took about 430 ms. Signed out, student and employer were redirected; they and the committee got 401 from the API. SuperAdmin was covered by Jest only.

Synthetic fixtures are never inserted. Regenerate browser fixtures with `PH_WRITE_SKILL_FIXTURES=1`. Performance: the largest accepted input computed in 60–81 ms; each SQL statement ran under 1 ms in the database.

Opening existing screens is not always read-only. Sign-in updates `last_login`, `/api/menu-highlight` ensures its table, failed API responses go to `platform_error_logs`, and student browse and dashboard GETs can reconcile offers. These writes were blocked or skipped during the checks.

**Manual guide (read-only, default filters, figures from 2026-12-29 showcase data):**

- `placementhubsupport+4` (campus, locked): Skill Insights, "Only openings for my batch", 50 postings from 2 employers, Problem Solving 40 (80%). The sample-data notice is hidden for now, including on Vercel after `dpl_5T4Puhqd8FSYrc6NVQNNoKQxFqcB`. SQL, Python and React recorded. Drives 22, Internships 20, Projects 8 and Hackathons 6 (both insufficient), defaults plus Hackathons 56.
- alias2 (campus): on 2026-12-29 the shared database branch was filled (`Computer Science and Engineering`) so Skill Insights and browse can open. Until that write, the page showed the profile checklist with Skill Insights wording (PH-FN-25).
- alias3 (alumni): full-time and contract only, 12 postings, 7 skills, Java and SQL recorded. Full-time 9, Contract 3.
- alias4 (college admin): student-level events show 10 of 35 rows, with Previous/Next. Reports has five exports and does not call `/api/college/reports/skills`. **Insights → Skill Demand** shows 50 postings, 2 students, 1 with recorded skills, coverage withheld inside the summary card. Skill demand CSV has 20 rows with blank coverage. `Data_note` is omitted while the sample-data notice is hidden.
- alias5 (committee), alias1 (employer), signed out: both APIs answer 401.

Coverage, priorities and period differences are visible only in the fixture screenshots. Full steps: workspace `.kiro/specs/popular-skills-insights/tasks.md`.

## College account setup (2026-12-29, local)

Jest: `src/lib/__tests__/collegeOnboarding.unit.test.js` and `pending-registrations/__tests__/page.test.jsx`. Isolated database: `src/lib/__tests__/collegeOnboarding.pg.test.js` with `PH_ISOLATED_TEST_DATABASE_URL` (localhost `ph_isolated_test`), `--runInBand --forceExit`, once as-is and once with `VERCEL=1`. It calls the service directly and mocks every sender. The BIZATHON monitoring suites were removed with that feature.

## Bulk College Registration (2026-12-30)

Jest: `src/lib/bulkCollegeRegistration/__tests__/` and `src/app/dashboard/admin/bulk-college-registration/__tests__/`. Isolated database: `service.pg.test.js` with the same `PH_ISOLATED_TEST_DATABASE_URL` setup as above. Do not register colleges through this feature on the shared database for testing. 2026-12-30 isolated checks: validation, routes, page tests, and `service.pg.test.js` covering resume refusal, linked later uploads, resolve without mail, verification filter, college history, derived outstanding counts, password-only re-upload, and student-email wording. Later the same day, CSV source-row, malformed-quote, 72-byte password and credential-lookup checks were added. Duplicate-row messages are covered in `validation.test.js`. Later the same day, isolated regression checks covered history beyond 400 events, concurrent email allowance, Already Registered verification, invalid replacement files and blank verification expiry. Browser checks used a throwaway database and a synthetic Super Admin. Mail in those checks was mocked or not sent. After migrations 131 and 132 on the shared database, Vercel `dpl_E5ghjcwAQdy2yRNHqLkPz3YqqyD2` signed-out smoke: the bulk page redirected to `/login` and bulk GET APIs returned 401. No signed-in Vercel check and no mail. Shared passwords (2026-12-30): 112 bulk Jest tests passed, covering ten colleges with one password in one run, resume, retry, the email allowance, unchanged existing accounts, retained strength and conflict rules, and earlier Repeated password rows staying excluded. An isolated browser run registered ten such colleges with Register all eligible, then used Register, Register selected, Retry and Resume with the same password. The same 112 tests and 5 audit coverage tests passed on a local copy of the AWS code with only the bulk files added. After Vercel `dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5` the same signed-out smoke passed; no signed-in check and no mail.

## Email retry queue (2026-12-30)

Jest: `src/lib/mailQueue/__tests__/`. `queue.pg.test.js` needs `PH_ISOLATED_TEST_DATABASE_URL` and `--runInBand --forceExit`, and captures emails. 453 Jest tests passed across 36 suites covering mail, registration, approval and student creation (1 pre-existing skip), including 22 for the queue: limit exhaustion, next-day recovery, priority order, concurrency, duplicates, expired links and interrupted sends.

Vercel: a temporary college with `placementhubsupport+31` to `+34` aliases. Capacity was exhausted with temporary `mail_send_slots` rows. Accounts, queue rows, slots and skipped log rows were removed; the four sent log rows stay. Details: `work/2026-12-30-email-retry-queue/README.md`. The Super Admin panel was checked only on the isolated local database.

## Manage Employers pagination (2026-12-30, local only)

Jest: `src/lib/__tests__/adminEmployersList.test.js` and `src/app/dashboard/admin/employers/__tests__/page.test.jsx`. 22 targeted tests passed across 5 suites, including the colleges list tests. A production build of the AWS tree with this change was checked against an isolated database with 128 employers: paging, rows per page, sort, verification filter, email search, full CSV export, deactivate and reactivate, edit, empty and error states, a `?view=` link to an employer on a later page, 390 px width and Manage Colleges.

## Manage Colleges pagination (2026-12-30)

Jest: `src/lib/__tests__/adminCollegesList.test.js` and `src/app/dashboard/admin/colleges/__tests__/page.test.jsx`. 73 targeted tests passed across 8 suites. A production build of the AWS tree with this change was checked against an isolated database with 131 colleges: paging, rows per page, sort, status filter, email search, full CSV export, profile and back, empty and error states, 390 px width and the Audit reports college filter. Any new list needs a test with more rows than its page size (`ui-ux.md` → "Lists and data tables").

## Instant Job Alerts tests (2026-12-31)

Isolated database suites under `src/lib/jobAlerts/__tests__/` clone `ph_isolated_ja_template` (built by `qa/jobAlerts/setup-isolated-db.mjs`). Browser walkthrough: `qa/jobAlerts/browser-walkthrough.cjs` (35 checks, local sink, synthetic accounts). Last full run: Jest 248 suites passed, 1 skipped (3382 passed, 1 skipped). No real email is sent by any of these. Commands and caveats: `job-alerts.md` Testing.
