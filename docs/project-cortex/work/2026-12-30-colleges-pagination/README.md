# Manage Colleges pagination (2026-12-30)

Live on AWS as `20261230-colleges-paging` (2026-12-30). Uncommitted in the local working tree; not on GitHub or Vercel.

## What happened

Older colleges were reported deleted on AWS. None had been deleted. `GET /api/admin/colleges` has returned the newest 50 rows by default since the first commit in this repository (July 2026) and sent no total. The page never asked for another page and treated those 50 as the whole list. AWS passed 50 colleges on 2026-12-29 at 12:21 IST. On 2026-12-30, 16 of 66 colleges were hidden, including 10 of 11 active ones. Vercel has 29 colleges, so the fault did not show there.

## Fix

- API: `GET /api/admin/colleges?page=&limit=&sort=&status=&q=`, Super Admin only (401 otherwise). `limit` default 50, max 100. `sort` `name_asc`, `name_desc`, `date_desc` (default), `date_asc`; unknown falls back to the default. `status` `active` or `inactive` (every non-active status); other values 400. `q` (max 200) matches college name, city, NAAC, college email and each college admin's name and email. Returns `{ colleges, total, totalAll, page, limit, sort }`; rows add `email` and `adminEmail`. A page past the end returns no rows. Callers that need every college use `fetchAllAdminColleges` in `src/lib/adminCollegesList.js`.
- Page: `src/app/dashboard/admin/colleges/page.js` with the shared pager `src/components/table/TablePagination.jsx`.
- `COLLEGE_ACTIVE_SQL` in `src/lib/collegePlatformStatus.js` filters by status in SQL.
- `src/components/audit/AuditReportsPage.jsx` loads every college for its filter, which was capped at 100.
- Prevention: `domains/ui-ux.md` → "Lists and data tables", hard constraint 15 in `PROJECT_INDEX.md`, rule 8 in `domains/api-contracts.md`.

## Checks

Jest: `src/lib/__tests__/adminCollegesList.test.js` and `src/app/dashboard/admin/colleges/__tests__/page.test.jsx`. 73 targeted tests passed across 8 suites. A production build of the AWS tree with this change was checked against an isolated database with 131 colleges: paging, rows per page, sort, status filter, email search, full CSV export, profile and back, empty and error states, 390 px width and the Audit reports college filter.

## AWS release

- **Change:** the `20261230-mail-queue` tree plus only Manage Colleges pagination (2 files added, 4 modified). sha256 `7E8D1915…5BA5`. Scripts: workspace `aws deploy/push-2026-12-30-colleges-paging/` and `~/push-2026-12-30-colpage/`.
- **Schema / backfill / env / cron:** none. The crontab is unchanged.
- **Checks:** the new queries ran read-only on the AWS database: all 66 colleges reachable, 11 active and 55 inactive, and the previously hidden college was found by email and contact name. After the swap, public pages 200, admin pages redirect to `/login`, protected APIs 401 and the new page code is served. InternSafar was not restarted. No signed-in check and no mail on AWS.
- **Rollback:** `bash ~/push-2026-12-30-colpage/rollback.sh 20261230-1005` restores `~/placementhub-old-20261230-1005`. Older rollback folders were kept. Disk after: 82% used (5.4 GB free).
- **GitHub and Vercel:** not touched. The same code is uncommitted in the local working tree.
