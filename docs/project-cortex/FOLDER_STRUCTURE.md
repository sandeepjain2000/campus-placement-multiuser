# Placement Hub — folder structure map

**App root:** `campus-placement-multiuser/`  
**Inspected from live tree:** 2026-12-26 (college `skill-demand` added and `api/integrations` removed 2026-12-29)  
**Omits:** `node_modules/`, `.next/`, `.git/`, `test-results/`, `playwright-report/`, `backups/`

Use this to **locate** files. Then open the real path and that folder's `README.md`.

```text
Browser
  → src/middleware.js                 CSP nonce + role prefix guard
  → src/app/**/page.js                role screens
  → /api/** → src/app/api/**/route.js session → role → tenant → withApiHandlers
  → src/lib/**                        rules, SQL, S3, mail, AI
  → PostgreSQL                        shared Supabase or AWS RDS
```

## Top level

```text
campus-placement-multiuser/
├── src/                         # App code
├── db/                          # Schema, migrations, seeds, local SQLite
├── scripts/                     # DB, seed, audit, sync scripts
├── qa/                          # Playwright, guided and workbook runners
├── qa2/                         # Older expanded test matrix
├── adhoc/                       # Rarely used one-off scripts
├── docs/
│   ├── project-cortex/          # THIS pack (skills/ holds the skills library)
│   ├── product/                 # Product manual
│   ├── help/                    # Role help markdown
│   ├── test-cases/              # Excel / CSV test suites
│   ├── diagrams/
│   ├── static-mockups/
│   └── CVs/                     # Sample CVs for QA
├── public/                      # Static assets
├── supabase/                    # Historical Supabase CLI files
├── sql/                         # Old copy of a demo seed
├── prompts/                     # Design and audit reference
├── cybersecurity/               # ZAP scan report
├── saved-demo-landing/          # Archived demo home (not a route)
├── scratch/                     # Throwaway checks
├── backups/                     # Local snapshots (gitignored)
├── data/                        # Local prompt log (gitignored, secrets)
├── nvidia_keys/                 # Secret key files (do not open)
├── internship-portal/           # FROZEN nested InternSafar copy
├── .agents/skills/
├── AGENTS.md, CLAUDE.md, PRODUCT.md, DESIGN.md, README.md
├── deploy.bat, deploy.ps1, push-vercel-env.ps1
├── securityHeaders.mjs          # CSP + security headers
├── next.config.mjs, vercel.json, package.json
└── .env*                        # Secrets. Never copy values
```

## `src/` — application code

```text
src/
├── middleware.js                # Edge route guard
├── instrumentation.js
├── app/
│   ├── layout.js, page.js, globals.css, component-styles.css
│   ├── login/, sign-in/, register/, register/complete/
│   ├── forgot-password/, reset-password/
│   ├── auth/continue/route.js
│   ├── about/, contact/, features/, help/, jobs/
│   ├── developer/, developer-notes/, data-entry/, demo-accounts/
│   ├── dashboard/
│   │   ├── layout.js, page.js
│   │   ├── student/             # domains/student.md
│   │   ├── alumni/
│   │   ├── employer/            # domains/employer.md
│   │   ├── college/             # domains/college.md
│   │   ├── admin/               # domains/superadmin.md
│   │   └── alerts/, feedback/, help/, my-exports/
│   └── api/                     # 288 route.js handlers
├── components/
├── lib/
├── config/
├── content/
├── hooks/
└── styles/shadcn.css
```

### Dashboard pages that exist

| Role | Folders under `src/app/dashboard/<role>/` |
|------|-------------------------------------------|
| student | `overview`, `getting-started`, `drives`, `internships`, `projects`, `hackathons`, `jobs`, `tracker`, `applications/[type]`, `interviews`, `offers`, `internship-feedback`, `internship-ppo`, `skill-insights`, `mentorship-requests`, `clarifications`, `profile`, `my-cvs`, `cvs`, `documents`, `calendar`, `discussions`, `reminders` |
| alumni | `jobs`, `applications/[type]`, `getting-started` |
| employer | `overview`, `getting-started`, `select-campus`, `drives`, `internships`, `projects`, `alumni/jobs`, `applications`, `fcfs-unavailable`, `offers`, `offer-templates`, `hiring-assessment`, `assessment-uploads`, `assessment-update-online`, `assessment-summary`, `interviews`, `internship-feedback`, `internship-supervisors`, `internship-ppo`, `profile`, `marketplace`, `sponsorships`, `startup-funding`, `campus-guest-needs`, `mentorship-requests`, `clarifications`, `discussions`, `communication-templates`, `calendar`, `settings`, `jobs` (legacy), `offers-upload` (redirect) |
| college | `overview`, `getting-started`, `students`, `applications`, `offers`, `employers`, `marketplace`, `sponsorships`, `startup-funding`, `drives`, `internships`, `internship-results`, `hiring-assessment`, `interviews`, `internship-feedback`, `internship-guides`, `internship-ppo`, `clarifications`, `discussions`, `communication-templates`, `message-templates`, `bulk-notifications`, `feature-ideas`, `calendar`, `events`, `guest-engagements`, `mentorship-requests`, `jobs`, `reports`, `skill-demand`, `audit-reports`, `enrollment-key`, `rules`, `academic-years`, `infrastructure`, `settings`, `assessments` (legacy), `offers-upload` (redirect) |
| admin | `overview`, `getting-started`, `colleges`, `employers`, `students`, `placement-listings`, `marketplace`, `users`, `archived-students`, `email-templates`, `pending-registrations`, `bulk-college-registration`, `feedback`, `error-logs`, `email-logs`, `audit-reports`, `menu-highlight`, `settings` |

