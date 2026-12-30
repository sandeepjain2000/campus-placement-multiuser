# AWS catch-up: test ledger and release order (2026-12-30)

Status: **plan only.** Nothing here has been run, committed, pushed or applied. It adds to [`Implementation Plan.md`](Implementation%20Plan.md) in this folder and does not replace it. The earlier plan still owns the phases, schema order, rollback and owner decisions C1 to C12.

## 1. Rule for testing

Testing a feature again on AWS proves nothing new about the feature's code, because Vercel and the local database already ran that code. AWS differs in four ways only, so those are the only things to prove there:

1. The schema (migrations 120 to 129 missing, no `uuid-ossp`, PostgreSQL 18.3).
2. The settings (`SANDBOX_DEFAULT_PASSWORD` unset, no AI key).
3. The host (1.9 GB RAM, Linux PDF reader, cron, Nginx).
4. The real data (97 users, 54 unverified colleges, gender stored as a label).

So each feature falls into one of three rows:

| Class | Meaning | What to do |
|---|---|---|
| **A. Tested** | Cortex records a test that exercised the same code | Do not re-test its behaviour. On AWS, run only a signed-out load check and the one AWS-specific check in section 3 |
| **B. Not confirmed** | Cortex records the deploy but no test I could find | Test once on Vercel or the local isolated database **before** the AWS pack is built. Then treat as class A |
| **C. Never tested** | Changed after the last recorded test | Test once, as in class B |

Limits that apply to every test: no mail to an address that can bounce; no core account sign-in; no `@example.test` account on AWS; no write test on AWS production data; the owner's team does signed-in checks on AWS.

## 2. Test ledger

Evidence is what the Cortex notes say. I read `STATUS.md`, `domains/testing.md`, the pagination notes and the existing plan. I did not open every test file, so class B rows must be confirmed against `domains/testing.md` before Phase 1.

| Feature | Migration | Class | Evidence found | To do |
|---|---|---|---|---|
| Job search preferences (titles, work modes) | 126 | A | Targeted Jest after 126, Vercel save check (alias2), 2026-12-24 | AWS: migration adds NULL columns; one signed-in save by the owner's team |
| Willingness to travel | 128 | A | Jest, Vercel deploy, 2026-12-26 | Same as above |
| Job types | 129 | A | 127 targeted Jest, Vercel Full-time/Internship/Contract save returned 200 | Same as above |
| Certifications | 125 | A | Jest (search), Vercel smoke with alias1 to alias5, font checks | AWS: table is created empty; one signed-in add and delete by the owner's team |
| Not interested | 127 | A | Jest (32 passing), isolated synthetic campus, Vercel read-only smoke | AWS: table is created empty. No write test |
| Skill Insights and Skill Demand | none | A | 180 Jest tests, 10 Playwright cases at 1280 and 375 px, live local check | AWS: pages load. Content stays empty until 10 postings exist |
| College Reports events | none | A | Covered by the Skill Insights checks (paging 1 to 10 of 35) | Load check only |
| Assessment CSV refusal (PH-FN-23) | none | A | Local probes returned 422 on two cases, repeated after Vercel deploy | None |
| Bulk College Registration, mail queue, Manage Colleges paging | 130 to 133 | A | Already on AWS. Isolated runs and Gmail check passed | None. Keep, do not re-test |
| Manage Employers paging (pagination) | none | A | 22 Jest tests; production build run against an isolated database with 128 employers (paging, sort, filter, search, CSV, edit, deactivate, `?view=`, 390 px) | Load check, and compare the response shape to the AWS Colleges API |
| Job Tracker and application drafts | 120 | **B** | Migration applied on shared database. I found no recorded behaviour test | Test once locally (save draft, resume, withdraw note, apply with a new CV) |
| CV review and Replace CV | 121, 122, 123 | **B** | Synthetic test CVs exist on alias2 (`ZZ-QA-ERRORS`, `ZZ-QA-S4-DATA`), no recorded pass list | Test once on Vercel with those CVs. AI stays off on AWS, so test the no-AI path locally |
| Suggest Skills (rebuilt), Skill Dictionary | none | **B** | Notes say "deploy status not recorded" | Test keyword mode with AI off. Read one synthetic PDF and DOCX |
| Outcomes and alumni rules (PH-FN-06 to 10, 26, 27) | none | **B** | Deployed 2026-12-23, test list not found | Test once on Vercel with the Westbridge showcase accounts |
| Eligibility by graduation year (PH-FN-04, 09) | none | **B** | Not found | Test with one synthetic student per batch. This one matters most: AWS today blocks most students |
| Data export and permanent deletion cleanup (PH-DATA-01, 02) | none | **B** | Not found | Test on the local isolated database only. Never delete on AWS |
| Help Chat limits (PH-SEC-07, PH-OPS-03) | none | **B** | Fix is on AWS already (bulk-registration pack). Newer help text is not | Check the 500-character limit and rate limit once |
| Screen fixes (PH-UI list) | none | **B** | Screenshots in earlier chats, no recorded list | One pass at 1280 and 390 px |
| Admin Colleges list rewrite | none | **C** | Rewritten and deployed to Vercel today, no test run after the deploy | Test on Vercel signed in as Super Admin: search, status filter, sort, page size, CSV, `?view=` |
| Admin Colleges list rewrite on AWS | none | A | AWS already has the colleges paging pack from the same morning | Confirm AWS and Vercel return the same fields (`email`, `adminEmail`, `total`, `totalAll`) |
| Error logs column fix | none | **C** | CSS only. No test run | One signed-in look on Vercel at 1280 and 390 px, with a long route such as `/api/admin/bulk-college-registration/records/<id>` |
| Student CSV: blank semester on export, "None" skill ignored | none | **C** | One new Jest test only | Run the export and re-import once on the isolated database |
| Student bulk upload savepoints | none | **C** | Source change only; no test found | Import a file with one bad row between good rows on the isolated database. Good rows must survive |
| Audit Reports college filter (all colleges) | none | **C** | Source change only | Check the filter lists more than 100 colleges on the isolated database |
| Employer accounts without a profile (PH-FN-37) | none | Out of scope | AWS had none | None |

