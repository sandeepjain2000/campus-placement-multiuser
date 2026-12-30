# Environment comparison

Inspected 2026-12-30. No secret values.

## Summary

| Item | AWS production | Vercel production | Local development | Intended AWS target |
|------|----------------|-------------------|-------------------|---------------------|
| Public URL | `https://app.placementhub.online` | `https://campus-placement-omega.vercel.app` | `http://localhost:3000` | Same AWS URL |
| Code | **Verified:** live folder lacks Job Tracker, CV review store, certifications, job preferences, Not interested, Skill Insights, Bulk College Registration, `/register/complete`. Signed-out new APIs return **404**. `/register/complete` returns **404**. `/` redirects to `/login` **200**. | **Verified:** `/register/complete` **200**. Signed-out Job Tracker, Skill Insights and bulk-registration APIs return **401**. Recorded deploy `dpl_E5ghjcwAQdy2yRNHqLkPz3YqqyD2` | Working tree on `main` at `fafb41e`, plus uncommitted Bulk College Registration follow-up | Vercel 2026-12-30 tree, after owner confirms |
| Git | Path B archive deploy; commit not stored on the server. Recorded base `6410734` plus `20261223-ui` | Working tree, not necessarily GitHub | `fafb41e` matches GitHub `main`; working tree is ahead | Pack the approved tree, not GitHub alone |
| Database | AWS RDS shared with InternSafar. PostgreSQL **18.3**. Placement Hub tables **88**. InternSafar tables **54**. | Shared Supabase. PostgreSQL **17.6**. Placement Hub tables **94**. | Same shared Supabase as Vercel | AWS RDS, schema brought to the target |
| Migrations | **Verified through 119.** Tables/columns for 120–132 absent. `registration_approved_at` and both 119 triggers present | Through **132** | Through **132** | 120–132, with AWS UUID rewrite |
| Runtime | Node **22.23.2**. PM2 `placementhub` online on the live folder. InternSafar online and left untouched. Next **16.2.3**, React **19.2.4**. `xlsx` absent | Vercel Node runtime. Recorded SWC production build | Local `npm run dev` | Same Next/React; add `xlsx` and CV extraction native packages |
| Auth | NextAuth credentials. Live code still predates later registration-lock and setup-pending guards | Current `src/lib/auth.js` | Current working tree | Current auth, with existing AWS hashes preserved |

## Code gap since the last AWS push

**Verified / source:** from `6410734` to current `HEAD` there are 85 commits. Product work after the 2026-12-08 throttle push includes Job Tracker, AI search, CV review, certifications, job preferences, Not interested, Skill Insights, application-outcome labels, alumni scope, college setup guards, and Bulk College Registration. The 2026-12-30 follow-up is on Vercel and local only.

**Verified HTTP, signed out:**

| Path | AWS | Vercel |
|------|-----|--------|
| `/` | 307 to `/login` | 307 to `/login` |
| `/login` | 200 | 200 |
| `/register/complete` | 404 | 200 |
| `/api/student/job-tracker` | 404 | 401 |
| `/api/student/application-drafts` | 404 | not separately rechecked |
| `/api/student/certifications` | 404 | not separately rechecked |
| `/api/student/skill-insights` | 404 | 401 |
| `/api/admin/bulk-college-registration/batches` | 404 | 401 |

## Database version and extension differences

| Item | AWS | Shared |
|------|-----|--------|
| Engine | PostgreSQL 18.3 | PostgreSQL 17.6 |
| `uuid-ossp` | **Absent** | Present |
| `pgcrypto` | Present | Present |
| UUID defaults | `gen_random_uuid()` on 81 Placement Hub columns | `uuid_generate_v4()` on 82 columns; `gen_random_uuid()` on 4 |
| Views / matviews | None in `public` Placement Hub set | None |
| Enums / sequences | None | None |
| Row Level Security | Off on Placement Hub tables | Off |
| App triggers | `trg_users_registration_approved_at`, `trg_job_postings_sync_is_visible` | Same |

CHECK constraint text differs only in PostgreSQL 17 vs 18 deparse form. The allowed values match.

## Data volumes (counts only)

AWS and the shared database are **different datasets**. Do not reconcile them to each other.

| Object | AWS 2026-12-30 | Shared 2026-12-30 |
|--------|----------------|-------------------|
| users | 97 | 86 |
| tenants | 66 (10 active) | 13 |
| students | 26 | 14 |
| employers | 3 | 33 |
| applications | 0 | 14 |
| program applications | 1 (`applied`) | 23 |
| offers | 0 | 10 |
| job postings | 1 | 51 |
| placement drives | 0 | 25 |
| student CVs | 1 | 55 |
| InternSafar `ip_users` | 72 | not the AWS figure |

## Vercel vs local vs GitHub

**Verified:** local `main` is `fafb41e`, matching GitHub. The working tree contains the 2026-12-30 Bulk College Registration follow-up, migrations 131 and 132, and a new resolve route. Cortex records that follow-up as deployed to Vercel and not pushed to GitHub.

Local writes hit the shared database that Vercel uses. AWS is a separate database. A local migration is not an AWS migration.

## Unverified environment items

- Exact Vercel environment-variable list and values
- AWS Nginx certificate expiry and TLS details
- RDS automated backup / PITR settings in the AWS console
- Full SHA comparison of every live AWS source file against `6410734`
- Signed-in AWS screens