### `src/app/api/` groups (276 handlers, counted 2026-12-29)

| Group | Handlers | Domain |
|-------|----------|--------|
| `college/` | 73 | `domains/college.md` |
| `employer/` | 58 | `domains/employer.md` |
| `student/` | 49 | `domains/student.md` |
| `admin/` | 32 | `domains/superadmin.md` |
| `demo/` | 12 | Demo data only |
| `auth/` | 9 | `domains/auth.md` |
| `public/` | 6 | Public |
| `data-entry/` | 5 | Team password + staff |
| `audit/`, `user/`, `guided-runner/` | 3 each | |
| `feedback/`, `help/`, `marketplace/`, `screens/`, `debug/`, `developer-notes/` | 2 each | |
| `academic-taxonomy`, `clarifications`, `cron`, `discussions`, `hiring-assessment`, `menu-highlight`, `notifications`, `platform`, `registration`, `s3`, `test-email` | 1 each | |

### Important `src/lib/` pieces

| Area | Files |
|------|-------|
| Core | `db.js`, `auth.js`, `sessionPolicy.js`, `sessionTenant.js`, `collegeAccess.js`, `adminAuth.js`, `platformErrorRoute.js` |
| Student | `getApplyBlockReason.js`, `student*.js`, `applicationOutcome.js`, `applicationOutcomeSync.js` |
| Employer | `employer*.js`, `assessment*.js`, `jobPosting*.js`, `offer*.js` |
| Mail | `mailer.js`, `demoMailSafe.js`, `email/`, `mailQueue/` (UI in `src/components/admin/MailQueuePanel.jsx`; routes `/api/cron/mail-queue`, `/api/admin/email-logs/queue`, added 2026-12-30) |
| AI | `aiSearch/`, `resumeReview/`, `skillSuggest/`, `skillDictionary/`, `helpChatLimits.js` |
| Skill Insights | `skillInsights/` (UI in `src/components/skillInsights/`) |
| College account setup | `collegeOnboarding.js`, `registrationLocks.js` |
| Paged tables | `adminListPaging.js` (shared, local only), `adminCollegesList.js` (UI in `src/components/table/TablePagination.jsx`, added 2026-12-30) |
| Bulk College Registration | `bulkCollegeRegistration/` (UI in `src/components/admin/bulkCollegeRegistration/`) |
| Certifications | `studentCertifications.js`, `studentCertificationsStore.js`, `certificationCatalogue/` |

Full map: `src/lib/README.md`.

## `db/`

```text
db/
├── schema.sql
├── seed.sql
├── migrations/002_… … 133_…      # 133 email queue applied on shared DB 2026-12-30; 130 applied on shared DB 2026-12-29; 062 retired no-op; 087 and 088 duplicated; 128 and 129 applied on shared DB 2026-12-26
│   └── post-deploy/123_drop_cv_reviews_expires_at.sql
├── seeds/
├── scripts/
└── sqlite/guided_testing.schema.sql
```

## Folder README index

| Path | README |
|------|--------|
| Repo root | `README.md` |
| `src/` | `src/README.md` |
| `src/app/` | `src/app/README.md` |
| `src/app/api/` | `src/app/api/README.md` |
| `src/app/dashboard/` | `src/app/dashboard/README.md` |
| Role dashboards | `src/app/dashboard/{student,alumni,employer,college,admin}/README.md` |
| `src/components/`, `ui/` | `src/components/README.md`, `src/components/ui/README.md` |
| `src/lib/` | `src/lib/README.md` and `aiSearch`, `resumeReview`, `skillSuggest`, `skillDictionary`, `skillInsights`, `bulkCollegeRegistration`, `mailQueue`, `certificationCatalogue`, `email`, `academicTaxonomy` READMEs |
| `src/config/`, `src/content/` | their README |
| `db/` | `db/README.md`, `db/migrations/README.md`, `db/seeds/README.md`, `db/sqlite/README.md` |
| `scripts/`, `qa/` | `scripts/README.md`, `qa/README.md` |
| `docs/` | `docs/README.md` |

## Root files

| File | Purpose |
|------|---------|
| `package.json` | `dev`, `build`, `test:jest`, `test:*`, `qa:*`, `db:*`, `seed:*` |
| `next.config.mjs`, `securityHeaders.mjs` | Next config; CSP. Production builds force SWC even though Jest keeps `babel.config.js` |
| `deploy.bat` / `deploy.ps1`, `push-vercel-env.ps1` | Only Vercel deploy and env push path |
| `PlacementHub_AWS_First_Time_Setup_Guide.docx` | First-time AWS commands. Placeholders only in git |
| `Namecheap_DNS_A_Record_General_Steps.md` | Namecheap A-record steps for one public hostname. Same file in `docs/project-cortex/`. No secrets |

## How to use this map

1. Find the folder here.
2. Open its README.
3. Open the matching `domains/*.md`.
4. Open live source.

## Instant Job Alerts (2026-12-31)

`src/lib/jobAlerts/` (README), `src/app/api/admin/job-alerts/`, `src/app/api/student/alert-preferences/`, `src/components/admin/JobAlertsSettingsTab.jsx`, `src/components/alerts/`, `src/app/dashboard/alerts/README.md`, `src/lib/alertsReturn.js`, `src/lib/safeInternalPath.js`, `qa/jobAlerts/`. Domain: `domains/job-alerts.md`.
