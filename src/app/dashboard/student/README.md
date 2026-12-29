# `dashboard/student/` — student portal

Role `student`. Students are **not** self-service: the college provisions them (master list, CSV import, Add Student) and they receive a login email. Alumni are students with `student_profiles.is_alumni = true`; their job pages live in `../alumni/`.

APIs: `src/app/api/student/*` (every handler checks `role === 'student'`). Shared logic: `src/lib/student*.js`, `src/lib/getApplyBlockReason.js`, `src/lib/studentApplyEligibility.js`, `src/lib/aiSearch/`, `src/lib/resumeReview/`, `src/lib/skillSuggest/`, `src/lib/skillInsights/`.

## Pages (menu label → folder)

| Menu section | Label | Folder | Main API |
|---|---|---|---|
| Overview | Dashboard | `overview/` | `/api/student/dashboard` |
| | Getting Started | `getting-started/` | Renders `components/GettingStartedPage.jsx` (role checklist) |
| Opportunities | Browse Drives | `drives/` | `/api/student/drives`, `/api/student/applications` |
| | Browse Internships | `internships/` | `/api/student/program-opportunities` |
| | Browse Projects | `projects/` | `/api/student/program-opportunities`, `/api/student/projects` |
| | Browse Hackathons | `hackathons/` | `/api/student/program-opportunities`, `/api/student/projects` (hackathons are a program type) |
| My Applications | Job Tracker | `tracker/` | `/api/student/job-tracker`, `/api/student/application-drafts` |
| | My Drives / Internships / Projects / Hackathons | `applications/[type]/` | `/api/student/applications` (drives) and `/api/student/program-applications` (programs), each with `/cancel` for withdrawal |
| | My Interviews | `interviews/` | `/api/student/interviews` |
| | My Offers (+ offer letter) | `offers/`, `offers/[id]/letter/` | `/api/student/offers` |
| | Pending / Not Processed Applications | `internships/not-processed/` | `/api/student/internships/not-processed` |
| Internship Outcomes | Internship Progress Reviews | `internship-feedback/` | `/api/student/internship-feedback` |
| | PPO | `internship-ppo/` | `/api/student/internship-ppo` |
| Career Services | Skill Insights | `skill-insights/` (campus and alumni) | `/api/student/skill-insights` |
| | Mentor Connect | `mentorship-requests/` | `/api/student/mentorship-requests` |
| | Clarifications | `clarifications/` | Official Q&A batches published by the college |
| Profile & Documents | My Profile | `profile/` | `/api/student/profile`, `/api/student/profile/preference-suggestions`, `/api/student/profile/suggest-skills`, `/api/student/certifications`, `/api/student/certification-catalogue`, `/api/student/cv-list`, `/api/student/resume/view` |
| | My CVs (CV review lives here) | `my-cvs/` (`cvs/` renders the same `StudentMyCvsPage` component) | URLs built in `src/lib/studentCvApiPaths.js`: `/api/student/cvs`, `cv-upload`, `cv-replace`, `cv-view`, `cv-item`, `cv-list`, `cv-review` |
| | Documents | `documents/` | `/api/student/documents`, `/api/student/documents/view` |

Other folders: `calendar/` (placement calendar, `/api/student/calendar`), `discussions/` (`/api/discussions`), `reminders/` (upcoming drive deadlines, from `/api/student/drives`; alumni deadlines from `/api/student/program-opportunities?kind=job`), `jobs/` (campus jobs list from `/api/student/program-opportunities`; alumni are redirected from it to `/dashboard/alumni/jobs`), `__tests__/`.

Menu items pointing at `#future-…` (Final Evaluation, Completion Certificate, Career Counselling, Mock Interviews, Announcements, Messages) are planned, not built. Certifications are recorded on the My Profile Certifications tab; certificate files stay under Documents. Preferences stores job titles, job types, locations, work modes, salary, relocation and willingness to travel for display only; it does not filter browse or apply. Relocation stays default Yes. Travel is Yes / No / Not specified (`WillingToTravelField.jsx`). Shared database 2026-12-26; migration 128 applied. Job types are Full-time, Part-time, Internship and Contract. Shared database 2026-12-26; migration 129 applied. Salary read view uses `From` / `Up to` / range / `Not specified`. Title and location pickers render the suggestion list in flow.

## Rules that are easy to break

- **Apply gate.** Whether a student can apply is decided on the server (`getApplyBlockReason.js`, `studentApplyEligibility.js`, `cgpaEligibility.js`, `studentBatch.js`). The browser copy in `studentApplyMessages.js` only explains it. A posting's batch year is the year students **finish** the degree and is matched to the student's pass-out year, not admission year (PH-FN-04).
- **Browse gate.** Unverified or incomplete profiles see `StudentBrowsePrerequisitePanel` instead of listings (`studentBrowseGate.js`).
- **Not interested.** Shared database and Vercel 2026-12-26. Same **Not interested** control on Drives, Internships, Projects, Hackathons and Alumni Jobs. Hidden rows leave the normal list. **Undo** and **Hidden opportunities** / **Restore** stay on that page. Needs migration 127. Manual showcase accounts: alias2 for unused campus rows and Not interested, `placementhubsupport+4` for the internship lock, alias3 for alumni jobs. After the 2026-12-26 campus/alumni correction, plus4 signs in with the owner Downloads password file and stays locked to Data Analyst Intern. Guide: `docs/project-cortex/work/2026-12-26-westbridge-showcase/README.md`.
- **CV picker.** The apply dialog (`components/student/StudentCvApply.jsx`) shows a "Choose CV" radio group whenever the student has at least one active CV, with Default / Verified badges. Checked 2026-12-22: the code has no `name="apply-cv-picker"` attribute, even though an older workspace rule names one. Do not add tests that rely on that name without restoring it first.
- **Job Tracker** is read-only except Resume / Discard on saved drafts (`student_application_drafts`, migration 120). Withdrawing stays in My Applications. **Needs your action** opens the tab that has those rows.
- **Skill Insights** (on Vercel 2026-12-29) is read-only. It reuses the browse gate but does not create a profile or reconcile offers. The gated page uses Skill Insights wording, not the browse-listings copy. Locks and hidden opportunities do not remove anything from its totals. See `src/lib/skillInsights/README.md`.
- **Application outcomes.** Employer Decline is shown as **Declined by the employer**. Employer Withdraw can be applied to again, and the reapplication keeps the newly chosen CV (programs fixed 2026-12-29, on Vercel). A declined, expired or revoked offer closes a selected application. Alumni calendar, reminders, offers and interviews are limited to alumni jobs. `src/lib/applicationOutcome.js`, `src/lib/applicationOutcomeSync.js`.
- **AI features** (opportunity search, CV review, skill suggestions) are off unless their env switches and a key are set, and each shows a one-time notice before the first external call. Details: `docs/project-cortex/domains/ai-opportunity-search.md` and `resume-strength-review.md`.
- **College-controlled fields** (roll number, department, CGPA etc.) are read-only for the student (`studentCollegeControlledFields.js`). Profile **Batch** is the joining / admission year (`joining_academic_year`), not graduation year.
- **Westbridge plus4.** Shared database 2026-12-26: Karthik Iyer joining year is 2022 and graduation year is 2026. Roll IT2024049 was left unchanged.
