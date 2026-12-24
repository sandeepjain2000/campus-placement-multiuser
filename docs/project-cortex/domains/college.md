# Domain: College

## Responsibility

College portal for `college_admin` (can write) and `placement_committee` (read-only staff): students, employer approvals, drives, internships, offers, reports, settings.

## Central sources

| Path | Role |
|------|------|
| `src/app/dashboard/college/` | College pages |
| `src/app/api/college/` | 70 handlers |
| `src/lib/collegeAccess.js` | `isPlacementCommitteePathAllowed`, `assertCollegeWriter` |
| `src/lib/sessionTenant.js` | `resolveCollegeStaffTenantFromSession` |
| `src/lib/collegeStudentsCsv.js` | Student CSV import |
| `src/lib/resolveAcademicYearFromRequest.js` | Selected academic year |

## Pages (confirmed 2026-12-23)

| Menu section | Label | Folder | Main API |
|---|---|---|---|
| Overview | Dashboard | `overview/` | `/api/college/dashboard`, `/api/college/settings` |
| | Getting Started | `getting-started/` | `GettingStartedPage` |
| Students & Applications | Students (list, verify, CSV import, CV verification) | `students/` | `/api/college/students` (+ `bulk-upload`, `import-template`, `verify`, `/[id]/certifications`, `/preference-suggestions`) |
| | Add Student | `students/add` | `/api/college/students` (POST) |
| | Applications | `applications/` | `/api/college/applications` |
| | Offers | `offers/` | `/api/college/offers` |
| Employers & Partnerships | Employers | `employers/` | `/api/college/employers` (+ `approve`, `revoke`, `reinstate`) |
| | Employer Partnership Requests | `employers/requests` | `/api/college/employers/requests` |
| | Marketplace | `marketplace/` | `MarketplaceBuyerPage` |
| | Sponsorships | `sponsorships/` | `/api/college/sponsorships` |
| | Startup Seed Funding | `startup-funding/` | `/api/college/startup-funding` |
| Programs & Drives | Placement Drives | `drives/` | `/api/college/drives` |
| | Internships (approve listing visibility) | `internships/` | `/api/college/internships` |
| | Internship Results | `internship-results/` | `/api/college/internship-results` |
| Evaluation & Selection | Hiring Assessments | `hiring-assessment/` | `/api/college/hiring-assessment-view` |
| | Interview Scheduling | `interviews/` | `/api/college/interviews`. Employer slots appear, but employer details are lost (Known Gaps PH-FN-14 to PH-FN-16). |
| Internship Outcomes | Internship Progress Reviews | `internship-feedback/` | `/api/college/internship-feedback` |
| | Internship Guides | `internship-guides/` | `/api/college/internship-guides` |
| | Internship PPO | `internship-ppo/` | `/api/college/internship-ppo` |
| Communication & Support | Clarifications | `clarifications/` | Read-only Q&A browser (`/api/clarifications`). No college publish screen (Known Gaps PH-FN-17). |
| | Discussions | `discussions/` | `/api/discussions` |
| | Email Templates | `communication-templates/` | `/api/college/system-email-templates` |
| | Custom Message Templates | `message-templates/` | `/api/college/message-templates` |
| | Bulk Notifications | `bulk-notifications/` | `/api/college/bulk-notifications/meta`, `/preview`, `/send` |
| | Feature Ideas | `feature-ideas/` | `/api/college/feature-ideas` |
| Engagement | Calendar | `calendar/` | `/api/college/events`; ICS import `/api/college/calendar/import` |
| | Events | `events/` | `/api/college/events` |
| | Guest Faculty & Lectures | `guest-engagements/` | `/api/college/engagement-listings` |
| | Student Mentorship Requests | `mentorship-requests/` | `/api/college/mentorship-requests`. College can see student drafts (Known Gaps PH-FN-20). |
| Alumni | Alumni Jobs | `jobs/` | `/api/college/jobs` |
| Insights | Reports | `reports/` | `/api/college/reports`. `studentCompanyEvents` lists drive and program applications for the college (local only, 2026-12-23). |
| | Audit Reports | `audit-reports/` | `/api/audit/*` |
| Administration | Enrollment Key | `enrollment-key/` | `/api/college/enrollment-ledger` |
| | Placement Rules | `rules/` | `/api/college/rules` |
| | Academic Years | `academic-years/` | `/api/college/academic-years`, `/api/college/students/semester-rollover` |
| | Infrastructure | `infrastructure/` | `/api/college/infrastructure`. College-only. A room booking blocks drive approval that day (Known Gaps PH-FN-21). |
| | Settings | `settings/` | `/api/college/settings` |

