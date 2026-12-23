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
| Posting visibility per college | `src/lib/jobPostingVisibility.js`, `jobPostingCollegeApproval.js` |
| Offer status + latest offer | `src/lib/offerStatusNormalize.js`, `offersLatestFlag.js`, `applicationOutcomeSync.js` |
| Student-facing application outcome | `src/lib/applicationOutcome.js`. Student application lists also return `outcomeLabel`, `outcomeAlert` and `canReapply`. Drives and opportunities `currentStudent` includes `eligibilityGroupCode` and `eligibilityGroupName` |
| CV review response | `src/lib/resumeReview/assembleReview.js` (fixed categories and messages) |
| Suggest Skills response | `src/app/api/student/profile/suggest-skills/route.js` header |
| Opportunity search interpret | `src/app/api/student/opportunity-search/interpret/route.js` + `aiSearch/intentSchema.js` |
| College onboarding integration | `src/app/api/integrations/` + `src/lib/collegeOnboarding.js` |
