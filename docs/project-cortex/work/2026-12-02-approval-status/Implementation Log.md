# Implementation Log — "Reactivate" on new registrations (executed 2026-12-02 / 03)

Plan: workspace `aws deploy/AWS-PUSH-PLAN-2026-12-02-ph-approval-status.md`. Scripts + one-time fill: `aws deploy/push-2026-12-02-ph-approval/` (fill script `backfill-119.js` is not in the app).

## Change (git `bfc8c0e`)

- Migration **119**: `users.registration_approved_at TIMESTAMPTZ` + trigger `trg_users_registration_approved_at` (stamps it when a `college_admin` / `employer` becomes active, any code path).
- `src/lib/collegePlatformStatus.js`: statuses `active`, `pending_approval`, `awaiting_verification`, `rejected`, `inactive` (deactivated), `no_admin`; `activateAction` = approve / reactivate / none. Shared `COLLEGE_ADMIN_STATUS_FLAGS_SQL`, `collegeStatusFromRow`, `employerStatusFromRow`.
- Colleges list + detail, employers list + detail use it. Profile / employer screens show Approve & activate only for pending, Reactivate only for deactivated, otherwise a link to Onboard colleges & employers plus the reason.
- Guards: college activate refused (409) when no admin is verified and not rejected; employer activate refused (409) when email unverified or rejected.
- Pending registrations (GET / POST) and the export pending count skip accounts with `registration_approved_at` set (deactivated accounts no longer appear there).

## Blank-fill (temporary script, then removed from the server)

| Database | Filled | Left empty |
|----------|--------|------------|
| Local / Vercel | 39 (12 college admins, 27 employers, all active) | 23 (13 rejected, 9 unverified, 1 verified-pending) |
| AWS | 8 (6 college admins, 2 employers, all active) | 2 verified-pending ("happy", "techwell") |

Local/Vercel fill touched 8 core demo accounts (this column only; no sign-in, no mail).

## Verification

- 28 new unit tests pass; full Jest: 382 pass, 3 fail — the same 3 fail on unchanged code (pre-existing: publish-visibility integration, getRoleDisplayName, StudentOpportunityApplyButton).
- Temp route test on local DB (SELECT-only, deleted): colleges 12 Active, none Reactivate; employers 20 Active / 7 Awaiting email verification / 5 Rejected / 1 Pending approval, none Reactivate; Onboard list 10 (9 unverified, 1 verified); trigger stamps on activation, leaves students alone (rolled back).
- Lint clean; local `next build` passed. Vercel `deploy.bat` exit 0, aliased to `campus-placement-omega.vercel.app`.
- AWS: migration in one transaction (`MIGRATE_119_OK`, column + trigger present), dry run 8, fill 8 (`BACKFILL_OK`); pack sha256 `5392AEDC…A1CA` matched; Path B swap rollback `~/placementhub-old-20261203-1230`; `/login` 200, admin APIs 401 signed out, InternSafar 200 (PID 206368 unchanged); new process logged only the SQLite warning. AWS labels: 6 colleges Active, "happy" Pending approval; 2 employers Active, "techwell" Pending approval.

## Not verified

- Signed-in screens in a browser (needs a genuine Super Admin, not a core account).
- No approve / reject / resend run (they send mail).

## Process notes

- Remote checks: `pgrep -f <name>` run over ssh matches its own command line; check by `ps` without the pattern in the command, or check for the finish marker in the log only.
- Long ssh scripts with `sleep` sometimes return no output here; use short single commands.
