# Domain: API contracts

## Responsibility

Rules for API response shapes, errors, authorization and status values.

## Central sources

| Path | Role |
|------|------|
| `src/app/api/README.md` | API inventory |
| `src/lib/platformErrorRoute.js` | `withApiHandlers` |

## Confirmed behaviour

The API inventory (groups, counts, who may call each group, conventions) is kept next to the code in [`src/app/api/README.md`](../../../src/app/api/README.md). Per-role page → API tables are in each `src/app/dashboard/<role>/README.md`. Open `src/app/api/` for the live endpoints. Refreshed 2026-12-22.

## Contract rules

1. **Response shapes are contracts.** Before changing a response, find every caller (`rg "/api/<path>" src qa`) including Playwright specs and runners, and keep old fields until all callers move.
2. **Errors:** handlers are wrapped in `withApiHandlers` (`src/lib/platformErrorRoute.js`), which logs to `platform_error_logs` and returns a reference code. Messages shown to users are fixed text; never return raw database, provider or stack details.
3. **Auth in every handler:** session → role gate → server-resolved tenant → ownership. Never accept a tenant, role or user id from the request body as authority.
4. **Status values** are part of the contract. Application, offer, posting-visibility and approval statuses are checked in SQL, Jest tests and Playwright specs; adding or renaming one needs a migration (CHECK constraints), the shared normaliser in `src/lib`, and the screens that filter by it.
5. **Caching:** placement list APIs are `no-store` (middleware) and handlers set `dynamic = 'force-dynamic'`; do not add caching to per-user data.
6. **Labels and IDs used by tests** (menu labels, button text such as "Approve for campus", Playwright selectors) are contracts with `qa/`.
7. No secrets, keys or provider names in responses.

## Stable contracts worth knowing

