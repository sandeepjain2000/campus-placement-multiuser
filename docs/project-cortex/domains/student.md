# Domain: Student and alumni

## Responsibility

Student portal: profile, CVs, browse and apply, applications, Job Tracker, offers, internship outcomes. Alumni are students with `student_profiles.is_alumni`.

## Central sources

| Path | Role |
|------|------|
| `src/app/dashboard/student/` | Student pages |
| `src/app/dashboard/alumni/` | Alumni job surfaces |
| `src/app/api/student/` | 47 handlers |
| `src/lib/getApplyBlockReason.js` | Server apply gate |
| `src/lib/applicationOutcome.js`, `applicationOutcomeSync.js` | Student-facing outcomes |
| `src/lib/studentAlumni.js`, `studentAlumniServer.js`, `alumniRoutes.js` | Alumni flag and routes |

## Pages (confirmed 2026-12-23)

| Menu label | Folder | Main API |
|---|---|---|
| Dashboard | `overview/` | `/api/student/dashboard` |
| Getting Started | `getting-started/` | `GettingStartedPage` |
| Browse Drives | `drives/` | `/api/student/drives`, `/api/student/applications` |
| Browse Internships | `internships/` | `/api/student/program-opportunities` |
| Browse Projects | `projects/` | `/api/student/program-opportunities`, `/api/student/projects` |
| Browse Hackathons | `hackathons/` | same as projects |
| Job Tracker | `tracker/` | `/api/student/job-tracker`, `/api/student/application-drafts` |
| My Drives / Internships / Projects / Hackathons | `applications/[type]/` | `/api/student/applications`, `/api/student/program-applications` and `/cancel` |
| My Interviews | `interviews/` | `/api/student/interviews` |
| My Offers | `offers/`, `offers/[id]/letter/` | `/api/student/offers` |
| Pending / Not Processed Applications | `internships/not-processed/` | `/api/student/internships/not-processed` |
| Internship Progress Reviews | `internship-feedback/` | `/api/student/internship-feedback` |
| PPO | `internship-ppo/` | `/api/student/internship-ppo` |
| Mentor Connect | `mentorship-requests/` | `/api/student/mentorship-requests` |
| Clarifications | `clarifications/` | `/api/clarifications`. Students can ask only inside an existing company thread (Known Gaps PH-FN-18). |
| My Profile | `profile/` | `/api/student/profile`, `/api/student/profile/preference-suggestions`, suggest-skills, `/api/student/certifications`, `/api/student/certification-catalogue`, cv-list |
| My CVs | `my-cvs/`, `cvs/` | URLs from `studentCvApiPaths.js` |
| Documents | `documents/` | `/api/student/documents` |
| Calendar, reminders | `calendar/`, `reminders/` | `/api/student/calendar`, drives / alumni deadlines |
| Alumni jobs | `../alumni/jobs/`, `../alumni/applications/[type]/` | Re-exports of the student pages |

Menu items pointing at `#future-…` are planned, not built. Certifications are recorded on the My Profile **Certifications** tab. Certificate files stay under Documents. **Certificates (Future)** was removed. **Completion Certificate (Future)** stays.

## Browse and apply

```mermaid
flowchart TD
  B[Browse page] --> G{Browse gate passed?}
  G -->|no| P[StudentBrowsePrerequisitePanel]
  G -->|yes| L[Visible approved listings]
  L --> S[Opportunity search]
  L --> A[Apply dialog]
  A --> CV[Choose CV]
  CV --> API[POST applications]
  API --> AG{getApplyBlockReason}
  AG -->|blocked| R[400 with reason]
  AG -->|ok| OK[Application created]
```

### Apply gate

Server order in `getApplyBlockReason`: resume → CV verification (when required) → placement lock → internship lock → CGPA → backlogs → branch (with eligibility group) → batch → deadline → status.

- A posting's batch year is the **graduating batch (pass-out year)**, matched to `graduation_year` (PH-FN-04).
- **2026-12-23:** `currentStudent` on drives and opportunities includes `eligibilityGroupCode` and `eligibilityGroupName`, so the browser eligibility check uses the same group-limited branch rules as the server (PH-FN-09).
- College placement rules (Minimum CGPA, backlog and season dates) are saved. They do not by themselves block applying (PH-QA-02).
- The browser copy in `studentApplyMessages.js` only explains the server decision.

### CV picker

The apply dialog (`StudentCvApply.jsx`) shows a "Choose CV" radio group when the student has at least one active CV. The code has no `name="apply-cv-picker"` attribute.

### Job Tracker

Read-only except Resume / Discard on saved drafts (`student_application_drafts`, migration 120). Views: `active`, `incomplete`, `outcomes`, `withdrawn` (`TRACKER_VIEWS` in `studentJobTracker.js`). Withdrawing stays in My Applications. Tracker labels use the 2026-12-23 outcome helpers.

