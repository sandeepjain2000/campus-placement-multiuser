# AWS migration and backward-compatibility assessment (2026-12-30)

Status: **assessment only**. No AWS write, migration, backfill, deploy, restart or mail was performed.

This folder is the persistent Cortex record for bringing AWS Placement Hub up to the current intended application version while preserving existing AWS accounts, historical records and InternSafar on the shared server.

| File | Contents |
|------|----------|
| [Environment Comparison.md](Environment%20Comparison.md) | AWS, Vercel, local and target version |
| [Schema Difference Register.md](Schema%20Difference%20Register.md) | Live schema comparison |
| [Backfill Register.md](Backfill%20Register.md) | Required and non-required fills |
| [Account Compatibility.md](Account%20Compatibility.md) | Sign-in, roles, pending registrations, historical records |
| [Code Config Infrastructure.md](Code%20Config%20Infrastructure.md) | Application, env names, runtime, cron, packages |
| [Risks Sequence Testing Recovery.md](Risks%20Sequence%20Testing%20Recovery.md) | Risks, order, rehearsal, backup, go/no-go |
| [Migration Register.md](Migration%20Register.md) | Consolidated register |
| [Open Questions.md](Open%20Questions.md) | Decisions that need owner approval |

Evidence labels used throughout:

- **Verified** — read-only inspection on 2026-12-30
- **Source** — current application code or migration files
- **Recorded** — earlier Cortex note, re-checked where possible
- **Unverified** — access or scope did not allow a live check

## Target-version recommendation

Use the **Vercel production tree of 2026-12-30**, including the uncommitted Bulk College Registration follow-up and migrations **131** and **132**.

Do **not** treat GitHub `main` (`fafb41e`) as the AWS target. GitHub lacks the 2026-12-30 follow-up that Vercel already runs.

Do **not** copy Vercel or shared-database rows onto AWS. AWS keeps its own accounts and history.

Owner confirmation is still required before any pack is built. See [Open Questions.md](Open%20Questions.md).

## Headline findings

1. AWS application code is still the 2026-12-23 tree (`6410734` plus three UI-only fixes). New Vercel routes return 404 on AWS.
2. AWS database is still at migration **119**. Shared database is at **132**.
3. AWS is **not** a frozen demo. On 2026-12-30 it held **97** Placement Hub users, including **54** inactive unverified college registrations created 18–29 December, **53** of them after 23 December.
4. Existing AWS sign-in material is intact: every password hash is bcrypt-shaped; every active user has `email_verified_at`; no orphan student, employer or college-tenant links were found.
5. One mandatory data rewrite exists: **23** AWS student gender values must become the canonical forms before the migration **124** CHECK is added. No unrecognised gender values were found.
6. Applying the current migration files unchanged will fail on AWS because `uuid-ossp` is absent. Server copies of 120, 125 and 127 must use `gen_random_uuid()`.
7. AWS Help Chat still has **10 active** `developer` rows. That is a confirmed production exposure.
8. A whole-database restore is forbidden: InternSafar shares the RDS instance (**72** `ip_users` on 2026-12-30).

## What this assessment does not claim

It does not claim that every future code path has been executed against AWS data. Signed-in AWS checks, S3 object inventory, RDS console backup/PITR settings, Vercel environment values, and a full file-hash comparison of every AWS source file were not completed. Those gaps are listed in [Open Questions.md](Open%20Questions.md).
