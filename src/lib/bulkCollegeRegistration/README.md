# Bulk college registration

Super Admin upload of a CSV, `.xls` or `.xlsx` college list. Page `/dashboard/admin/bulk-college-registration`, UI in `src/components/admin/bulkCollegeRegistration/`, APIs under `/api/admin/bulk-college-registration/`, tables from migration 130, linked outstanding rows from migration 131, email-slot holds from migration 132.

| File | Owns |
|---|---|
| `statuses.js` | Limits and labels. Safe to import in the browser |
| `parse.js` | File checks, worksheet choice, header aliases. Keeps passwords in a separate map |
| `validate.js`, `names.js` | Row categories, duplicates, conflicts. The contact column is not validated: any text is kept, a blank one uses the college name |
| `credentials.js` | Password lookup for one request and bcrypt hashing |
| `service.js` | Preview, save, claims, account creation, email outcome, retry, resend, fresh registration, reconciliation |
| `queries.js` | Tracking reads, live verification status, college history |
| `export.js` | Templates and result downloads |
| `http.js` | Guard and handlers for every route |

## Rules

- `service.js` repeats the inserts of `src/app/api/auth/register/route.js`. Change both together. It does not call `notifyRegistrationSubmitted`.
- Different colleges in one file may share a password. Each password must still meet the strength rules. Do not add a uniqueness check across colleges. Two rows for the same college with different passwords still conflict. `RETIRED_CATEGORY_LABELS.repeated_password` exists only to export rows saved earlier; those rows stay excluded.
- Never store, log or return a password, hash or token. Handlers catch every error so `withApiHandlers` cannot record request data.
- Do not call `query` inside a transaction; the serverless pool has one connection.
- Audit rows go in on the transaction client with `tenant_id` NULL, which keeps them out of college audit exports.
- Only `statuses.js` may reach the browser. `xlsx` is server-only.
- Preview stays read-only. Closing resolved outstanding rows is an explicit `POST .../resolve` or happens at the start of processing. It creates no account and sends no email.
- An identical file with outstanding registrations must be resumed. A later different file that repeats the same email and college identity is stored as `linked`, not as a second pending row.
- Tracking pages default to 10 rows (10, 25 or 50). Upload preview stays at 25. Export is independent of page size and refuses a silent truncation above 50,000 matching rows.
- Outstanding counts ignore pending rows whose college already exists. Those rows stay stored as pending until resolve or processing closes them. CSV row numbers are physical starting lines. Passwords longer than 72 bytes are refused in this module only. Duplicate rows keep `Duplicate of row N` and then the original row’s own outcome.
- History loads 400 events at a time. `GET /records/[id]?historyBeforeId=` returns the next older page. Concurrent register, retry, resend and register-again reserve a row in `college_registration_mail_holds` before sending. Already Registered verification is shown only for a college admin whose email and college name both match. A blank verification expiry is still usable, matching `/api/auth/verify-email`.

Tests: `__tests__/validation.test.js`; `__tests__/service.pg.test.js` needs `PH_ISOLATED_TEST_DATABASE_URL` and `--runInBand --forceExit`.