## 3. What still has to be tested for AWS only

These are the only new tests that belong to AWS itself.

| Check | Where | How | Who |
|---|---|---|---|
| Migrations 120 to 129 apply in order, then 133 and the live code still work | Local copy of the AWS structure | Rehearsal from Phase 2 of the existing plan | Me |
| Code before 124 reads `Male` and `Female` | Same | Open and save one student with each value | Me |
| Rollback before and after 124 | Same | Phase 2 step 7 | Me |
| Missing `SANDBOX_DEFAULT_PASSWORD` fails visibly | Same | Add student with and without the value | Me |
| PDF and DOCX reader works on Linux with the canvas package | EC2 staged folder | Phase 3 | Me, on the staged copy |
| Build fits in 1.9 GB RAM | EC2 | Phase 3 build log | Me |
| Signed-out route checks | AWS after swap | Phase 5 list | Me |
| Signed-in pages as each role | AWS after swap | Phase 5 list | Owner's team |
| Gender migration 124 | AWS | Recount first, then apply once the owner agrees | Me, with approval |

## 4. Release order

1. **Test the classes B and C rows on Vercel or the isolated database.** Fix only what fails, one fix at a time, and note each in `STATUS.md`. This costs no AWS risk.
2. **Commit and push** (only when you say so in that message). Vercel now runs the uncommitted working tree, including the Colleges, Employers and error-log changes. GitHub `main` does not have them. The AWS pack must be built from a commit, not the working tree, or it will miss the import fixes (existing plan, Phase 1).
3. **Build the AWS pack** with `git archive` from that commit.
4. **Rehearse** (section 3, first four rows). Stop for your approval before any AWS change.
5. **Stage, back up, apply migrations, swap, check, then 123 and 124** as in Phases 3 to 6 of the existing plan.
6. **Record** in `STATUS.md`, `deployment.md`, `database.md`, and rebuild the Cortex zip.

## 5. Open points

- Class B rows are "not confirmed", not "failed". Some may already have test evidence in files I did not read. Confirm against `domains/testing.md` before spending time.
- Employer pagination note says "Local only", but the working tree went to Vercel today. `STATUS.md` still says Not on Vercel and needs updating after step 2.
- Manage Colleges on AWS was built before the audit-report and `COLLEGE_ACTIVE_SQL` changes in the working tree, so AWS and Vercel may differ slightly. The pack in step 3 resolves that.
- Owner decisions C1 to C12 from the existing plan are still open. This ledger does not answer them.

## 6. Review: backfill, accidental deletion, release order (2026-12-30)

Checked against migrations 120 to 133 and the working tree. No destructive SQL runs in the pending migrations except `post-deploy/123` (drops one column) and `124` (rewrites gender values, replaces a CHECK). None of them uses DELETE or TRUNCATE.

### Backfill gaps found (add to Phase 0 and Phase 4)

