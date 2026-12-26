# `dashboard/employer/` — employer portal

Westbridge showcase manual checks (2026-12-26): alias1 Applications → Internships shows both campus students on `ZZ-QA-SHOWCASE FCFS Competition Intern`. After the campus/alumni correction, alias1 Unavailable (FCFS) is empty because Brightpath holds the valid claims. Cross-employer Unavailable is shown from QA Test Co. Assessment Uploads lists the showcase CSVs. Assessment CSV upload rejects ineligible rows (PH-FN-23) on the shared database and Vercel after `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6`. Guide: `docs/project-cortex/work/2026-12-26-westbridge-showcase/README.md`.

Role `employer`. Employers are **cross-tenant**: one company account partners with many colleges. What they can see or post per college is gated by `employer_approvals` (pending → approved → rejected / revoked). The top bar shows "All campuses"; per-screen campus pickers exist where one campus is needed (assessments, interviews, some exports).

Registration: `/register` → email verification link → super admin approves on Onboard colleges & employers (`/api/admin/pending-registrations`) → sign-in works. Until approval, `src/lib/auth.js` refuses sign-in for an inactive employer with "pending approval" (or the rejection note if rejected). Approval does not depend on anything the employer must upload after signing in, so there is no chicken-and-egg step today; keep it that way if documents are ever added to approval.

APIs: `src/app/api/employer/*`. Shared logic: `src/lib/employer*.js`, `src/lib/assessment*.js`, `src/lib/jobPosting*.js`, `src/lib/offer*.js`, `src/lib/bulkOfferGenerate.js`.

## Pages (menu label → folder → main API)

| Menu section | Label | Folder | Main API |
|---|---|---|---|
| Core / Overview | Dashboard | `overview/` | `/api/employer/dashboard`, `/api/employer/campuses` |
| | Getting Started | `getting-started/` | `GettingStartedPage` component |
| | Campus Partnerships | `select-campus/` | `/api/employer/campuses` (request / view tie-ups), `/api/college/employers/revoke` |
| Student Opportunities | Placement Drives | `drives/` | `/api/employer/drives` |
| | Internships | `internships/` | `/api/employer/jobs`, `/api/employer/jobs/visibility`, `/api/employer/projects` |
| | Projects | `projects/` | same as Internships (+ hackathons as a program type) |
| | Alumni Job Postings | `alumni/jobs` (`/dashboard/employer/jobs` redirects here in the middleware) | `/api/employer/jobs` |
| Candidate Pipeline | Applications | `applications/` | `/api/employer/applications`, `/api/employer/applications/student-profile`, `/api/employer/applications/student-certifications`. The profile modal shows preferred job titles, job types, locations, work mode and D3 Expected CTC labels, and still hides relocation and willingness to travel. The student-profile JSON omits `willingToTravel` |
| | Shortlisted / Unavailable (FCFS) | `fcfs-unavailable/` | `/api/employer/fcfs-unavailable` |
| | Offers (incl. bulk generate) | `offers/` | `/api/employer/offers`, `/api/employer/offers/options` |
| | Offer Templates | `offer-templates/` | `/api/employer/offer-templates` |
| Recruitment & Selection | Hiring Results Dashboard | `hiring-assessment/` | `/api/employer/hiring-assessment-view` |
| | Assessment Uploads (CSV) | `assessment-uploads/` | `/api/employer/assessments` (`/import`, `/export`, `/submit`) |
| | Assessment Update Online | `assessment-update-online/` | `/api/employer/assessment-update-online`, `/api/employer/assessments/submit` |
| | Interview Scheduling | `interviews/` | `/api/employer/interviews`, `/api/employer/interviews/notify`, `/api/employer/assessments/targets` |
| Internship Outcomes | Internship Progress Reviews | `internship-feedback/` | `/api/employer/internship-feedback` |
| | Internship Supervisors | `internship-supervisors/` | `/api/employer/internship-supervisors` |
| | Internship PPO | `internship-ppo/` | `/api/employer/internship-ppo` |
| Organization Management | Company Profile | `profile/` | `/api/employer/profile` (+ `logo/presign`, `logo/complete`) |
| | Marketplace | `marketplace/` | `MarketplaceBuyerPage` → `/api/marketplace/*` |
| | Sponsorships | `sponsorships/` | `/api/employer/sponsorships` (+ `/payment`) |
| | Startup Seed Funding | `startup-funding/` | `/api/employer/startup-funding` |
| | Campus Guest Needs | `campus-guest-needs/` | `/api/employer/engagement-listings` |
| | Student Mentorship Requests | `mentorship-requests/` | `/api/employer/mentorship-requests` (volunteer only, no apply/offer pipeline) |
| Communication & Support | Clarifications, Discussions | `clarifications/`, `discussions/` | `EmployerClarificationsDiscussionsClient` |
| | Email Templates | `communication-templates/` | `/api/employer/email-templates` |
| Operations | Events Calendar | `calendar/` | `/api/employer/calendar` |
| Alumni | Alumni Job Assessment Online | `alumni/assessment-online` | — |
| Settings | Campus Posting Limits | `settings/` | `/api/employer/posting-campus-constraints` |
| | Assessment Map (legacy round labels) | `assessment-summary/` | `/api/employer/assessment-round-map` |

`offers-upload/` redirects to `offers/` (CSV offer import was removed; bulk generation lives on Offers). `jobs/` is the old alumni jobs path, redirected by the middleware.

## Rules that are easy to break

- **Hiring outcomes.** Decline stays status `rejected` and is labelled **Declined by the employer**. Withdraw marks the application so the student can apply again. Revoking an offer asks for confirmation and closes a linked selected application.
- **Tie-up check on every write.** A posting, interview or offer for a campus needs an approved, non-revoked tie-up with that tenant (`employerTieUp.js`, `employerAcademicYear.js`). Revocation is in migration 073.
- **Visibility is per campus.** Publishing creates `job_posting_visibility` rows; each college approves its own row before students see the listing (`jobPostingCollegeApproval.js`, `jobPostingVisibility.js`, `jobPostingPublishState.js`).
- **Assessment upload** is a staged import: parse → validate → stage (`employer_assessment_import_staging_rows`) → commit. Hiring results then sync application status (`syncApplicationFromHiringResult.js`). Allowed values: `hiringResult.js`. Validate/commit reject alumni on campus programs and drives, campus students on alumni jobs, and graduation-batch mismatches (`assessmentUploadEligibility.js`).
- **FCFS.** When a college enables first-come-first-served, a student selected by one employer becomes unavailable to others (`campusFcfsSelection.js`, `internshipPlacementRules.js`).
- **Offer status** strings are normalised in one place (`offerStatusNormalize.js`); `offers.is_latest` marks the current offer per student and company (migrations 019–022).
