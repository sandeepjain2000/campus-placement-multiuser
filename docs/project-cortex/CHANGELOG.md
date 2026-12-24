# Cortex changelog

Changes to this folder, not to the product.

## 2026-12-24

- Pushed the 2026-12-24 working tree to GitHub `main` (product commit `86467ff`) after migration 126 and Vercel deploy `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`. Recorded in `STATUS.md`, `PROJECT_INDEX.md`, `domains/deployment.md` and `work/2026-12-23-certifications-entry/Implementation Log.md`.
- Applied migration 126 to the shared Supabase database, deployed the Placement Hub working tree to Vercel with `deploy.bat` (`dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`), and prepared the same tree for GitHub. College onboarding is on Vercel and stays disabled while `COLLEGE_ONBOARDING_API_TOKEN` is unset. AWS was not changed. Earlier working-tree fixes that were still marked local-only are now on Vercel. Recorded in `STATUS.md`, `PROJECT_INDEX.md`, database, deployment, push-checklist, student, college, employer, integrations, API contracts, auth, testing, Known Gaps, `db/migrations/README.md` and `src/app/api/README.md`.
- Recorded the 2026-12-24 live college-onboarding check: local and Vercel return 503 `integration_disabled` with `COLLEGE_ONBOARDING_API_TOKEN` unset; AWS still returns 404 for the route and `/register/complete`. Mixed working-tree Vercel redeploy was not made. Recorded in `STATUS.md`, `PROJECT_INDEX.md`, `domains/integrations.md`, `domains/api-contracts.md`, `domains/deployment.md`, `domains/push-checklist.md` and `src/app/api/README.md`.
- Job Search Preferences implemented locally: My Profile titles, locations and work modes; college edit; committee and employer read-only view. Migration 126 is in the tree and not applied. Shared database, Vercel and AWS were not changed. Recorded in student, college, employer, database, API, deployment, push-checklist, testing, `DECISIONS.md`, `STATUS.md`, `PROJECT_INDEX.md`, `FOLDER_STRUCTURE.md`, Known Gaps, and the student, college, employer, API and lib READMEs.
- Recorded that a Phase 2-only college onboarding AWS pack was prepared and not deployed. AWS still lacks the route and env name `COLLEGE_ONBOARDING_API_TOKEN`. Schema through 119 already has the required columns. Recorded in `STATUS.md`, `PROJECT_INDEX.md`, `domains/deployment.md`, `domains/push-checklist.md`, `domains/integrations.md`, `domains/auth.md`, `domains/api-contracts.md` and `work/project-health/Known Gaps.md`.
- Recorded that college onboarding Phase 2 remains local after Phase 4 cleanup. AWS still needs the code and env name `COLLEGE_ONBOARDING_API_TOKEN` when that pack is authorised. Recorded in `STATUS.md`, `domains/push-checklist.md` and `domains/integrations.md`.
- Fixed PH-UI-35 locally: Super Admin **Users** now shows the setup-pending activation refusal, including the API support reference. Account stays inactive. Not deployed. Recorded in `work/project-health/Known Gaps.md` and `domains/superadmin.md`.
- Logged PH-UI-35: Super Admin Users save hides the setup-pending activation refusal. Account stays inactive. Recorded in `work/project-health/Known Gaps.md`.
- College onboarding completion no longer asks for city, state or a required name. Valid sheet phone and a real contact name are stored at create; a blank completion does not erase them. Local only; not deployed. Recorded in `domains/auth.md`, `domains/api-contracts.md` and `src/app/api/README.md`.
- Job Tracker **Needs your action** now opens the tab that has those rows. Local only; not deployed. Recorded in `domains/student.md`.
- QA `loginThroughUi` now waits for the login page to settle before typing. Session Diagnostics unhandled-rejection reports now keep the rejection reason. Local only; not deployed. Recorded in `domains/testing.md` and `qa/README.md`.
- Native `input`, `textarea` and `select` now inherit the app font because Preflight is off. Certifications issue month, expiry month and description match the other form fields. Deployed to Vercel with `deploy.bat` (`dpl_BUYtVrfjPEbAH6ENoPq38xuYGkg8`). Recorded in `STATUS.md`, `PROJECT_INDEX.md`, `domains/deployment.md`, `domains/student.md`, `domains/testing.md` and `work/2026-12-23-certifications-entry/Implementation Log.md`.
- CSS font `@import` moved to the top of `src/app/globals.css` so the production build no longer warns about import order. Search combobox and that CSS fix deployed to Vercel with `deploy.bat` (`dpl_3LabRtVu3FdSgQALr2PLgcZ2Ac2S`). Recorded in `STATUS.md`, `PROJECT_INDEX.md`, `domains/deployment.md`, `domains/testing.md` and `work/2026-12-23-certifications-entry/Implementation Log.md`.
- Certifications Entry search UI improved: one name combobox, ranked catalogue matches, overlay dropdown. Recorded in `domains/student.md`, `domains/testing.md` and `work/2026-12-23-certifications-entry/Implementation Log.md`.
- Migration 125 applied to the shared Supabase database and verified (`student_certifications` table, checks, index). Certifications Entry deployed to Vercel with `deploy.bat` (`dpl_8hw9Se5zKgiLUKzXWhkm8i2MXzdN`). AWS unchanged. Recorded in `STATUS.md`, `PROJECT_INDEX.md`, database, deployment, push-checklist, student, college, employer, superadmin, testing, `db/migrations/README.md` and `work/2026-12-23-certifications-entry/Implementation Log.md`.
- Certifications Entry implemented locally: My Profile tab, `student_certifications` (migration 125, not applied to the shared database), SuperAdmin catalogue, college and employer read-only views. Recorded in student, college, employer, superadmin, API, database, deployment and testing domains, `DECISIONS.md`, `STATUS.md` and `work/2026-12-23-certifications-entry/Implementation Log.md`.