| # | Gap | Why it matters | Smallest fix |
|---|---|---|---|
| B1 | Posting batch year changed meaning. The old AWS code matched it to the student's admission year; the new code matches the graduation year | The one AWS posting may have been entered under the old meaning. If so, students are blocked after the swap | Phase 0: read that posting's batch year and compare it with the students' graduation years. If wrong, owner confirms and one value is corrected. No rule change |
| B2 | Students with no graduation year can no longer apply (the message says to ask the placement office) | Earlier count was 26 of 26 filled, but imports on AWS since then may differ | Phase 0: recount students with NULL graduation year. Fill from the college's own data only with owner approval |
| B3 | `tenants.short_code` has no migration in the repo, yet student import and system IDs read it | A database built from the repo fails every import. AWS probably has the column, as its import works | Phase 0: confirm the column on AWS in the schema compare. Add a migration as a separate change |

Already covered and needing nothing more: gender (124), the new nullable preference columns (126, 128, 129), the empty new tables (120, 121, 125, 127), settings defaults, and accounts, passwords, verification and approvals (untouched).

### Accidental-deletion gaps found

| # | Gap | Fix |
|---|---|---|
| D1 | Migration 123 drops `expires_at`, which is irreversible without the dump. Nothing needs it after 122 made it optional | Leave 123 out of this release. Run it later, or never |
| D2 | The Placement Hub dump is made but never test-restored | Add to Phase 4: restore the dump into a scratch database and compare row counts before the swap |
| D3 | New code deletes a student's stored files on permanent deletion. AWS has never run this. S3 list and delete permissions and bucket versioning are unverified | Phase 0: check bucket versioning and the delete permission. Deletion is limited to `students/<user id>/` and only runs when a college admin or Super Admin deletes a student. Tell the owner's team before the swap |
| D4 | Deleting older rollback folders (Phase 7) is irreversible | Keep as planned: only with approval, newest kept |

### Release order check

| Question | Answer |
|---|---|
| Is everything local on GitHub? | **No.** GitHub `main` is `7615144` with 0 commits ahead. The working tree has 38 modified and 10 untracked paths that are not committed |
| Is everything local on Vercel? | Yes, since the 2026-12-30 deploy of the working tree. That includes Colleges and Employers paging, the import fixes, the Audit Reports filter and the first error-logs fix. The later error-logs date-wrap tweak is not deployed |
| Did AWS get anything before GitHub and Vercel? | Yes, two items: Manage Colleges paging (`20261230-colleges-paging`) and the import fixes PH-FN-31 to 33. Vercel now has both. GitHub does not |
| Rule for the rest | Commit, push to GitHub and deploy to Vercel first (existing Phase 1). The commit must include the untracked files `adminCollegesList.js`, `adminListPaging.js`, `TablePagination.jsx` and the new tests. Without them the tracked pages do not build |

### Test data location

All test databases and scripts from the 2026-12-30 checks are in `%TEMP%\ph-isolated-pg` (the throwaway Postgres, the `ph_nine` database, scripts and screenshots), outside `campus-placement-multiuser`. Nothing from them is in the repo, untracked, or on GitHub.

## 7. Test results (2026-12-30, evening)

All nine rows that were class B or C were tested on an isolated local database and app. Nothing touched Vercel, AWS or the shared database.

| Row | Result |
|---|---|
| Application outcomes and alumni rules | Passed (employer withdraw and re-apply with the new CV, student withdrawal final, employer decline, offer declined and expired close the application) |
| Eligibility by graduation year | Passed (a posting for the joining year is refused, a missing graduation year gives a clear reason) |
| Data export and deletion | Passed for the database and export. Stored-file deletion cannot be tested without S3; stubbed unit tests pass. Still open on AWS: S3 versioning and delete permission |
| Help Chat limits | Passed (500 characters, 10 a minute signed in, 40 a minute per address, no AI key) |
| Admin Colleges rewrite, error logs layout, student CSV, bulk-upload savepoints, Audit Reports filter | Passed. The error logs layout got a second fix (date wraps) after the check showed the Actions column sitting behind a scroll at 1280 px |
| Contact column not validated (added later the same day) | Passed: 73 validation tests, 33 database-backed tests, full Jest 3,042 passing. Live on Vercel and AWS (`20261230-contact-name`) |
| Manage Employers paging | Passed earlier (22 tests and a 128-employer run) |

Not tested: the employer routes that set Withdraw or Decline (states were seeded and the student side was tested), the drives apply route, and newer help text.