# Domain: Student and alumni

## Responsibility

Student portal: profile, CVs, browse and apply, applications, Job Tracker, offers, internship outcomes. Alumni are students with `student_profiles.is_alumni`.

## Central sources

| Path | Role |
|------|------|
| `src/app/dashboard/student/` | Student pages |
| `src/app/dashboard/alumni/` | Alumni job surfaces |
| `src/app/api/student/` | 49 handlers |
| `src/lib/skillInsights/` | Skill Insights calculation and read-only queries |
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
| Skill Insights | `skill-insights/` | `/api/student/skill-insights` |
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

### Not interested

On the shared database and Vercel 2026-12-26. Students and alumni can mark one visible drive or posting **Not interested** when they have no application and no saved draft for it. The row is stored in `student_opportunity_exclusions` (migration 127, **applied** on the shared database; **not applied** on AWS). Browse, search, counts and Home discovery skip an active exclusion for that student only. **Undo** and the **Hidden opportunities** filter restore it. A later application or draft keeps the record reachable and makes the old exclusion inactive. Hide checks the application row itself, including rejected, withdrawn and soft-deleted withdrawn rows. Apply eligibility is unchanged. Shared program listing cache never stores exclusions. If 127 is missing, listings stay as today and POST/DELETE `/api/student/opportunity-exclusions` return 503. Data export includes `opportunity_exclusions`. Reminders, calendar, Job Tracker and notifications are unchanged. Code: `src/lib/studentOpportunityExclusions.js`.

### Apply gate

Server order in `getApplyBlockReason`: resume → CV verification (when required) → placement lock → internship lock → CGPA → backlogs → branch (with eligibility group) → batch → deadline → status.

- A posting's batch year is the **graduating batch (pass-out year)**, matched to `graduation_year` (PH-FN-04).
- **2026-12-23:** `currentStudent` on drives and opportunities includes `eligibilityGroupCode` and `eligibilityGroupName`, so the browser eligibility check uses the same group-limited branch rules as the server (PH-FN-09).
- College placement rules (Minimum CGPA, backlog and season dates) are saved. They do not by themselves block applying (PH-QA-02).
- The browser copy in `studentApplyMessages.js` only explains the server decision.

### CV picker

The apply dialog (`StudentCvApply.jsx`) shows a "Choose CV" radio group when the student has at least one active CV. The code has no `name="apply-cv-picker"` attribute.

**Apply again (2026-12-29, on Vercel):** reapplying to a program after an employer withdrawal stores the newly chosen CV in `program_applications.student_cv_id`, as drives already did. With no resolved CV id the old one stays. A repeat submit on a live program application does not change its CV.

### Job Tracker

Read-only except Resume / Discard on saved drafts (`student_application_drafts`, migration 120). Views: `active`, `incomplete`, `outcomes`, `withdrawn` (`TRACKER_VIEWS` in `studentJobTracker.js`). Withdrawing stays in My Applications. Tracker labels use the 2026-12-23 outcome helpers.

`loadDraftRows` in `src/lib/studentJobTrackerData.js` (2026-12-29, on Vercel) retries without the reapply clauses on any missing table or column, then returns no drafts if the retry also hits one.

**Needs your action** (`/dashboard/student/tracker`) turns on the action filter and opens the current tab when that tab already has a matching row. If the current tab has none, it opens the first tab that does (`tabForNeedsAction` in `studentJobTrackerLabels.js`). On Vercel 2026-12-24.

### Skill Insights (2026-12-29, on Vercel)

**Career Services → Skill Insights**, first item. One page (`/dashboard/student/skill-insights`) for campus students and alumni. Read-only aggregate analytics: no AI, migration or stored results. Spec: workspace `.kiro/specs/popular-skills-insights/`. Code: `src/lib/skillInsights/`, `src/components/skillInsights/StudentSkillInsightsView.jsx`.

