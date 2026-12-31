# Placement Hub — Project Cortex index (Level 1)

Compact map for AI agents. **Not** a full README of the product. The product manual is `docs/product/placementhub-functionality.md`.

**Last refresh:** 2026-12-31 (Namecheap A-record step added to the AWS runbook and current AWS plans). Previous same day: (AWS folder check: live plus latest rollback only; leftover UI tar removed). Previous: 2026-12-30 (local only: Manage Employers pagination; AWS unchanged). Previous same day: (Manage Colleges pagination and the list standard; AWS `20261230-colleges-paging`). Previous same day: (email retry queue on Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` and GitHub `main`, migration 133 applied to the shared database; AWS `20261230-mail-queue`). Previous same day: (partial AWS release `20261230-bulk-registration`: Bulk College Registration, simpler student import, Help Chat fix; migrations 119 + 130–132). Previous same day: final review of the bulk-only AWS plan; waiting on D11; AWS unchanged). Previous same day: simpler student import added to the bulk-only AWS plan; no extra schema or backfill; AWS unchanged). Previous same day: owner answers recorded in the bulk-only AWS plan; only the go-ahead is open; AWS unchanged). Previous same day: Vercel `dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5`: Bulk College Registration allows shared passwords; the 2026-12-30 follow-up pushed to GitHub `main`; bulk-only AWS plan re-checked against AWS; AWS unchanged). Previous same day: local only: Bulk College Registration allows shared passwords). Previous same day: bulk-only AWS plan stored; read-only AWS migration assessment stored. Previous same day: Vercel `dpl_E5ghjcwAQdy2yRNHqLkPz3YqqyD2`: Bulk College Registration follow-up from the working tree; migrations 131 and 132 applied to the shared database; GitHub and AWS unchanged. Previous: 2026-12-30 (local Bulk College Registration history paging, email-slot reservation, Already Registered verification, replacement-file preview and blank-expiry tracking; migrations 131 and 132 in the tree, not applied to the shared database; Vercel, GitHub and AWS unchanged). Previous: 2026-12-30 (local Bulk College Registration duplicate preview reasons; migration 131 in the tree, not applied to the shared database; Vercel, GitHub and AWS unchanged). Previous: 2026-12-30 (local Bulk College Registration functional audit fixes; migration 131 in the tree, not applied to the shared database; Vercel, GitHub and AWS unchanged). Previous: 2026-12-30 (local Bulk College Registration tracking and history follow-up; migration 131 in the tree, not applied to the shared database; Vercel, GitHub and AWS unchanged). Previous: 2026-12-29 (Vercel `dpl_FFA5Am3V68uuBzqBNzEPNLrpMcAL`: History reason for skipped bulk rows; earlier the same day Bulk College Registration on Vercel `dpl_4D4mNj5kJxAw2t6J2MqgtnPzBoSz`, migration 130 applied, pushed to GitHub `main`; earlier the same day Vercel `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D` and GitHub `main` carried the tree before that; external BIZATHON automation superseded: monitoring code, migration 130 and the external college onboarding API removed; earlier the same day Vercel `dpl_J2273FNhVWa749tsRptXcf4xsQjg`: dedicated college Skill Demand page; alias2 branch filled on the shared database for testing, PH-FN-25; earlier the same day Vercel `dpl_5T4Puhqd8FSYrc6NVQNNoKQxFqcB`: Skill Insights gate wording, Reports event paging, Skill demand card grouping, sample-data notice hidden; the same working-tree deploy also shipped BIZATHON monitoring without migration 130). Previous: 2026-12-26 (migrations 128 and 129 applied. GitHub `main` is `7b209d6`. Vercel `dpl_BSM4BZSxsXd5boyXG5qW54xmt29k` after the SWC OOM fix. AWS unchanged).

After this file: open `FOLDER_STRUCTURE.md` to locate paths, then **one** `domains/*.md`, then live source.

All paths below are relative to the app root `campus-placement-multiuser/` unless marked otherwise.

---

## What is this product?

**Placement Hub** (npm package `campus-placement`) is a multi-tenant campus placement platform. Colleges are tenants. Employers can partner with more than one college. A posting is visible to a college's students only after that college approves it.

| Role | Portal home | Typical work |
|------|-------------|--------------|
| **student** | `/dashboard/student` | Profile, CVs, browse and apply (jobs, internships, drives, projects, hackathons), Job Tracker, offers |
| **student** + `is_alumni` | `/dashboard/student` (alumni jobs under `/dashboard/alumni`) | Alumni jobs, alumni offers and interviews |
| **college_admin** | `/dashboard/college` | Students, posting approval, drives, interviews, offers, calendar, settings |
| **placement_committee** | `/dashboard/college` | Read-only college staff |
| **employer** | `/dashboard/employer` | Campus tie-ups, postings, applications, assessments, interviews, offers |
| **super_admin** | `/dashboard/admin` | Onboarding approvals, directory, settings, logs, audit, proxy login |

Public surfaces: `/` (sign-in), `/login`, `/register`, `/forgot-password`, `/help`, `/jobs/[id]`. `/developer` and `/data-entry` sit behind a team-password gate.

```mermaid
flowchart LR
  SA[Super admin] -->|approves registrations| C[College admin]
  SA -->|approves registrations| E[Employer]
  C -->|creates| S[Student]
  C -->|read-only staff| PC[Placement committee]
  E -->|tie-up request| C
  E -->|posting per campus| V[Visibility row]
  C -->|approves visibility| V
  V --> S
  S -->|applies| A[Application]
  E -->|rounds, interviews, offers| A
  S -->|alumni flag| AL[Alumni jobs]
```

---

## Which tree to edit

| Role | Path |
|------|------|
| **Edit this product** | `campus-placement-multiuser/` |
| InternSafar (separate app) | Sibling `internship-portal/` |
| **Frozen — do not edit** | `campus-placement-multiuser/internship-portal/` |

---

## Stack (confirmed from `package.json` + source)

| Area | Stack |
|------|--------|
| App | Next.js `16.2.3` App Router, React `19.2.4`, **JavaScript**. Webpack for dev and build |
| UI | Tailwind 4, shadcn / AdminCN on Base UI (`src/components/ui`) |
| Auth | NextAuth 4 credentials + JWT (`src/lib/auth.js`). Edge `src/middleware.js` guards pages |
| DB | Postgres via `pg` (`src/lib/db.js`). Migrations `db/migrations/` |
| Files | AWS S3 (`src/lib/s3.js`) |
| Mail | Email provider API, then SMTP (`src/lib/mailer.js`) |
| AI | DeepSeek; older NVIDIA → OpenAI chain for screen search. Help FAQ is keyword-only |
| Deploy | Vercel via `deploy.bat`; AWS EC2 Path B |
| QA | Jest, Playwright under `qa/tests/`, workbook runners, Excel workbooks |

### Environments ↔ database (recorded 2026-12-23; confirm on the host before acting)

| Host | Code | Database | Migrations |
|------|------|----------|------------|
| Local `npm run dev` → `http://localhost:3000` | Working tree, including Bulk College Registration follow-up | Shared Supabase from `.env.local` | Same database as Vercel; **128 applied**; **129 applied**; **130 applied**; **131 applied 2026-12-30**; **132 applied 2026-12-30**; **133 applied 2026-12-30** |
| Vercel `campus-placement-omega.vercel.app` | Latest `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` (2026-12-30): priority-based email retry queue, after migration 133 on the shared database. Before that `dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5` (2026-12-30): Bulk College Registration allows shared passwords. Before that `dpl_E5ghjcwAQdy2yRNHqLkPz3YqqyD2` (2026-12-30): Bulk College Registration follow-up from the working tree. Before that `dpl_FFA5Am3V68uuBzqBNzEPNLrpMcAL` (2026-12-29): History reason for skipped bulk rows (`fafb41e`). Before that `dpl_4D4mNj5kJxAw2t6J2MqgtnPzBoSz` (2026-12-29): Bulk College Registration. Before that `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D`: external college onboarding API and BIZATHON monitoring removed. Before that `dpl_J2273FNhVWa749tsRptXcf4xsQjg`: dedicated college Skill Demand page. Before that `dpl_5T4Puhqd8FSYrc6NVQNNoKQxFqcB`: Skill Insights gate wording, Reports event paging, Skill demand grouping, notice hidden. Shared database has 128, 129, 130, 131, 132 and 133 | Shared Supabase | Through **123** applied; **124** applied; **125** applied; **126** applied; **127** applied; **128 applied 2026-12-26**; **129 applied 2026-12-26**; **130 applied 2026-12-29**; **131 applied 2026-12-30**; **132 applied 2026-12-30**; **133 applied 2026-12-30** |
| AWS `https://app.placementhub.online` (PM2 `placementhub`, port 3001) | **20261230-colleges-paging** (2026-12-30): previous release plus Manage Colleges pagination. Before that: `20261230-mail-queue` (2026-12-30): previous release plus the email retry queue. Before that: `20261230-bulk-registration` (2026-12-30): `6410734` plus UI fixes, Bulk College Registration and the simpler student import | AWS RDS, shared server with InternSafar | **119 + 130–132; 120–129 pending**. Assessment: `work/2026-12-30-aws-migration-assessment/`; **133 applied 2026-12-30** |
| GitHub `main` | The 2026-12-30 commit on top of `9f08475` added the email retry queue and migration 133. `9f08475` added the Bulk College Registration follow-up, migrations 131 and 132, the shared password change and both AWS plans. Before that `fafb41e` (2026-12-29, History reason for skipped bulk rows). `fd47432` added Bulk College Registration and migration 130. `b46a7fd` added Skill Insights, the college Skill Demand page, PH-FN-26, PH-FN-27 and the removal of the external college onboarding API | — | Earlier product commit `86467ff` remains in history |
| Local `main` | Matches GitHub `main` and the code on Vercel | — | Skill Insights needs no migration |

Local writes hit the same database Vercel uses. AWS is separate.

**AWS backlog:** still behind Vercel. Read-only assessment 2026-12-30 is in `work/2026-12-30-aws-migration-assessment/`. Bulk College Registration, the simpler student import and the Help Chat fix were released 2026-12-30 (`work/2026-12-30-aws-bulk-registration-only/`). Needed later, with owner approval: migrations 120–129 (rewrite `uuid_generate_v4()` to `gen_random_uuid()`), BF-124 gender rewrite, later feature code, `SANDBOX_DEFAULT_PASSWORD`, `DEVELOPER_NOTES_PASSWORD`. `CRON_SECRET` is already set on AWS. Preserve the 54 pending AWS college registrations. The 2026-12-24 Phase 2-only pack is superseded; do not deploy it. Checklist: `domains/push-checklist.md`.

---

## Domains → context file → source

| Domain | Context file | Primary source |
|--------|--------------|----------------|
| Product concepts and journeys | `domains/product.md` | `docs/product/placementhub-functionality.md` |
| Auth / sessions / access | `domains/auth.md` | `src/lib/auth.js`, `src/middleware.js` |
| Database | `domains/database.md` | `db/`, `src/lib/db.js` |
| Student and alumni | `domains/student.md` | `src/app/dashboard/student/`, `alumni/`, `src/app/api/student/` |
| Employer | `domains/employer.md` | `src/app/dashboard/employer/`, `src/app/api/employer/` |
| College admin and placement committee | `domains/college.md` | `src/app/dashboard/college/`, `src/app/api/college/` |
| Super admin | `domains/superadmin.md` | `src/app/dashboard/admin/`, `src/app/api/admin/` |
| Apply → hiring → offer | `domains/workflow-core.md` | applications, offers, assessments |
| UI | `domains/ui-ux.md` | `src/components/`, `src/app/globals.css` |
| Integrations and env names | `domains/integrations.md` | `src/lib/s3.js`, `mailer.js`, AI clients |
| AI opportunity search | `domains/ai-opportunity-search.md` | `src/lib/aiSearch/` |
| CV review | `domains/resume-strength-review.md` | `src/lib/resumeReview/` |
| Suggest Skills and Skill Dictionary | `domains/skill-suggest.md` | `src/lib/skillSuggest/`, `skillDictionary/` |
| Certifications Entry | `domains/student.md`, `work/2026-12-23-certifications-entry/` | `src/lib/studentCertifications.js`, `src/lib/certificationCatalogue/` |
| Instant Job Alerts (live, 134 applied, email off) | `domains/job-alerts.md` | `src/lib/jobAlerts/`, `src/app/api/admin/job-alerts/`, `src/app/api/student/alert-preferences/`, `db/migrations/134_instant_job_alerts.sql` |
| Job Search Preferences | `domains/student.md`, `domains/college.md`, `domains/employer.md` | `src/lib/studentJobPreferences.js`, `src/lib/jobPreferenceVocabulary.js`, `src/app/dashboard/student/profile/page.js` |
| Not interested | `domains/student.md` | `src/lib/studentOpportunityExclusions.js`, `/api/student/opportunity-exclusions` |
| Skill Insights | `domains/student.md`, `domains/college.md` | `src/lib/skillInsights/`, `src/components/skillInsights/`, `/api/student/skill-insights`, `/api/college/reports/skills` |
| College account setup | `domains/auth.md`, `domains/superadmin.md` | `src/lib/collegeOnboarding.js`, `src/lib/registrationLocks.js`, `/register/complete`, `/api/registration/complete` |
| Bulk College Registration | `domains/superadmin.md`, `domains/api-contracts.md` | `src/lib/bulkCollegeRegistration/`, `src/components/admin/bulkCollegeRegistration/`, `/api/admin/bulk-college-registration` |
| Email retry queue | `domains/integrations.md`, `domains/superadmin.md`, `domains/api-contracts.md` | `src/lib/mailQueue/`, `src/lib/mailer.js`, `src/components/admin/MailQueuePanel.jsx`, `/api/cron/mail-queue`, `/api/admin/email-logs/queue` |
| Help Chat | `domains/help-chat.md` | `src/lib/helpRag.js`, `src/app/api/help/` |
| API contracts | `domains/api-contracts.md` | `src/app/api/` |
| Stack and environments | `domains/stack-and-environments.md` | `package.json` |
| Deployment | `domains/deployment.md` (first-time setup and AWS push runbook), `domains/push-checklist.md`, `Namecheap_DNS_A_Record_General_Steps.md` | `deploy.bat`, `push-vercel-env.ps1` |
| Testing | `domains/testing.md`, `domains/testing-case-map.md` | `qa/`, `docs/test-cases/` |

---

## Changes made 2026-12-23

PH-FN-06 to PH-FN-10 reached Vercel production on 2026-12-23 and GitHub `main` in split commits. AWS is `20261230-bulk-registration`, which does not include them.

| Change | Where |
|--------|-------|
| Employer Decline / Withdraw outcomes on student applications (Vercel) | `domains/workflow-core.md` (PH-FN-06) |
| Closed offers close selected applications (Vercel) | `domains/workflow-core.md` (PH-FN-07) |
| Alumni scope on offers, interviews, calendar, reminders, campus-only routes (Vercel) | `domains/student.md` (PH-FN-08) |
| Eligibility group on drives and opportunities (Vercel) | `domains/student.md` (PH-FN-09) |
| Program withdrawal notes line break (Vercel) | `domains/workflow-core.md` (PH-FN-10) |
| AI notices state training and retention terms | `domains/resume-strength-review.md`, `domains/skill-suggest.md`, `domains/ai-opportunity-search.md` |
| Student CSV import: only Name, Roll, Email required | `domains/college.md` (PH-FN-02, PH-FN-03) |
| Help Chat length and per-caller limits; FAQ is keyword-only | `domains/help-chat.md` (PH-SEC-07) |
| Semester-rollover cron fails closed | `domains/college.md` (PH-OPS-06) |
| Migration 062 retired; 121/122 guarded; 123 in `post-deploy/` | `domains/database.md` |
| Storage cleanup on permanent student delete; data export includes CVs | `domains/student.md` |
| Help-sync no longer overwrites help markdown | `domains/help-chat.md` (PH-OPS-03) |
| QA page-load Passes become Not Run | `domains/testing.md` (PH-QA-02) |
| Vendor name removed from screens | `domains/ui-ux.md` (PH-UI-34) |

---

## Hard constraints (do not violate)

1. Do not edit the nested `internship-portal` folder.
2. Do not blank `.env`, `.env.local`, or `.env.*`.
3. Do not commit or push unless the user asks in that message.
4. Do not put secret values in this folder. It is pushed with the app.
5. Do not publish this Cortex, or the AWS guide, as a page on `https://placementhub.online/`.
6. `https://placementhub.online/` and `https://www.placementhub.online/` stay on the existing homepage. It will be the same server, the same database, and the same EC2. The only thing different is the domain: `https://app.placementhub.online/`.
7. InternSafar stays running on its current server. Placement Hub is added beside it. It does not replace that server, that database, or that public site.
8. **No bounce-causing mail (2026-10-21).** Never run a test, script, or manual step that sends mail to an address that will bounce. Sign-in does not send mail. `src/lib/auth.js` only checks that `email_verified_at` is already stored. The 20 AWS core accounts already have that timestamp, so they can sign in without a message and do not need to be changed for login. A new registration still sends a verification email and blocks sign-in until the link is used. Known bounce deliveries: `arjun.verma@iitm.edu`, `test-notifications@nitt.edu`, `qa-create-check@placementhub.online`, and `@campus-placement.work`. The other 18 core accounts deliver to the owner's safe inbox. Details: `domains/testing.md`.
9. **Core accounts stay unused (2026-10-21).** Do not test the 20 core accounts. Test only with a genuine account. Leave the core accounts for a demo if one is required; a demo is expected on Vercel, not on AWS. No production process may touch them. Details: `domains/testing.md`.
10. **Vercel deploy (2026-10-22).** PlacementHub and InternSafar are different Vercel accounts. Deploy PlacementHub only by running `deploy.bat` in this folder. It uses `.env.vercel.local` and the account `lawcarelegal20-6778`. Do not run `vercel`, `vercel ls`, or `vercel --prod` yourself. Do not read or create `.vercel\project.json`. A GitHub push does not deploy this app. InternSafar uses its own `deploy.bat` and the account `placementhubsupport-7197`. Vercel env values (2026-12-14): use `push-vercel-env.ps1` with `.env.vercel.production.local`, then `deploy.bat`; not the dashboard.
11. **Home is sign-in (2026-10-22).** `/` opens the sign-in page on AWS, Vercel, and local. The Vercel demo landing, including the YOPmail Demo Emails line and Developer Notes, is saved at `saved-demo-landing/page.js` and is not a route. Do not put that page back on `/`.
12. **Keep folder READMEs and this Cortex current (2026-12-22, strengthened 2026-12-23).** Every main code folder has a `README.md` (index in `FOLDER_STRUCTURE.md`). A code, migration, script or behaviour change updates the matching Cortex domain file and folder README in the same task. Steps: `CONTEXT_UPDATE.md`.
13. **Local secret stores (2026-12-22).** Never open `data/cursor_prompts.sqlite` or anything under `nvidia_keys/` except its README, and never open env-page screenshots to copy values.
14. **No secret values in Cortex (2026-12-23).** Env **names** only. No passwords, keys, tokens, database URLs, server addresses, or SSH paths. Personal inboxes are named only where a safety rule needs them.
15. **No silently capped lists (2026-12-30).** A list API or screen must not cut rows off with a `LIMIT` the user cannot page past. Return and show the real total, and search, filter, sort and export across every row. Standard: `domains/ui-ux.md` → "Lists and data tables".
16. **Job alert email is off (2026-12-31).** Migration 134 and the code are live. Do not turn on the platform switch, set a campus to In-app and email, or send any job-alert email until the owner approves D12 and the gates in `domains/job-alerts.md` are closed. Pilot recipients are at most 3 owner-confirmed genuine aliases, never the 20 core accounts or a bounce address.

---

## Open items worth knowing first

| Item | Status |
|------|--------|
| PH-FN-36 Employers and other lists still have silent row caps | Open; Employers fixed locally only (2026-12-30) |
| PH-FN-37 17 employer logins on Vercel have no company profile | Open |
| PH-SEC-04 `/api/s3/view` has no ownership check | Open |
| PH-SEC-05 Vercel env-page screenshot committed in `prompts/` | Unverified |
| PH-SEC-03 developer help rows on AWS | Open on AWS |
| PH-SEC-01 GitHub history purge of the older secrets | Pushed 2026-12-23 with an owner-approved force-push |
| PH-PRIV-01 no platform-wide privacy / retention policy | Open (owner: do not implement now) |
| PH-FN-01 Hiring Results Dashboard ignores "Selected" | Decided not now |
| PH-FN-06 to PH-FN-10 | On Vercel production and GitHub `main` 2026-12-23. Not on AWS |
| Skill Insights (PH-FN-28, PH-FN-29) | On Vercel and GitHub `main` 2026-12-29 (latest `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D`). College view is its own page, `/dashboard/college/skill-demand`. Sample-data notice hidden. Emerging skills deferred; thresholds uncalibrated |
| External BIZATHON automation (PH-FN-30) | Superseded and removed 2026-12-29; gone from Vercel with `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D`. Replaced by Bulk College Registration (Vercel `dpl_4D4mNj5kJxAw2t6J2MqgtnPzBoSz`, GitHub `main`) |
| Kiro review fixes (2026-12-23) | Recorded as local only in `STATUS.md` |

Full list: `work/project-health/Known Gaps.md`.

---

## How an AI should work a task

```text
1. Understand the task
2. Pick domain(s) from the table above
3. Check SKILLS_MAP.md for matching skills and read them
4. Read only that domains/*.md file
5. Open the real page / API / lib / migration involved
6. If the change crosses auth, DB, or another role — inspect those contracts too
7. Implement the smallest change that fits existing architecture
8. Verify (lint/build/tests — see workflows/development.md)
9. Update this Cortex in the same task if a feature, route, API, schema, auth rule,
   script, or decision changed (CONTEXT_UPDATE.md)
```

---

## Related paths

| Need | Where |
|------|--------|
| Folder tree | `FOLDER_STRUCTURE.md` |
| Workspace siblings | `RELATED_WORKSPACE.md` |
| Skills | `SKILLS_MAP.md`; catalogue and copies in [skills/README.md](skills/README.md) |
| Stable decisions | `DECISIONS.md` |
| Build and database workflows | `workflows/` |
| Current host status | `STATUS.md` |
| Dated work | `work/` |
| Secrets deny-list | `AGENTS.md`, `cortex.toml` |
