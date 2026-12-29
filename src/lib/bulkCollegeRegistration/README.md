# Bulk college registration

Super Admin upload of a CSV, `.xls` or `.xlsx` college list. Page `/dashboard/admin/bulk-college-registration`, UI in `src/components/admin/bulkCollegeRegistration/`, APIs under `/api/admin/bulk-college-registration/`, tables from migration 130.

| File | Owns |
|---|---|
| `statuses.js` | Limits and labels. Safe to import in the browser |
| `parse.js` | File checks, worksheet choice, header aliases. Keeps passwords in a separate map |
| `validate.js`, `names.js` | Row categories, duplicates, conflicts, repeated passwords, bulk-only name rules |
| `credentials.js` | Password lookup for one request and bcrypt hashing |
| `service.js` | Preview, save, claims, account creation, email outcome, retry, resend, fresh registration, reconciliation |
| `queries.js` | Tracking reads and live verification status |
| `export.js` | Templates and result downloads |
| `http.js` | Guard and handlers for every route |

## Rules

- `service.js` repeats the inserts of `src/app/api/auth/register/route.js`. Change both together. It does not call `notifyRegistrationSubmitted`.
- Never store, log or return a password, hash or token. Handlers catch every error so `withApiHandlers` cannot record request data.
- Do not call `query` inside a transaction; the serverless pool has one connection.
- Audit rows go in on the transaction client with `tenant_id` NULL, which keeps them out of college audit exports.
- Only `statuses.js` may reach the browser. `xlsx` is server-only.

Tests: `__tests__/validation.test.js`; `__tests__/service.pg.test.js` needs `PH_ISOLATED_TEST_DATABASE_URL` and `--runInBand --forceExit`.