## 2026-12-23

- AWS release `20261223-ui`: `6410734` plus three UI-only fixes (Help panel wording, Feedback inbox wrapping, Feature Ideas title layout). Recorded in `STATUS.md`, `PROJECT_INDEX.md`, `domains/deployment.md` and `domains/push-checklist.md`.
- Known Gaps PH-FN-14 to PH-FN-21: open cross-role visibility issues for interview slots, clarifications, mentorship drafts and infrastructure room bookings. No application code changed. Noted in `domains/college.md`, `domains/employer.md` and `domains/student.md`.
- Known Gaps PH-FN-13: **Add guest engagement** needs a **Location** field. Scope point only; no application code changed. Noted in `domains/college.md` and `domains/employer.md`.
- Added `work/2026-12-23-certifications-entry/Implementation Plan.md`, the Certifications Entry technical design and implementation plan. Plan only; no application code changed. Recorded PH-FN-11 and PH-FN-12 in `work/project-health/Known Gaps.md`.

- Westbridge showcase data for alias1–alias5 recorded in `domains/testing.md`. Employer clarifications fall back to an approved campus, and college reports list student-level activity. Both code changes are local only. Data is in the shared Vercel/local database.

- Split the working tree into separate commits: database, AI features, student import and data, job tracker and drafts, application outcomes and alumni access, remaining screens, help docs, QA, and Cortex. Pushed to GitHub `main` with an owner-approved force-push, replacing `b08bad6` with the cleaned history.
- SuperAdmin can approve the current CV review and Suggest Skills consent notices on Platform Settings → CV review. The approval is stored in `platform_settings` and does not need a redeploy. Deployed to Vercel. Not committed to GitHub.
- Vercel env now approves CV review notice `cvreview-v5-2026-12-23` and Suggest Skills notice `skills-v2-2026-12-23`, and `CRON_SECRET` is set. Redeployed. Both AI features report available.
- Restructured the pack to the InternSafar layout (PH-DOC-01): `FOLDER_STRUCTURE.md`, `RELATED_WORKSPACE.md`, `CONTEXT_UPDATE.md`, `DECISIONS.md`, `SKILLS_MAP.md`, `domains/`, `workflows/`, `work/`. Added student, employer, college, superadmin, workflow-core, ui-ux, skill-suggest, help-chat and testing-case-map domains. Old numbered folders are redirect stubs. `AGENTS.md` and `.cursor/rules/update-project-cortex.mdc` now require a Cortex update after a code change. Personal inbox address removed from testing and decisions. Handoff zip added.

