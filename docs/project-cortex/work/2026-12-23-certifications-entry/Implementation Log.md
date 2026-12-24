# Certifications Entry — implementation log

| | |
|---|---|
| Date | 2026-12-24 |
| Status | Migration 125 applied to the shared database. Deployed to Vercel, including the later search combobox and form-control font inherit fix. Not committed, not pushed, not deployed to AWS. |

## What landed

- Table `student_certifications` in `db/migrations/125_student_certifications.sql`. Additive. Normal application rollback leaves the table so saved rows stay.
- Student tab **Certifications** on My Profile. APIs `GET/PUT /api/student/certifications` and `GET /api/student/certification-catalogue`.
- SuperAdmin **Certification catalogue** tab and `/api/admin/settings/certification-catalogue`.
- College read-only section and `GET /api/college/students/[id]/certifications`.
- Employer read-only tab and `GET /api/employer/applications/student-certifications`.
- Student data export includes certifications. **Certificates (Future)** removed. **Completion Certificate (Future)** stays.

## Safeguards

- 61 starter names and issuers checked against provider pages. Official-name corrections are in `src/lib/certificationCatalogue/builtIn.js`, with earlier names kept as aliases.
- Migration number 125 was free. No 126 file exists.
- Profile GET and college student SELECT were not given a certifications query.
- Student PUT requires `revision` and locks the student profile row. Catalogue POST requires `baseVersion`. Stale writes return 409.

## Shared database and Vercel (2026-12-24)

- Applied `125_student_certifications.sql` to the shared Supabase database used by local and Vercel. Verified table, checks, FK and index. AWS unchanged.
- Deployed with `deploy.bat`. Production `dpl_8hw9Se5zKgiLUKzXWhkm8i2MXzdN`, aliased to `https://campus-placement-omega.vercel.app`.

## Checks (2026-12-24)

- Jest certifications suites: 8 passed, 34 tests.
- Unauthenticated production calls to the five new APIs returned 401. `/` opened the sign-in form.
- Signed-in smoke used alias1–alias5. Student catalogue returned 61 entries. Student save and restore succeeded. College, committee and employer read-only views loaded. SuperAdmin was not signed in.
- Core accounts were not used. No mail was sent.

## Search UI (2026-12-24)

- Combined Search certifications and Certification name into one editable combobox.
- Results use the live SuperAdmin catalogue. Ranking prefers exact, prefix and word-prefix matches. `Da` no longer returns Azure Fundamentals or CKA.
- Dropdown overlays later fields. Keyboard, empty results and custom names are supported.
- Jest search and section tests passed. A failed catalogue load now leaves custom name entry available instead of staying on Loading.
- Local browser check with alias2: `Da` results, keyboard pick, empty state, mobile width. Cancelled without saving.
- Deployed to Vercel with `deploy.bat`: `dpl_3LabRtVu3FdSgQALr2PLgcZ2Ac2S`. Production alias2 check: `Da` results, keyboard pick, Cancel without save.

## Form typography (2026-12-24)

- Preflight is off, so native month inputs and the description textarea used browser fonts while the other fields used Arial.
- `src/app/globals.css` now sets `input`, `textarea` and `select` to `font-family: inherit`.
- Local and Vercel alias2 checks: those Certifications fields and the other text fields all computed as Outfit 14px. Cancelled without saving.
- Deployed to Vercel with `deploy.bat`: `dpl_BUYtVrfjPEbAH6ENoPq38xuYGkg8`.

## Remaining

- SuperAdmin catalogue screen still needs an authorised SuperAdmin test account.
- Concurrent stale-save 409, export download, and catalogue edit were not exercised on Vercel.
- AWS still needs migration 125 and a code pack. GitHub `main` has this work as of 2026-12-24 (product commit `86467ff`).
