# Manage Employers pagination (2026-12-30)

Local only, uncommitted (owner asked for local only on 2026-12-30). Not on GitHub, Vercel or AWS.

## What was wrong

Manage Employers had the same fault as Manage Colleges (`../2026-12-30-colleges-pagination/`). `GET /api/admin/employers` returned the newest 50 employers and no total, and the page searched, filtered, sorted and exported only those. No employer was hidden yet: AWS had 3 and Vercel 33 on 2026-12-30.

## Fix

- API: `GET /api/admin/employers?page=&limit=&sort=&status=&q=`, Super Admin only (401 otherwise). Paging, sort and search limits match the colleges list. `status` `verified`, `pending` or `blocked`, with the same meaning as `employerVerifiedFilterFn`; other values 400. `q` matches company name, industry, contact person, contact email and the account holder's name and email. Returns `{ employers, total, totalAll, page, limit, sort }`; rows add `accountEmail`. Callers that need every employer use `fetchAllAdminListRows` in `src/lib/adminListPaging.js`.
- Page: `/dashboard/admin/employers`, using `src/components/table/TablePagination.jsx`.
- Paging, search, verification filter and sort run on the server across every employer. 25 rows by default; 10, 50 or 100 can be chosen.
- Search covers company, industry, email and contact name. Each row shows the sign-in email under the company name.
- CSV export covers every page. After an edit, approval or (de)activation the list reloads, so a row that no longer matches the filter leaves it.
- `?view=<id>` links still open any employer, including one on another page.
- Shared query, URL and export helpers moved to `src/lib/adminListPaging.js`. `src/lib/adminCollegesList.js` keeps its exports and behaviour and now calls them.
- Runtime files: `src/lib/adminListPaging.js` (new), `src/lib/adminCollegesList.js`, `src/app/api/admin/employers/route.js`, `src/app/dashboard/admin/employers/page.js`. No migration, backfill or env change.

## Checks

Jest: `src/lib/__tests__/adminEmployersList.test.js` and `src/app/dashboard/admin/employers/__tests__/page.test.jsx`. 22 targeted tests passed across 5 suites, including the colleges list tests. A production build of the AWS tree with this change was checked against an isolated database with 128 employers: paging, rows per page, sort, verification filter, email search, full CSV export, deactivate and reactivate, edit, empty and error states, a `?view=` link to an employer on a later page, 390 px width and Manage Colleges.

## Employer accounts without a company profile (Vercel)

Found while checking this list. 17 employer logins created in May and June 2026 on the shared local/Vercel database have no `employer_profiles` row, so they do not appear on Manage Employers. No data was changed.

- Cause: `scripts/delete_test_employers.py` lists orphan logins before it deletes profiles, so the logins of the profiles it deletes stay behind. The only profiles older than 2026-06-19 are the five that script protects. There is no log of the run; mail logs start in August and audit logs in October.
- 12 of the 17 are clearly seed or test accounts. Five others (four rejected Gmail sign-ups from 18–21 May and one unverified sign-up on 2 June) **need project-owner confirmation**.
- 11 are still active and can sign in without a profile. Their emails stay taken. Recorded as PH-FN-37.
- AWS had none on 2026-12-30.
