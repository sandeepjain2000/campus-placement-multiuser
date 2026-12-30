# `dashboard/college/` — college admin (TPO) and placement committee

Two roles share this tree:

| Role | Access |
|---|---|
| `college_admin` | Full read/write for their own tenant |
| `placement_committee` | Read-only: Dashboard, Getting Started, Students, Applications. Blocked: Add Student, any `/students/<id>/edit`. Rules in `src/lib/collegeAccess.js` (`isPlacementCommitteePathAllowed`, `assertCollegeWriter`) |

Westbridge showcase manual checks (2026-12-26): alias4 Students lists three enrolled students; alias5 is the read-only view of the same list. Employers lists QA Test Co Approved. Hiring Assessments shows showcase CSV Select / Shortlist rows. After the campus/alumni correction, QA Test Co showcase rows are Shortlist only; Select examples remain on Brightpath. Guide: `docs/project-cortex/work/2026-12-26-westbridge-showcase/README.md`.

Every college API resolves the tenant on the server with `resolveCollegeStaffTenantFromSession` (`src/lib/sessionTenant.js`) and writes are gated with `assertCollegeWriter`. The selected academic year (session storage key in `src/lib/collegeAcademicYearContext.js`) is passed to list APIs and resolved by `src/lib/resolveAcademicYearFromRequest.js`.

APIs: `src/app/api/college/*`. Many pages wrap their content in `components/mobile/ResponsiveWrapper` (separate desktop / mobile layouts, e.g. `students/DesktopCollegeStudents.jsx`).

## Pages (menu label → folder → main API)

| Menu section | Label | Folder | Main API |
|---|---|---|---|
| Overview | Dashboard | `overview/` | `CollegeOverviewView` → `/api/college/dashboard`, `/api/college/settings` |
| | Getting Started | `getting-started/` | `GettingStartedPage` |
| Students & Applications | Students (list, verify, CSV import, CV verification) | `students/` | `/api/college/students` (+ `bulk-upload`, `import-template`, `verify`). Student profile certifications: `/api/college/students/[id]/certifications`. Preference suggestions: `/api/college/students/preference-suggestions` |
| | Add Student | `students/add` | `/api/college/students` (POST) — sends the student welcome email |
| | Applications | `applications/` | `/api/college/applications` |
| | Offers | `offers/` | `/api/college/offers` |
| Employers & Partnerships | Employers | `employers/` | `/api/college/employers` (+ `approve`, `revoke`, `reinstate`) |
| | Employer Partnership Requests | `employers/requests` | `/api/college/employers/requests` |
| | Marketplace | `marketplace/` | `MarketplaceBuyerPage` |
| | Sponsorships | `sponsorships/` | `/api/college/sponsorships` (+ `/receipt`) |
| | Startup Seed Funding | `startup-funding/` | `/api/college/startup-funding` |
| Programs & Drives | Placement Drives (approve / reject employer drive requests) | `drives/` | `/api/college/drives` |
| | Internships (approve listing visibility) | `internships/` | `/api/college/internships` |
| | Internship Results | `internship-results/` | `/api/college/internship-results` |
| Evaluation & Selection | Hiring Assessments (read-only mirror of employer results) | `hiring-assessment/` | `/api/college/hiring-assessment-view` |
| | Interview Scheduling | `interviews/` | `/api/college/interviews` |
| Internship Outcomes | Internship Progress Reviews | `internship-feedback/` | `/api/college/internship-feedback` |
| | Internship Guides | `internship-guides/` | `/api/college/internship-guides` |
| | Internship PPO | `internship-ppo/` | `/api/college/internship-ppo` |
| Communication & Support | Clarifications | `clarifications/` (`dt_` desktop / `mb_` mobile files) | Read-only Q&A browser in code today (`lib/demoClarifications.js` → `/api/clarifications`). The product manual says colleges publish batches; the screen does not post |
| | Discussions | `discussions/` | `/api/discussions` |
| | Email Templates | `communication-templates/` | `CollegeSystemEmailTemplates` → `/api/college/system-email-templates` |
| | Custom Message Templates | `message-templates/` | `/api/college/message-templates` |
| | Bulk Notifications | `bulk-notifications/` | `/api/college/bulk-notifications/meta`, `/preview`, `/send` |
| | Feature Ideas | `feature-ideas/` | `/api/college/feature-ideas` |
| Engagement | Calendar | `calendar/` | `/api/college/events`; ICS import `/api/college/calendar/import` (`ImportCollegeCalendarModal`), export button, clash banner (`calendarClashDetection.js`) |
| | Events | `events/` | `/api/college/events` |
| | Guest Faculty & Lectures | `guest-engagements/` | `/api/college/engagement-listings`. **Location** on **Add guest engagement** is requested and not built yet (Known Gaps PH-FN-13). |
| | Student Mentorship Requests | `mentorship-requests/` | `/api/college/mentorship-requests` (approve before employers see a post) |
| Alumni | Alumni Jobs | `jobs/` | `/api/college/jobs` |
| Insights | Reports | `reports/` | `CollegeReportsView` → `/api/college/reports` |
| | Skill Demand | `skill-demand/` | `CollegeSkillDemandSection` → `/api/college/reports/skills` |
| | Audit Reports | `audit-reports/` | `AuditReportsPage` → `/api/audit/*` |
| Administration | Enrollment Key | `enrollment-key/` | `/api/college/enrollment-ledger` |
| | Placement Rules | `rules/` | `CollegeRulesEditor` → `/api/college/rules` |
| | Academic Years | `academic-years/` | `/api/college/academic-years` (+ `SemesterRolloverPanel` → `/api/college/students/semester-rollover`) |
| | Infrastructure | `infrastructure/` | `/api/college/infrastructure` |
| | Settings | `settings/` | `CollegeSettingsEditor` → `/api/college/settings` (+ `logo/presign`, `logo/complete`), `/api/auth/change-password` |

