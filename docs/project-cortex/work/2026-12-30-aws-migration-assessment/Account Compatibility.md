# Existing account preservation and backward compatibility

Inspected 2026-12-30. Core accounts were not used for sign-in. No password was reset.

## AWS account inventory (counts only)

| Role | Total | Active | Verified | Notes |
|------|------:|-------:|---------:|-------|
| super_admin | 1 | 1 | 1 | `registration_approved_at` remains NULL, same as shared |
| college_admin | 66 | 10 | 12 | 10 active approved; 2 verified pending; 54 inactive unverified |
| placement_committee | 1 | 1 | 1 | Approval timestamp NULL, same pattern as shared committee rows |
| employer | 3 | 2 | 3 | 2 active approved; 1 verified pending |
| student | 26 | 26 | 26 | Includes 1 alumni profile |
| **Total** | **97** | | | 53 users created on or after 2026-12-23 |

Tenants: 66, of which 10 active and 56 inactive. Every pending unverified college admin is on an inactive tenant.

`@example.test` users on AWS: **0**.

## Can existing people still use the upgraded app?

| Need | Assessment | Evidence |
|------|------------|----------|
| Sign in with current password | Yes, if the account is already active and verified | All 97 hashes bcrypt-shaped. Current `auth.js` still uses bcrypt compare, `email_verified_at`, then `is_active` |
| Reset password | Expected to keep working | `password_reset_tokens` table exists. Token row count was not required for the schema decision. Reset still sends mail, so rehearsal must mock delivery |
| Open existing dashboards | Yes for currently active roles | Roles unchanged: `super_admin`, `college_admin`, `placement_committee`, `employer`, `student` |
| Keep roles and tenant links | Yes | 0 college staff without tenant; 0 students/employers without profile |
| Keep verification and approval | Yes, if no fill rewrites those columns | Active users all verified. Active college/employer approval timestamps present |
| See historical applications, offers, CVs | Yes | 0 applications, 1 program application (`applied`), 0 offers, 1 CV with an S3-style URL. New tables start empty |
| Continue pending registration | Yes, if pending rows are left untouched | 54 unverified + 2 verified-pending college admins; 1 verified-pending employer |
| Use new features | Only after matching migrations and env | Missing 120–132 objects would break or hide those features |

## Pending registrations — preserve, do not “repair”

**Verified:** 54 college-admin rows created 2026-12-18 (2), 2026-12-24 (1), 2026-12-28 (9), 2026-12-29 (42) are inactive and unverified. Two college admins and one employer are verified but not approved.

These are live production accounts. The upgrade must:

- keep their ids, emails, password hashes, tenant ids and inactive flags
- keep verification tokens / expiry behaviour already stored
- not mark them verified or approved to make dashboards look tidy
- not send a burst of verification or approval mail during migration

If some of the 29 December registrations never received mail, that is an owner operational question after the upgrade, using the normal resend path and bounce-safe addresses.

## Code assumptions that older AWS rows already satisfy

- Students have profiles, verified email, bcrypt hashes and communication email
- College admins who can sign in have `registration_approved_at`
- Alumni flag exists; 1 alumni profile
- Tie-ups: 5 approved, 1 pending
- Posting visibility: 2 approved, 1 pending
- CV table and S3 URL present for the one stored CV

## Code assumptions that need schema, not invented history

- Job Tracker reads `student_application_drafts` and treats a missing table as no drafts
- Preference editors use `hasColumn` and can run before 126/128/129, but saves of new fields need the columns
- Certifications, Not interested, CV review store and Bulk College Registration probe for their tables
- Gender CHECK assumes canonical values

## What must never be done to AWS accounts

- Reset passwords, including retired migration 062
- Recreate users or tenants
- Copy shared-database showcase or alias accounts onto AWS
- Create `admin@example.test` on AWS
- Auto-approve the 54 pending colleges
- Change the 20 core accounts as part of migration testing

## Unverified account checks

Signed-in AWS login, password reset, dashboard navigation and historical record screens were not executed. That requires an owner-approved genuine account and must not use core accounts.