- **Access.** `role = student`. The existing browse gate applies (`getStudentBrowseGate`, `StudentBrowsePrerequisitePanel`). The Skill Insights page rewrites that panel’s title, message and footer so they talk about Skill Insights, not browsing listings. Browse pages keep the original listing copy. Unlike browse, the API reads the profile without creating it and never reconciles offers. Audience comes from `is_alumni` on the profile row. On 2026-12-29 alias2 branch was filled on the shared database, so that campus student is no longer gated for a blank Branch (PH-FN-25).
- **Scope.** Postings from `resolveStudentPlacementTenantIds` with an approved `job_posting_visibility` row and an active tie-up for that tenant. Drives from `session.user.tenantId` only, with an active tie-up.
- **Population.** Postings `published`, or `closed` with `published_at`; deleted rows excluded. Drives `approved`, `scheduled`, `in_progress`, `completed`. Placement and internship locks, deadlines and Not interested do not remove anything.
- **Filters.** Last 90, 180 or 365 days (default 365), by posting `published_at` / drive `approved_at`, falling back to `created_at`. Campus: drives, internships, projects; hackathons optional. Alumni: `full_time`, `contract`.
- **Relevance (campus, on by default).** `evaluateBranchEligibility` and `evaluateBatchYearEligibility` only. Without an academic eligibility group the shared helper applies no branch limit, so the checkbox reads **Only openings for my batch** and says branch filtering can't be applied.
- **Linked records.** After filtering, a drive whose `job_id` points at a surviving posting of the same employer merges with it.
- **Skills.** Reuses `normaliseSkillName`, `knownSkillName`, `skillKey` and `canonicalSkillName` with the Skill Dictionary. Valid tags outside the dictionary count (up to 60 characters). Placeholders such as `General` are dropped. Stored text is unchanged.
- **Demand.** Each skill counts once per opportunity. Share = opportunities with the skill ÷ opportunities with any skill. Needs 10 such opportunities from 2 employers after filtering; under 30 shows a limited-sample notice. Top 20.
- **Profile comparison.** "Recorded in your profile" / "Not recorded in your profile". The All / Recorded / Not recorded tabs only filter the list. Copy states that skills are self-reported. No score or add action.
- **Test notice.** Hidden for now (2026-12-29). `SHOW_TEST_DATA_NOTICE` in `src/lib/skillInsights/response.js` is false, so `showTestDataNotice` returns false on every host. The component and the old deployment check stay, and setting the flag true shows the notice again on development, Vercel, or a localhost `appOrigin()`. Hidden on Vercel as of `dpl_5T4Puhqd8FSYrc6NVQNNoKQxFqcB`.
- Above 5,000 opportunities the API returns `too_large`. Emerging skills is deferred (PH-FN-28).

### Profile

College-controlled fields (roll number, department, CGPA, batch year, graduation year) are read-only for the student (`studentCollegeControlledFields.js`). `PUT /api/student/profile` keeps stored values for fields that were not sent.

### Job search preferences (2026-12-24, Vercel + shared database)

My Profile **Preferences** (alumni card title **Job Preferences**) stores expected salary, preferred job titles, preferred job types, preferred locations, preferred work modes, and willing to relocate. These values are saved and shown only. They do not change browse, search, ranking, visibility, eligibility, or apply.

### Extended job preferences (2026-12-26, shared database + Vercel; migration 129 applied)

The same Preferences card keeps **Min** and **Max** expected salary. The read view uses `From ₹6 LPA` / `Up to ₹10 LPA` / `₹6–9 LPA` / `Not specified`. Blank and `0` are unspecified. A positive salary is never rounded to `₹0`. Max below min is refused on a save that sends either salary end; a Contact or other unrelated save still succeeds if stored salary is a legacy invalid pair.

**Preferred job type** is Full-time, Part-time, Internship and Contract. Multiple selections are allowed. None selected means no preference. Stored keys are `full_time`, `part_time`, `internship`, `contract`. Display order is that list. Part-time is informational only and is not a posting type.

Title and location pickers use AdminCN chips and an in-flow suggestion list so relocation and travel stay reachable. Keyboard select, custom `Add "…"`, remove, and the 10-item cap stay.

An omitted `preferredJobTypes` key, a Contact save, and an older `preferencesBaseline` that does not include job types keep the stored list. Saving a non-empty list while migration 129 is missing returns 503 and does not write other preference fields.

College admin can edit job types. Committee can view them. Employers who can already open the applicant profile see them. Migration 129 was applied to the shared database on 2026-12-26. Existing rows stayed `NULL`. Code is on Vercel after `dpl_BSM4BZSxsXd5boyXG5qW54xmt29k`. AWS still needs 129 with its code pack.

