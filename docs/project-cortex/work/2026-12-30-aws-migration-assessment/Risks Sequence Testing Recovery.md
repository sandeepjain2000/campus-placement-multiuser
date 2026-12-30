# Risks, execution sequence, testing, backup and recovery

## Risks

| ID | Risk | Confirmed? | Likelihood | Impact | Prevention | Detection | Recovery |
|----|------|------------|------------|--------|------------|-----------|----------|
| R1 | 124 CHECK applied while `Male`/`Female` remain | Confirmed data condition | High if order is wrong | Profile saves fail | Preview, deploy canonical writers, then 124 | Gender group-by | Restore PH dump |
| R2 | Migration files run with `uuid_generate_v4()` | Confirmed missing extension | High if files are unedited | 120/125/127 fail | Rewrite server copies to `gen_random_uuid()` | Apply error | Fix file, re-run; files are transactional |
| R3 | New code deployed before additive tables/columns | Confirmed AWS lacks 120–132 | High if order skipped | Job Tracker, CVs, preferences, bulk page fail | Additive schema before swap | Signed-out/in smoke | App rollback; leave additive schema |
| R4 | 123 drops `expires_at` while old code still live | Known from migration header | High if order wrong | My CVs fails | 123 only after new code verified | CV list error | Forward-fix: restore column from dump or redeploy new code |
| R5 | Pending 54 college registrations rewritten or mailed | Confirmed live rows | Medium | Colleges cannot finish signup; bounce risk | No status fill; no mail during migration | User counts by state | Restore PH dump |
| R6 | Password or identity reset | Not present in planned migrations | Low if 062 stays retired | Mass lockout | Never run 062 or seed scripts | bcrypt count and login check | Restore PH dump |
| R7 | Whole-RDS restore | Standing rule | High impact if done | InternSafar rollback | Placement Hub-only dump/restore | `ip_users` count | Do not restore whole instance |
| R8 | Help Chat developer rows remain active | Confirmed 10 active | High until BF-HELP | Credential leak | BF-HELP + new code | Active developer count | Re-run deactivation |
| R9 | New student create without `SANDBOX_DEFAULT_PASSWORD` | Confirmed unset | High after code swap | College cannot add students | Add env name before swap | Add-student error | Set env, restart PH only |
| R10 | Disk full during staged build | 10G free; historical builds ~2.3G | Medium | Build fails | Check disk; prune old folders only with approval | `df` | Live app stays if staging fails |
| R11 | Writes during migration | Production is receiving registrations | Medium | Dump stale vs live | Short write pause or accept replay; dump immediately before | Compare counts after | Re-dump / forward repair |
| R12 | Mail or cron fires during rehearsal | Possible if production env copied | Medium | Bounce / rollover | Mock mail; do not run cron | Mail logs | Stop job; no bounce tests |
| R13 | App rollback after 124/123 | Additive leftover is OK; CHECK/drop are not fully backward | Medium | Old code may write `Male` and fail CHECK | Keep old code off after 124, or delay 124 | College CSV save | Forward recovery |
| R14 | PostgreSQL 18 vs 17 surprise | Confirmed version gap | Low–medium | Unexpected SQL | Rehearse on PG 18 | Rehearsal logs | Fix SQL before production |
| R15 | InternSafar restarted | Standing risk | Low if runbook followed | Sibling outage | Restart only `placementhub` | PM2 PIDs | Start InternSafar only if it actually stopped |

## Safest sequence (not executed)

1. Owner locks the target tree: Vercel 2026-12-30 follow-up vs GitHub `fafb41e`.
2. Re-read AWS schema and account-state counts. Stop if they differ materially from this assessment.
3. Take a Placement Hub-only dump. Record InternSafar table list and `ip_users` count. Do not snapshot-restore RDS.
4. Restore that dump into an isolated PostgreSQL 18 database.
5. On the copy, rewrite UUID defaults, apply 120, 121, 122, 125, 126, 127, 128, 129, 130, 131, 132.
6. Deploy target code to the isolated app.
7. Run BF-124 preview and fill; apply 124.
8. Run BF-HELP.
9. Verify existing AWS-like accounts: active users sign in; pending users stay pending; hashes unchanged.
10. Apply post-deploy 123. Verify My CVs.
11. Repeat the same order on production only after a separate approval.
12. Add approved env names. Path B staged build and swap. Restart only `placementhub`.
13. Post-deploy smoke: `/login` 200, signed-out APIs 401, InternSafar PID unchanged.
14. Signed-in checks with one genuine account only. No core accounts. No bounce mail.
15. Update Cortex. Keep the newest rollback folder.

Additive, backward-compatible schema is the default. A short maintenance window is still recommended because production is receiving registrations and the code jump is large.

Split these steps:

- 121/122 before code; 123 after code
- 124 after canonical-writing code
- env names needed at process start before the swap
- Bulk College Registration only with 130–132 and `xlsx`

## Testing strategy

Rehearse on a restored AWS dump, not an empty database.

Must include:

- schema comparison before/after
- record-count reconciliation for users, tenants, profiles, applications, CVs, mail logs
- BF-124 before/after gender counts
- bcrypt hash count unchanged
- pending-registration state counts unchanged
- login of active roles using genuine accounts only
- pending college still cannot sign in until verify + approve
- tenant isolation
- historical program application and CV still open
- Job Tracker with zero drafts
- preference GET with NULL new columns
- registration form still creates inactive unverified accounts, with mail mocked
- Help Chat no longer returns developer content
- migration re-run / interruption on the copy
- dump restore test of the copy
- InternSafar table and user counts unchanged

Acceptance / go-no-go:

- Schema markers for 120–132 match the target
- User, tenant and hash counts match the pre-cutover dump, plus any agreed live writes
- 0 active users missing verification
- 0 bcrypt failures in hash-shape check
- Gender CHECK present and 0 non-canonical values
- Active developer help rows = 0
- `/login` 200; InternSafar still online
- No bounce-causing mail
- Owner has approved env names and target tree

No-go:

- Preview gender values include an unrecognised string
- Dump cannot be restored
- InternSafar count changes
- Disk cannot hold a staged build
- Target tree is still undecided
- Genuine-account verification plan is missing

## Backup and recovery

- Production backup: Placement Hub-only dump immediately before schema work. Keep `.env` backup. Do not put either in git.
- RDS console PITR: **unverified** in this assessment. Confirm before the real cutover.
- Application rollback: Path B folder rename. Additive tables/columns stay. After 124 or 123, old code is not a safe rollback; recover forward or restore the Placement Hub dump only.
- File storage: keep the existing bucket. The one AWS CV URL must still resolve after swap.
- Writes after dump: either pause writes or dump again at cutover and re-check pending registrations.
- Irreversible without dump: gender rewrite, 123 column drop, 124 CHECK, help-row deactivation.
- Expected recovery: app rollback in minutes if schema is still compatible; dump restore longer and must exclude InternSafar tables.

Do not create, restore or roll back production backups during this assessment. None of those actions were taken.
