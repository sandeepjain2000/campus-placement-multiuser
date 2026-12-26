# Domain: Employer

## Responsibility

Employer portal: campus partnerships, postings, applications, assessments, interviews, offers, internship outcomes.

## Central sources

| Path | Role |
|------|------|
| `src/app/dashboard/employer/` | Employer pages |
| `src/app/api/employer/` | 57 handlers |
| `src/lib/employer*.js`, `assessment*.js`, `jobPosting*.js`, `offer*.js` | Rules |

## Pages (confirmed 2026-12-23)

| Menu label | Folder | Main API |
|---|---|---|
| Dashboard | `overview/` | `/api/employer/dashboard`, `/api/employer/campuses` |
| Campus Partnerships | `select-campus/` | `/api/employer/campuses` |
| Placement Drives | `drives/` | `/api/employer/drives` |
| Internships | `internships/` | `/api/employer/jobs`, `/api/employer/jobs/visibility`, `/api/employer/projects` |
| Projects | `projects/` | same as Internships |
| Alumni Job Postings | `alumni/jobs` | `/api/employer/jobs` |
| Applications | `applications/` | `/api/employer/applications`, `/api/employer/applications/student-profile`, `/api/employer/applications/student-certifications` |
| Shortlisted / Unavailable (FCFS) | `fcfs-unavailable/` | `/api/employer/fcfs-unavailable` |
| Offers | `offers/` | `/api/employer/offers` |
| Offer Templates | `offer-templates/` | `/api/employer/offer-templates` |
| Hiring Results Dashboard | `hiring-assessment/` | `/api/employer/hiring-assessment-view` |
| Assessment Uploads | `assessment-uploads/` | `/api/employer/assessments` |
| Assessment Update Online | `assessment-update-online/` | `/api/employer/assessment-update-online` |
| Interview Scheduling | `interviews/` | `/api/employer/interviews`. Separate from the college screen. TPO slots are not listed here (Known Gaps PH-FN-14 to PH-FN-16). |
| Internship Progress Reviews / Supervisors / PPO | `internship-feedback/`, `internship-supervisors/`, `internship-ppo/` | matching employer APIs |
| Company Profile | `profile/` | `/api/employer/profile` |
| Marketplace | `marketplace/` | `/api/marketplace/*` |
| Sponsorships, Startup Seed Funding | `sponsorships/`, `startup-funding/` | employer APIs |
| Campus Guest Needs | `campus-guest-needs/` | `/api/employer/engagement-listings`. A **Location** on the college guest listing is requested and not built yet (Known Gaps PH-FN-13). |
| Student Mentorship Requests | `mentorship-requests/` | `/api/employer/mentorship-requests` |
| Clarifications, Discussions | `clarifications/`, `discussions/` | shared client. When an employer has no `users.tenant_id`, `/api/clarifications` uses that employer's first approved campus (local only, 2026-12-23). An employer can answer another company's clarification (Known Gaps PH-FN-19). |
| Email Templates | `communication-templates/` | `/api/employer/email-templates` |
| Events Calendar | `calendar/` | `/api/employer/calendar` |
| Campus Posting Limits | `settings/` | `/api/employer/posting-campus-constraints` |
| Assessment Map | `assessment-summary/` | `/api/employer/assessment-round-map` |

`offers-upload/` redirects to `offers/`. `jobs/` is the old alumni jobs path.

The student profile modal has a read-only **Certifications** tab. It loads only when that tab is opened, and only if `canEmployerAccessStudent` allows the student. On Vercel 2026-12-24.

The Overview **Contact** block shows preferred job titles, preferred locations and preferred work mode. Empty titles show as —, empty work mode as **No preference**. Location text is joined from the array, so `Washington, D.C.` stays one place. Willing to relocate is still hidden. On Vercel 2026-12-24.

Willingness to travel (2026-12-26, shared database; migration 128 applied) is also hidden in the employer modal. `GET /api/employer/applications/student-profile` deletes `willingToTravel` from the mapped profile after `profileFromDb`. `willingToRelocate` stays on that JSON, matching current employer behaviour.

Extended job preferences (2026-12-26, shared database; migration 129 applied): authorised employers see **Preferred job type** on the applicant modal. Empty shows **No preference**. Expected CTC uses the same D3 labels as the student read view, so a missing end is never ₹0. Access still requires `canEmployerAccessStudent`. Travel stays omitted from JSON.

## Posting gate

```mermaid
flowchart TD
  E[Employer creates posting] --> T{Approved tie-up with campus?}
  T -->|no| X[Refused]
  T -->|yes| V[job_posting_visibility pending]
  V --> C{College approves that campus}
  C -->|approved| S[Students of that college see it]
  C -->|rejected| H[Hidden for that college]
```

- Employers are cross-tenant. `employer_approvals` gates each campus.
- Publishing creates `job_posting_visibility` rows with `college_status = 'pending'`.
- Each college approves its own row (`jobPostingCollegeApproval.js`, `jobPostingVisibility.js`, `jobPostingPublishState.js`).
- Campus posting limits: `employerPostingCampusConstraints.js` (migration 085).

## Application status changes (2026-12-23)

| Employer action | Stored application status | Student sees |
|-----------------|---------------------------|--------------|
| Decline | `rejected` + decline marker | **Declined by the employer** |
| Reject | `rejected` | **Not qualified** |
| Withdraw | withdrawn + employer-withdraw marker | **Withdrawn by the employer**; student may apply again while the opening is open |
| Revoke offer | offer `revoked` | Confirmation is asked; linked selected application closes |

Hiring results: Applied, Not Applied, Shortlist, Reject, Select, Decline, Withdraw. Assessment upload is staged: parse → validate → stage → commit. Hiring results then sync application status.

## FCFS

When a college enables first-come-first-served, a student selected by one employer becomes unavailable to others (`campusFcfsSelection.js`, `internshipPlacementRules.js`). Westbridge showcase (2026-12-26): alias1 Applications → Internships lists both campus students on `ZZ-QA-SHOWCASE FCFS Competition Intern`. QA Test Co is the second approved Westbridge employer. After the campus/alumni correction, alias1 Unavailable (FCFS) is empty on all three tabs because Brightpath holds the valid claims. Cross-employer Unavailable is demonstrated from QA Test Co, without moving Brightpath claims: Internships Karthik (Brightpath Data Analyst Intern); Placement Meera (Graduate Software Engineer Drive) and Karthik (Plus4 Accepted Offer Drive); Alumni Jobs Arjun (Brightpath Senior Backend Engineer). QA Test Co sign-in still needs the owner password; the password was not changed. Assessment CSV upload now rejects alumni on internships and campus students on alumni jobs on Vercel after `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6` (Known Gaps PH-FN-23). Assessment CSVs: `work/2026-12-26-westbridge-showcase/csv/`. Guide: `work/2026-12-26-westbridge-showcase/README.md`.

## Offers

Offer status strings are normalised in `offerStatusNormalize.js`. `offers.is_latest` marks the current offer per student and company.

## Constraints

- Check the tie-up on every campus write.
- Do not let an employer see another college's unapproved visibility.
- Mail goes through `mailer.js`.

## Related domains

workflow-core, college, student.

## Inspect before modifying

The employer page, the matching `/api/employer/*` route, and the shared lib helper.