Relocation stays a Yes/No checkbox. Default remains Yes (`willing_to_relocate` default `true`; GET still treats anything other than `false` as Yes).

- Titles and locations are arrays. Array values that contain commas, such as `Washington, D.C.`, stay one item. A legacy comma string on PUT is still split.
- Caps: 10 titles, 10 locations, 80 characters per new or changed string. An unchanged stored list that is already over the cap can be re-saved. Removing items one at a time is allowed. Adding while still over the cap is refused. Stored values are never silently truncated.
- Work modes are `onsite`, `hybrid`, and `remote`. None selected means no preference. A stored location `Remote` stays a location and is not converted into work mode `remote`.
- Suggestions come from a starter list plus titles and locations on listings the student is allowed to see (`GET /api/student/profile/preference-suggestions`). The request runs only when Preferences editing starts. Starter titles include technical and non-technical roles such as Software Engineer, Finance Analyst, Human Resources Executive and Marketing Executive. `Remote` is not offered as a location.
- GET returns preference arrays. Preferences save sends `preferencesBaseline`. A stale save returns 409. A save of another section re-reads the locked preference columns and does not rewrite them from an earlier copy.
- Migration 126 adds `preferred_job_titles` and `preferred_work_modes`. It is **applied** to the shared database and on Vercel as of 2026-12-24. AWS does not have those columns yet.

### Willingness to travel (2026-12-26, shared database; migration 128 applied)

The same Preferences card also stores **Willing to travel** as Yes / No / Not specified. Helper text: `Business travel for work, not relocation or daily commuting.` The stored value is nullable `student_profiles.willing_to_travel`: `true` Yes, `false` No, `NULL` Not specified. There is no default and no backfill. GET maps a missing column or `NULL` to `null`. PUT must not use `Boolean()` or `!== false` on travel.

An omitted `willingToTravel` key, a Contact or other unrelated save, and an older `preferencesBaseline` that does not include travel keep the stored travel value. An omitted baseline field is not treated as explicit Not specified. Saving Yes or No while migration 128 is missing returns 503 and does not write other preference fields. Saving Not specified or omitting travel still allows other profile saves.

Travel is informational only. College admin can edit it; placement committee can view it; employers do not receive `willingToTravel` on `GET /api/employer/applications/student-profile`. Migration 128 was applied to the shared database on 2026-12-26. Existing rows stayed `NULL`. AWS still needs 128 with its code pack.

### Certifications (2026-12-24, Vercel + shared database)

Students and alumni record certifications on My Profile. Rows live in `student_certifications` (migration 125). The Certifications tab loads only when opened. Catalogue search loads when editing starts. The certification name field is a combobox over the live SuperAdmin catalogue: exact, prefix and word-prefix matches rank above incidental substrings. Choosing a result fills editable name, issuer and description. A custom name can still be typed. The dropdown overlays the form instead of pushing later fields down. Issue month, expiry month and description use the same app font as the other fields (`input` / `textarea` inherit in `src/app/globals.css`). Save sends `revision`; a stale save returns 409. A real change clears college profile verification. Student-entered certifications are not independently verified. If the table is missing, GET returns `available: false` and PUT returns 503. Alumni use the same tab.

### CVs

Multi-CV list, upload, replace, archive. CV review lives on My CVs. The first active CV becomes the default on the server (PH-FN-05).

### Data export and deletion (2026-12-23)

- `/api/user/data-export` includes `cvs`, `documents`, `cv_reviews` and `certifications`. Each CV and document includes a download link that expires after 7 days (`userDataExport/buildPayload.js`). The student profile dump uses `sp.*`, so `willing_to_travel` will appear there after migration 128 and `preferred_job_types` after migration 129.
- Westbridge showcase accounts for manual testing (2026-12-26 corrective layout): alias2 unrestricted campus student, `placementhubsupport+4` locked/placed campus student, alias3 alumni. alias6 was removed. After the second-employer pass, alias2 internships list 17 roles and stay unlocked. After the campus/alumni FCFS correction, plus4 signed in on Vercel with the owner Downloads password file; internships locked to Data Analyst Intern. Campus students cannot open Alumni Jobs. Profile **Batch** is joining year: after the 2026-12-26 correction plus4 shows Batch 2022 and Graduation year 2026. Guide: `work/2026-12-26-westbridge-showcase/README.md`.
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