- Vercel production deploy of the working tree, including PH-FN-06 to PH-FN-10. Focused smoke on Vercel passed. CV review AI stays closed because `RESUME_REVIEW_AI_APPROVED_NOTICE` does not include `cvreview-v5-2026-12-23`. GitHub was not pushed.
- Known Gaps PH-FN-06 to PH-FN-10 fixed locally: employer Decline and Withdraw outcomes, closed offers close selected applications, alumni scope on offers, interviews and campus-only routes, eligibility group on drives and opportunities, and program withdrawal notes. AI consent notices now state DeepSeek's training and retention terms.
- Resume Strength Review: DeepSeek API training and retention terms checked against DeepSeek's published policies. API inputs may be used for training unless a separate written agreement says otherwise. No fixed API retention period is published.
- Known Gaps PH-FN-03: Photo URL restored as an optional import column and saved when filled. Sections stays removed. The iLEAD and K.R. College import files were restored to their earlier contents.
- Known Gaps: PH-FN-02, PH-FN-03, PH-QA-02, PH-DATA-01, PH-DATA-02, PH-OPS-03 and PH-UI-23 fixed locally. PH-PRIV-01 stays open. Import requires only Name, Roll and Email; optional columns are saved only when filled.

- Known Gaps: Kiro findings 9–16 reviewed. PH-OPS-06 (semester-rollover cron fails closed) and PH-REPO-01 (stray files ignored) fixed locally. Findings 11, 12, 13, 15 and 16 recorded as not issues.
- PH-OPS-05: read-only AWS check confirmed live AWS still hardcodes the starting password and does not have `SANDBOX_DEFAULT_PASSWORD`.
- Known Gaps PH-SEC-06, PH-SEC-07, PH-OPS-04, PH-OPS-05, PH-UI-34: Help Chat limits, retired migration 062, guarded migrations 121/122, migration 123 moved to `post-deploy/`, `SANDBOX_DEFAULT_PASSWORD` on the push checklist, and vendor name removed from screens. Decisions: Help Chat stays public, with per-caller limits and no daily cap.
- Known Gaps PH-SEC-01: local git history purged of `data/cursor_prompts.sqlite` and the hardcoded Supabase URL in `scripts/run_seed.js`. Local `main` `4b86861`; GitHub still `b08bad6`.

## 2026-12-22 (full refresh + folder READMEs)

- Folder `README.md` added (purpose, key files, change rules) in: repo root (replaced boilerplate), `src`, `src/app`, `src/app/api`, `src/app/dashboard` + `student` / `employer` / `alumni` / `college` / `admin`, `src/components`, `src/components/ui`, `src/lib` + `aiSearch` / `resumeReview` / `skillSuggest` / `skillDictionary` / `email` / `academicTaxonomy`, `src/config`, `src/content`, `db`, `db/migrations`, `db/seeds`, `scripts`, `public`, `supabase`, `sql`, `prompts`, `scratch`, `cybersecurity`, `saved-demo-landing`, `backups`, `data`. Rewritten: `qa/README.md`, `db/sqlite/README.md` (was describing the wrong SQLite file), `docs/README.md` (README index; help-sync warning).
- `PROJECT_INDEX.md`: where each host runs today (GitHub `b08bad6`, Vercel working tree, AWS `6410734`, migrations per database), AWS backlog, open items, navigation; constraints 1–11 unchanged; new 12 (keep folder READMEs current) and 13 (local secret stores).
- `STATUS.md`: current table added; 2026-10 setup checks kept as history.
- New: `02-architecture/auth-and-access.md`, `database.md`, `integrations.md` (env names only); `06-workflows/Development Workflow.md`, `Database Changes.md`. Rewritten: `01-product`, `02-architecture` README + `stack-and-environments.md` (AWS live), `03-codebase` (full map + README index), `04-contracts` (contract rules), `06-workflows` README + `Documentation Maintenance.md` (folder READMEs required), `skills` README. `08-quality`: test layers table. `09-work`: added the `2026-12-04-security-csp-logo` row and a note on `.kiro/specs`. `07-operations`: push list updated (123 applied on the shared database; new rows for `CRON_SECRET`, PH-SEC-01/03 on AWS, Suggest Skills, migration 124, fixed-not-deployed list).
- Known Gaps: new PH-SEC-04 (`/api/s3/view` has no ownership check) and PH-SEC-05 (Vercel env-page screenshot committed, unverified). PH-SEC-02 updated: Suggest Skills is rebuilt in the working tree (deploy status not recorded). `resume-strength-review.md` line about `extractResumeText.js` corrected (file deleted).
- Logged PH-DOC-01 (owner: match the InternSafar context-pack structure and depth; planned for 2026-12-23).
- Found while checking: the workspace rule's CV picker `name="apply-cv-picker"` does not exist in the code; College Clarifications is read-only in code but editable in the manual; `qa:sync-routes` named in `scripts/sync_routes_by_role.mjs` is not an npm script; migration 124 status not recorded anywhere.

