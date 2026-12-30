# Data backfill register

Inspected 2026-12-30. Counts are Placement Hub rows only. No emails or personal values are stored here.

Blank new preference columns stay NULL. That is the product meaning “not specified”. Do not invent Yes/No, titles or job types.

## BF-124 — canonical student gender

| Field | Value |
|-------|-------|
| Backfill ID | BF-124 |
| Affected table and columns | `student_profiles.gender` |
| Reason | Migration 124 adds a CHECK that rejects `Male` / `Female` |
| Existing AWS data condition | **Verified:** Female 14, Male 9, female 2, male 1. Unrecognised 0. Blank 0. 23 rows are not yet canonical |
| Affected records | 23 |
| Target data condition | `male` / `female` / `other` / `prefer_not_to_say` or NULL |
| Backfill logic | Same mapping as the migration file and `normalizeGender`: ignore case, spaces, `-`, `_`. `Male`→`male`, `Female`→`female` |
| Dependencies | Deploy code that writes canonical values **before** adding the CHECK. Preview first |
| Data preservation | Only the stored spelling changes. Labels on screen stay Male / Female |
| Risk | High if CHECK is applied first: profile saves fail. Medium if old college CSV still writes `Male` after CHECK |
| Idempotency | Yes. Second run updates 0 rows |
| Validation | `SELECT gender, COUNT(*) FROM student_profiles GROUP BY 1` shows only canonical values; CHECK present |
| Rollback | Restore the Placement Hub dump. Reverse mapping is possible but unnecessary if the dump exists |
| Priority | **Mandatory** |

Do not run 124 against AWS until the preview is repeated on the dump and again on production immediately before the change.

## BF-HELP — deactivate developer Help Chat rows

| Field | Value |
|-------|-------|
| Backfill ID | BF-HELP |
| Affected table and columns | `documentation_help_chunks.is_active` where `source = 'developer'` |
| Reason | PH-SEC-03. Public Help Chat can surface developer rows |
| Existing AWS data condition | **Verified:** 10 developer rows active, 1 inactive. Shared database: 11 developer rows, all inactive |
| Affected records | 10 |
| Target data condition | All `source = 'developer'` rows inactive |
| Backfill logic | `UPDATE ... SET is_active = false WHERE source = 'developer' AND is_active = true`. Do not delete rows |
| Dependencies | New Help Chat code already reads only `help` and `markdown`. Deactivation is still required because `/api/help/ask` is public |
| Data preservation | Rows remain; they are hidden |
| Risk | High if left active: demo credentials and internal notes can leak |
| Idempotency | Yes |
| Validation | Active developer count = 0. Do not print row content |
| Rollback | Set the same 10 keys active again only if the owner asks |
| Priority | **Mandatory** for the AWS pack |

## BF-SETTINGS — platform settings namespaces

| Field | Value |
|-------|-------|
| Backfill ID | BF-SETTINGS |
| Affected table and columns | `platform_settings.settings` keys `skillDictionary`, `certificationCatalogue`, `resumeReview`, `skillSuggest` |
| Reason | Super Admin screens read those namespaces |
| Existing AWS data condition | **Verified:** AWS keys do not include those four. Shared has `resumeReview` and `skillSuggest`; shared also lacks stored `skillDictionary` and `certificationCatalogue` |
| Affected records | 1 settings row |
| Target data condition | Missing namespace means built-in defaults |
| Backfill logic | **No fill.** Source falls back to built-in catalogues. Super Admin creates a stored copy on first save |
| Dependencies | None |
| Data preservation | Leave current AWS settings JSON untouched, including `testEnvironment = false` |
| Risk | Low |
| Idempotency | Not applicable |
| Validation | Suggest Skills and certifications catalogue pages load with built-in entries |
| Rollback | None |
| Priority | **Optional** |

## Not required

| ID | Topic | AWS condition | Why no fill |
|----|-------|---------------|-------------|
| BF-NONE-126 | Job titles / work modes | Columns absent; after add, NULL | NULL means no preference |
| BF-NONE-128 | Willing to travel | Column absent | NULL means Not specified. Do not default Yes |
| BF-NONE-129 | Preferred job types | Column absent | NULL means no preference |
| BF-NONE-120/125/127/130-132 | New tables | Absent, 0 rows | Empty additive tables |
| BF-NONE-119 | `registration_approved_at` | **Verified:** 0 active college admins or employers with NULL approval timestamp | Already filled on 2026-12-02/03 |
| BF-NONE-VERIFY | Active users missing `email_verified_at` | **Verified:** 0 | Sign-in gate already satisfied for active users |
| BF-NONE-HASH | Password hashes | **Verified:** 97/97 bcrypt-shaped, 0 missing | Do not rehash or reset |
| BF-NONE-SETUP | Setup-pending hashes | **Verified:** 0 | No onboarding accounts to convert |
| BF-NONE-ORPHAN | Missing profiles / tenants | **Verified:** 0 student, employer, college-tenant, application orphans | No repair script |
| BF-NONE-EMAIL-DUP | Duplicate emails | **Verified:** 0 | Unique identity holds |
| BF-NONE-COMM | Blank `communication_email` | **Verified:** 0 | Already populated |
| BF-NONE-CV | Certification / draft / exclusion history | No such rows | Nothing to migrate |
| BF-NONE-OUTCOME | Decline/Withdraw note markers | **Verified:** 0 application and program-application notes matching decline/withdraw | New labels have no historical AWS markers to rewrite |

## Conditional / owner decision

| ID | Topic | Condition | Notes |
|----|-------|-----------|-------|
| BF-PENDING-COLLEGES | 54 inactive unverified college registrations, plus 2 verified pending approval | Preserve exactly | Do not auto-verify, auto-approve, delete or recreate. If verification mail never arrived, that is an operational follow-up, not a schema fill |
| BF-GENDER-PREVIEW | Repeat gender preview immediately before 124 | Mandatory operational step | Production sign-ups can change counts after this assessment |

## Shared-database findings that must not be copied to AWS

Shared database has employer users without profiles and some active unverified employers. Those are Vercel/local data issues. They are not AWS backfill items.