**Needs your action** (`/dashboard/student/tracker`) turns on the action filter and opens the current tab when that tab already has a matching row. If the current tab has none, it opens the first tab that does (`tabForNeedsAction` in `studentJobTrackerLabels.js`). On Vercel 2026-12-24.

### Profile

College-controlled fields (roll number, department, CGPA, batch year, graduation year) are read-only for the student (`studentCollegeControlledFields.js`). `PUT /api/student/profile` keeps stored values for fields that were not sent.

### Job search preferences (2026-12-24, Vercel + shared database)

My Profile **Preferences** (alumni card title **Job Preferences**) stores expected salary, preferred job titles, preferred locations, preferred work modes, and willing to relocate. These values are saved and shown only. They do not change browse, search, ranking, visibility, eligibility, or apply.

- Titles and locations are arrays. Array values that contain commas, such as `Washington, D.C.`, stay one item. A legacy comma string on PUT is still split.
- Caps: 10 titles, 10 locations, 80 characters per new or changed string. An unchanged stored list that is already over the cap can be re-saved. Removing items one at a time is allowed. Adding while still over the cap is refused. Stored values are never silently truncated.
- Work modes are `onsite`, `hybrid`, and `remote`. None selected means no preference. A stored location `Remote` stays a location and is not converted into work mode `remote`.
- Suggestions come from a starter list plus titles and locations on listings the student is allowed to see (`GET /api/student/profile/preference-suggestions`). The request runs only when Preferences editing starts. Starter titles include technical and non-technical roles such as Software Engineer, Finance Analyst, Human Resources Executive and Marketing Executive. `Remote` is not offered as a location.
- GET returns preference arrays. Preferences save sends `preferencesBaseline`. A stale save returns 409. A save of another section re-reads the locked preference columns and does not rewrite them from an earlier copy.
- Migration 126 adds `preferred_job_titles` and `preferred_work_modes`. It is **applied** to the shared database and on Vercel as of 2026-12-24. AWS does not have those columns yet.

### Certifications (2026-12-24, Vercel + shared database)

Students and alumni record certifications on My Profile. Rows live in `student_certifications` (migration 125). The Certifications tab loads only when opened. Catalogue search loads when editing starts. The certification name field is a combobox over the live SuperAdmin catalogue: exact, prefix and word-prefix matches rank above incidental substrings. Choosing a result fills editable name, issuer and description. A custom name can still be typed. The dropdown overlays the form instead of pushing later fields down. Issue month, expiry month and description use the same app font as the other fields (`input` / `textarea` inherit in `src/app/globals.css`). Save sends `revision`; a stale save returns 409. A real change clears college profile verification. Student-entered certifications are not independently verified. If the table is missing, GET returns `available: false` and PUT returns 503. Alumni use the same tab.

### CVs

Multi-CV list, upload, replace, archive. CV review lives on My CVs. The first active CV becomes the default on the server (PH-FN-05).

### Data export and deletion (2026-12-23)

- `/api/user/data-export` includes `cvs`, `documents`, `cv_reviews` and `certifications`. Each CV and document includes a download link that expires after 7 days (`userDataExport/buildPayload.js`).
- Permanent deletion removes objects under `students/<user id>/` (`studentStorageCleanup.js`). Callers: data-entry student-profile delete (photo kept because the user remains), data-entry user delete, and `scripts/clear_all_placement_data.js`. Files orphaned before this change were not swept.

## Alumni (2026-12-23, PH-FN-08)

```mermaid
flowchart LR
  AL[Alumni student] --> J[/dashboard/alumni/jobs]
  AL --> O[My Offers: alumni jobs only]
  AL --> I[My Interviews: alumni jobs only]
  AL --> C[Calendar and reminders: alumni-job deadlines]
  AL -->|refused| X[Campus PPO, mentorship, internship feedback, clarifications, drive applications, campus project attachments]
```

- Alumni My Offers and My Interviews show alumni-job records only.
- Campus PPO, mentorship, internship feedback, clarifications, drive applications and campus project attachments are refused for alumni.
- Middleware redirects alumni away from campus drives, internships, projects, hackathons, clarifications, PPO, internship feedback and mentorship to alumni jobs.
- Server code re-reads the alumni flag from the database (`resolveAlumniStudentFlag`) because the JWT can lag a profile change.
- Alumni jobs need college approval for each campus (migrations 074–078).

## AI features

| Feature | Domain |
|---------|--------|
| Opportunity search | `ai-opportunity-search.md` |
| CV review | `resume-strength-review.md` |
| Suggest Skills | `skill-suggest.md` |

## Constraints

- Students are provisioned by the college only.
- Keep apply-gate decisions on the server.
- Do not send mail to bounce addresses.

## Related domains

workflow-core, college, employer.

## Inspect before modifying

The page, the matching `/api/student/*` route, and `getApplyBlockReason.js`.