## 2026-12-16 (CV review retention, Option A)

- `07-operations/resume-strength-review.md`: new "Stored review retention" section (latest review kept while the CV is active, no expiry, no clean-up job; what was removed; migrations 122 and post-deploy 123 and their order; notice v3; status not applied / not deployed). Code map and notice version updated.
- Product doc §7.3c: routes, local-first step, separate allowances, stored-review retention.
- PH-UI-32 (every `Badge` blank: leftover `mergeProps<'span'>` in `badge.jsx`) fixed and deployed. PH-SEC-03 (Help Chat served the demo password and core emails) fixed on Vercel and the shared database: developer chunks removed from the corpus code, 10 developer rows deactivated; AWS still open. alias2 got a working synthetic default CV `Meera Iyer CV` (08-quality keep-list updated).
- Later the same day (owner approved): migration 122 applied, deployed to Vercel, verified; Help Chat knowledge re-indexed (database only). Logged PH-OPS-03 (help sync script broken since 2026-08-17; its markdown export would overwrite hand-written help docs). Ops note and PH-OPS-02 progress updated. 123 not applied.
- Known Gaps: PH-OPS-02 marked decided (remove), implemented in the working tree, still OPEN until deploy and verification. New PH-DATA-01 (S3 files left after permanent deletion), PH-DATA-02 (student data export omits CVs, documents and CV reviews), PH-DATA-03 (re-running migration 103/110 leaves hidden review rows), PH-PRIV-01 (no platform-wide privacy/retention/deletion-request rules). None fixed.

## 2026-12-15 (AI Resume Strength Review)

- Closed PH-QA-03 (stale test expectation; test-only fix, no app change). `07-operations/resume-strength-review.md`: integrated AI check in the running app recorded (42/42, 1 live call); release checklist regrouped into done locally / Vercel runtime outstanding / privacy approval; DeepSeek email status corrected (drafted, sending not recorded).

- Added `07-operations/resume-strength-review.md` (env names, switches, limits, per-instance notes, cost controls, measured quality on synthetic CVs, DeepSeek questions, local verification, not verified, release checklist).
- Product doc: "CV review" row in 5.1 and section 7.3c.
- Logged PH-FN-05 (CV uploaded before the My CVs list loads becomes default) and PH-QA-03 (failing apply-button eligibility test, not from this feature) in `09-work/project-health/Known Gaps.md`. No code change for either.

## 2026-12-15

- Logged PH-SEC-02 in `09-work/project-health/Known Gaps.md`: student skill suggestions send profile or CV text to the shared NVIDIA/OpenAI chain without a notice; their PDF reading is broken (pdf-parse 2.x call style); fixing that alone would send more CV text. No code change.

## 2026-12-11

- Logged PH-QA-02 in `09-work/project-health/Known Gaps.md`: the 297 generic rows were removed from the main test workbook (42 concrete manual cases added, 568 → 313); still open: specific cases that pass on a page load, and cases expecting CGPA/backlog/season rules to block applying.

## 2026-12-14