| Contract | Where |
|---|---|
| Apply gate (who may apply, messages) | `src/lib/getApplyBlockReason.js`, `studentApplyMessages.js` |
| Assessment CSV / online eligibility | `POST /api/employer/assessments/upload` and online save reject alumni on campus programs and drives, campus students on alumni jobs, and graduation-batch mismatches (`assessmentUploadEligibility.js`). Ineligible CSV rows return 422 with review errors. On Vercel 2026-12-26 after `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6` (PH-FN-23). AWS not deployed |
| Posting visibility per college | `src/lib/jobPostingVisibility.js`, `jobPostingCollegeApproval.js` |
| Offer status + latest offer | `src/lib/offerStatusNormalize.js`, `offersLatestFlag.js`, `applicationOutcomeSync.js` |
| Student-facing application outcome | `src/lib/applicationOutcome.js`. Student application lists also return `outcomeLabel`, `outcomeAlert` and `canReapply`. Drives and opportunities `currentStudent` includes `eligibilityGroupCode` and `eligibilityGroupName` |
| CV review response | `src/lib/resumeReview/assembleReview.js` (fixed categories and messages) |
| Suggest Skills response | `src/app/api/student/profile/suggest-skills/route.js` header |
| Student certifications | `GET/PUT /api/student/certifications` — session student only; `revision` required on PUT; missing table: GET 200 `available: false`, PUT 503; stale revision 409 |
| Certification catalogue | Student GET `/api/student/certification-catalogue` (active entries). SuperAdmin GET/POST `/api/admin/settings/certification-catalogue` with `baseVersion` |
| College / employer certification read | `GET /api/college/students/[id]/certifications` (tenant staff). `GET /api/employer/applications/student-certifications?studentId=` (`canEmployerAccessStudent`) |
| Student Not interested | `POST`/`DELETE /api/student/opportunity-exclusions` body `{ kind, opportunityId }`. Session student only. Missing table 503. Application or draft 409. Listing APIs add `notInterestedItems` or `notInterestedDrives` and `notInterestedAvailable`. Shared database and Vercel 2026-12-26 after migration 127. AWS not deployed |
| Student job preferences | `GET /api/student/profile` returns `preferredLocations`, `preferredJobTitles` and `preferredWorkModes` as arrays. PUT still accepts a legacy comma string for locations. Preferences PUT may send `preferencesBaseline`; stale preference save returns 409. `GET /api/student/profile/preference-suggestions` returns only `titles` and `locations`. Relocation GET stays `willingToRelocate` with `!== false`. |
| Extended job preferences (shared database 2026-12-26; 129 applied) | Student GET/PUT use `preferredJobTypes` as an array of `full_time`, `part_time`, `internship`, `contract`. Missing column maps to `[]`. Omitted keys keep the stored list. Invalid values are 400. A non-empty list while `preferred_job_types` is missing is 503 with no partial preference write. Salary GET `0` compatibility stays; blank and `0` store `NULL`. Max below min is 400 when min and/or max is sent. College GET/PATCH/POST use `preferred_job_types` the same way. Employer `GET /api/employer/applications/student-profile` may include `preferredJobTypes` through `profileFromDb` and still omits `willingToTravel`. |
| Willingness to travel (shared database 2026-12-26; 128 applied) | Student GET/PUT use `willingToTravel` as `true`, `false` or `null`. College GET/PATCH/POST use `willingToTravel` / `willing_to_travel` the same way. Omitted keys keep stored travel, including `NULL`. Older baselines that omit travel copy the stored value before the 409 compare. Invalid travel is 400. Yes/No while `willing_to_travel` is missing is 503 with no partial preference write. Employer `GET /api/employer/applications/student-profile` omits `willingToTravel` and still returns `willingToRelocate`. |
| College job preferences | College student GET returns the same preference arrays. PATCH omission keeps stored preferences. `preferencesBaseline` uses the same 409 rule. `GET /api/college/students/preference-suggestions` is college staff of that tenant |
| Skill Insights (on Vercel 2026-12-29) | `GET /api/student/skill-insights` (`days`, `types`, `relevant`) and `GET /api/college/reports/skills` (`days`, `types`, `department`, `batch`). Read-only. 401 signed out or wrong role; 400 bad filter or no tenant; 403 other audience's type; 503 generic. 200 `state`: `gated` (student), `insufficient_data`, `ready`, `too_large`. Shapes in `src/lib/skillInsights/response.js`; examples in `qa/fixtures/skill-insights/`. Unknown parameters are ignored. Withheld coverage is `null`. `testDataNotice` is false while `SHOW_TEST_DATA_NOTICE` is off (on Vercel, 2026-12-29). The handler sets `private, no-store` and middleware rewrites it to `no-store, max-age=0` |
| Opportunity search interpret | `src/app/api/student/opportunity-search/interpret/route.js` + `aiSearch/intentSchema.js` |
| College account setup | `GET /api/registration/complete` returns `contactName`, `phone`, `firstName`, `lastName`, `city`, `state`. Completion POST accepts optional `contactName` or the older `firstName` / `lastName`. Service: `src/lib/collegeOnboarding.js`. The external `/api/integrations/college-onboarding/registrations` route and the BIZATHON monitoring routes were removed 2026-12-29 (Vercel `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D` and GitHub `main`). |
| Bulk College Registration | Base `/api/admin/bulk-college-registration`. Super Admin only (401 otherwise), 403 when impersonating or cross-site, 503 `unavailable` without migrations 130, 131 and 132. `GET /template`, `GET /export` (`format=csv\|xlsx`; same filters as records; refuses more than 50,000 matches instead of silently truncating). `POST /preview` and `POST /batches` (`requestKey` UUID) take a multipart `file`. Preview stays read-only. Since 2026-12-30 (Vercel and GitHub) preview no longer returns `passwordStatus: repeated` or the `repeated_password` category, and `counts.categories` has no `repeated_password` key; older saved rows can still carry that category. `POST /batches` returns 409 `resume_required` when the same file still has outstanding rows. `GET /batches` (`q`, `page`, `focusId`) returns a page of uploads, `outstandingBatches` (`outstanding` is still-actionable work; `needsUpdate` is pending or failed rows whose college now exists), and email capacity. `POST /batches/[id]/reconcile` (`file`) stays read-only. `POST /batches/[id]/resolve` marks pending or failed rows already registered elsewhere; no account or email. `POST /batches/[id]/process` (`recordIds` JSON, max 10, `file` or one `password`, optional `resume`, `confirmed`) returns `{results, unprocessed, stopReason, capacity}`. `GET /records` (`q`, `status`, `emailStatus`, `verification`, `batchId`, `page`, `pageSize` 10\|25\|50, default 10) returns `page`, `pages`, `pageSize`, `total`. `GET /records/[id]` (`historyBeforeId` optional audit id) returns the record, that row’s attempts, a college timeline of up to 400 events, `timelineHasMore` and `historyCursor`. `POST /records/[id]/{retry,resend,reregister}`; 409 on state conflicts, 429 when the allowance is used. |
| Email retry queue (2026-12-30) | `/api/admin/email-logs/queue`, Super Admin only (401 otherwise). `GET ?status=&search=&limit=` returns `{ installed, items, counts, workerEnabled, capacity }`; `status=active` groups pending, sending, unknown and failed. `GET ?view=reconciliation` returns the read-only missed-email report. `POST { action: "run" }` or `{ action: "retry" \| "cancel", id }`; 400 invalid, 409 no longer changeable, 503 without migration 133. Stored content is never returned. |
| Email queue cron (2026-12-30) | `GET` or `POST /api/cron/mail-queue` with `Authorization: Bearer $CRON_SECRET`. 401 when the secret is missing or wrong. Returns counts sent, retried, failed, cancelled and expired. |
| Queued email fields (2026-12-30, additive) | `GET /api/admin/email-logs` rows may carry `queue`. `POST /api/admin/pending-registrations` and `POST /api/admin/colleges` may add `emailQueued` and `emailNotice` (resend puts the notice in `message`, and returns 503 when skipped and not queued). `POST /api/auth/register` may add `verificationEmailQueued` with `verificationEmailSent: false`. |