Compatibility folders: `assessments/` (old path, sends users on to Hiring Assessments), `offers-upload/` (redirects to `offers/`; CSV offer import was removed).

## Rules that are easy to break

- **Skill Demand** has its own page under Insights (on Vercel 2026-12-29). Analytics load only there; do not mount it on Reports. It ignores the academic year selector and covers current students only. `college_admin` only. Export CSV is in the page header on desktop and phones, so the page does not use `MobileHeader`, which ignores `action`. The Reports student-level events table is paged at 10 rows. CSV export still includes every event.
- **Closed offers.** Declining, expiring or revoking an offer closes a linked selected application and alerts the student. Application lists show that outcome instead of a plain Withdrawn.
- **Students are provisioned here only.** There is no student self-signup; Add Student and CSV import create the user and send a welcome email with a temporary password. Do not run these against bounce addresses (see `docs/project-cortex/domains/testing.md`).
- **CSV import** column rules: `src/lib/collegeStudentsCsv.js`, `collegeStudentAdminFields.js`; the downloadable template comes from `/api/college/students/import-template` (a sample copy sits in `qa/fixtures/students_import_template.csv`). Only Name, Roll and Email are required. Optional columns are saved only when filled. Academic Year is saved as `academicYearLabel`. PH-FN-02 and PH-FN-03 are fixed locally in Known Gaps. CSV re-import does not write relocation or travel. Each row runs in its own savepoint, so a failed row is undone alone. Skills `None` counts as blank, and a missing semester is exported blank (PH-FN-31 to PH-FN-33).
- **Willingness to travel** (shared database 2026-12-26; migration 128 applied): college admin can edit Yes / No / Not specified; committee sees Travel on the student profile and cannot save. Omitted `willing_to_travel` on PATCH keeps the stored value.
- **Extended job preferences** (shared database 2026-12-26; migration 129 applied): college admin can edit Full-time / Part-time / Internship / Contract; committee sees Preferred job type and still does not see salary. Omitted `preferred_job_types` on PATCH keeps the stored list. Re-adding an existing roll keeps stored preferences.
- **Placement rules** (CGPA cut-off, offer limits, season dates, FCFS) are read by student apply checks and offer acceptance (`offerPlacementRules.js`, `internshipPlacementRules.js`). Changing a rule key breaks both sides.
- **Semester rollover** (May–June window) moves students up a semester: `studentSemesterRollover.js`, migrations 105–107, manual trigger on Academic Years, scheduled trigger `/api/cron/semester-rollover` (`npm run rollover:semesters` calls the deployed API).