Compatibility folders: `assessments/` (old path, sends users on to Hiring Assessments), `offers-upload/` (redirects to `offers/`).

## Access

```mermaid
flowchart TD
  U[College staff] --> S[College staff session]
  S --> T[Tenant from DB]
  T --> R{Write?}
  R -->|read| OK[college_admin and allowed committee paths]
  R -->|write| W[assertCollegeWriter]
  W -->|college_admin| OK2[Allowed]
  W -->|placement_committee| NO[Refused]
```

- `placement_committee` is read-only: Dashboard, Getting Started, Students, Applications. Add Student and `/students/<id>/edit` are blocked.
- The selected academic year is passed to list APIs and resolved by `resolveAcademicYearFromRequest.js`.
- Many pages wrap content in `components/mobile/ResponsiveWrapper`.

## Students

### Add Student

`POST /api/college/students` creates the user and sends a welcome email with a starting password. Since 2026-12-23 Academic Year is saved as `academicYearLabel` (PH-FN-02). Default is **2026-27** (`CURRENT_ACADEMIC_YEAR`). New students need `SANDBOX_DEFAULT_PASSWORD` on the server (PH-OPS-05).

### CSV import (2026-12-23, PH-FN-03)

```mermaid
flowchart LR
  F[CSV file] --> P[Parse columns]
  P --> Q{Name, Roll, Email present?}
  Q -->|no| E[Row refused]
  Q -->|yes| O[Optional columns saved only when filled]
  O --> C[Create student]
  C --> M[Welcome email]
```

| Rule | Behaviour |
|------|-----------|
| Required columns | Name, Roll, Email |
| Optional columns | Saved only when filled |
| Sections | Removed |
| Photo URL | Optional, saved when filled |
| Academic Year | Default 2026-27, stored as `academicYearLabel` |
| New-student password | `SANDBOX_DEFAULT_PASSWORD` |

Template: `/api/college/students/import-template`. Do not import fake addresses.

### Permanent delete (2026-12-23, PH-DATA-01)

Permanent deletion removes storage objects under `students/<user id>/` through `studentStorageCleanup.js`. Callers recorded in Known Gaps: data-entry student-profile delete (photo kept because the user remains), data-entry user delete, and `scripts/clear_all_placement_data.js`.

## Approvals

- Employers approves tie-ups (`employer_approvals`).
- Placement Drives approve or reject employer drive requests.
- Internships approve listing visibility for this college. Keep the label **Approve for campus**.
- Alumni jobs are approved per campus.

## Placement rules and rollover

- Placement Rules (CGPA cut-off, offer limits, season dates, FCFS) are stored. Known Gaps PH-QA-02 records that college Minimum CGPA, backlog and season dates are saved but do not by themselves block applying.
- Semester rollover (May–June window) moves students up a semester: `studentSemesterRollover.js`, manual trigger on Academic Years, scheduled trigger `/api/cron/semester-rollover`. Since 2026-12-23 the cron fails closed when `CRON_SECRET` is unset (PH-OPS-06).

## Calendar

College calendar filter count shows how many filters are on (PH-UI-23, local 2026-12-23).

## Guest Faculty & Lectures

**Add guest engagement** (`guest-engagements/add`) stores `kind`, `title`, `summary`, `requirements`, `time_hint` and `status` in `campus_engagement_listings`. **Location** is a requested field that is not built yet (Known Gaps PH-FN-13, 2026-12-23).

## Constraints

- Students are provisioned by the college only.
- College staff and placement committee can view a student's certifications on the student profile. The section is read-only and loads when shown (`GET /api/college/students/[id]/certifications`, tenant-scoped). On Vercel 2026-12-24.
- College admin can edit preferred job titles, locations, work modes, salary and relocation on the student Preferences tab. Placement committee can view titles, locations, work modes and relocation; the student profile view still does not show expected salary. College CSV headers are unchanged. Edit PATCH sends `preferencesBaseline`. If the admin left preferences unchanged, a newer student preference save is kept. If both sides changed preferences, the save returns 409. A PATCH that omits a preference key keeps the stored value. On Vercel 2026-12-24 after migration 126.
- Never trust a tenant id from the request body.
- Committee writes must stay blocked on the server.
- Do not send bulk student email to bounce addresses.

## Related domains

student, employer, workflow-core, auth.

## Inspect before modifying

The college page, the matching `/api/college/*` route, and `collegeAccess.js`.