- Logged PH-UI-31 in `09-work/project-health/Known Gaps.md` (student edit form: **Academic program \*** star, but Department alone is enough). No code change.
- Added "Before the next Placement Hub push" reminder list to `07-operations/README.md`.
- Logged PH-FN-02 (CSV import Academic Year stored as `academicYear`, app reads `academicYearLabel`; default still 2025-26). Added to the push reminder list. No code change.
- Logged PH-FN-03 (owner request: N/A choice for every fixed-value student field in import, template, form and export). Added to the push reminder list. No code change.
- PH-FN-03: added Options A (N/A value), B (optional fields, fill if given), C (remove unneeded columns from import API + template) as a plan, no option chosen.
- Vercel env values are now pushed with `push-vercel-env.ps1` from `.env.vercel.production.local` (owner decision; dashboard step removed). Recorded in `05-decisions`, rule 10 in `PROJECT_INDEX.md`, `07-operations/deployment.md` (incl. the 2026-12-14 Vercel deploy) and `ai-opportunity-search.md`.
- Logged PH-FN-04 in `09-work/project-health/Known Gaps.md` (posting batch year matched against admission year instead of pass-out year); fixed locally, not deployed.
- `08-quality/README.md`: owner rule for test data on Vercel (keep list of demo internships and alias2's placeholder CV; a test run removes only what it created).
- Added `07-operations/ai-opportunity-search.md` (AI opportunity search: env names, kill switch, limits, local verification results, release checklist) and its row in the push reminder list. Added the Job Tracker migration 120 reminder row.
- Added PH-FN-03 follow-up: after N/A ships, replace guessed iLEAD and K.R. College values with N/A (marked files `bcc-2026-student-import/ilead-kolkata-GUESSES-MARKED.xlsx`, 56 cells, and `kr-college-kovilpatti-GUESSES-MARKED.xlsx`, 42 cells).

## 2026-11-24

- Added and executed work folder `09-work/2026-11-24-proxy-login-push/` — GitHub `0189596` Super Admin proxy login + AWS Path B + additive migration **118** (no account blank-fill). Rollback `~/placementhub-old-20261124-0432`. InternSafar PID unchanged.

## 2026-11-13

- Added and executed work folder `09-work/2026-11-13-aws-catchup/` — AWS app catch-up from Vercel working tree. **No schema / no backfill.** Rollback `~/placementhub-old-20261113-1147`.

## 2026-11-06

- Added and executed work folder `09-work/2026-11-06-published-desc-push/` — AWS app push `657ea3e` (published description-save fix). **No schema / no backfill.** Vercel not executed.

## 2026-11-02

- Logged Super Admin Colleges/Employers name-button outline fix in project-health Implementation Log.
- Noted omitted Tailwind Preflight and `.admin-entity-name-btn` in `02-architecture/stack-and-environments.md`.
- Added work folder `09-work/2026-11-02-env-sync-push/` for env sync of `4ed6263…` (migration `117`, no account backfill).
- AWS production execute logged there (Part M + Part D). Vercel still not executed.

## 2026-10-22

- `/` opens sign-in on AWS, Vercel, and local. The old Vercel demo landing is saved at `saved-demo-landing/page.js` and is not served.
- PlacementHub Vercel deploy is `deploy.bat` plus `.env.vercel.local` only. The account is `lawcarelegal20-6778`. There is no standing `.vercel` folder. InternSafar stays on `placementhubsupport-7197`.

## 2026-10-21

- Core accounts are not for testing. Tests use a genuine account. No production process may touch the 20 core accounts. A demo, if needed, is expected on Vercel.
- Recorded that sign-in does not send mail for the 20 AWS core accounts, and that tests must not send mail to a bounce address.
- Named `https://app.placementhub.online/` and the same EC2, server, and database.
- Replaced the RDS console snapshot step with a server dump taken before Placement Hub changes. A Placement Hub-only dump comes only after those tables exist.
- Rollback also drops `sync_job_posting_is_visible` when nothing else uses it.
- Deploy commit is whatever `git log -1` prints on `main`, not `dd6e3a5`.
- Recorded the live file-bucket check: no bucket policy, public access blocked, no CORS configuration.

## 2026-10-19

- Built Placement Hub Project Cortex from the InternSafar Cortex layout (numbered folders, index, decisions, operations, work hub).
- Kept the 2026-10-10 project-health notes where they already were.
- Recorded the AWS first-time plan in `07-operations/deployment.md`. No secret values.
