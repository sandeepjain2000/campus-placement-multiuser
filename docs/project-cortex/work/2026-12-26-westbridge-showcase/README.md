# Westbridge showcase data — corrective layout 2026-12-26

Permanent synthetic showcase rows on the **shared Vercel/local database**. AWS was not changed. No mail was sent. No new accounts were created. Core accounts were not changed. alias6 was removed after its showcase records were moved onto the two existing Westbridge campus students.

Later the same day: existing **QA Test Co** (`cleandesk399@mail.bu.app`) was requested and approved for Westbridge so cross-employer FCFS Unavailable has rows. Assessment CSVs were written under `csv/` and applied as `employer_assessment_*` rows. `placementhubsupport@gmail.com` was not used.

Later the same day again: campus/alumni FCFS examples were corrected. Alumni Arjun is no longer Selected on a campus internship or drive. Campus students are no longer Shortlisted or Selected on a full-time alumni job. QA Test Co now posts `ZZ-QA-SHOWCASE QA Test Alumni Role` (`full_time`, batch 2022) and Arjun is Shortlisted there. Brightpath still holds the valid Select claims.

Later the same day again: plus4 profile Batch showed 2024 because `joining_academic_year` was left at the old intake value after graduation was moved to 2026. Shared database and seed now set that joining year to 2022, so Batch matches the 2026 cohort. Roll number IT2024049 was left unchanged.

**Vercel:** https://campus-placement-omega.vercel.app  
`/` opens sign-in. After sign-in, use the left menu labels below.

Seed: `scripts/seed_westbridge_showcase_2026.js` (idempotent).  
Rollback: `scripts/rollback_westbridge_showcase_2026.js` using `rollback-manifest.json` in this folder. Owner request only. Rollback does not recreate alias6. It also removes the QA Test Co Westbridge approval created by the seed, deletes the showcase assessment uploads, and restores the previous Data Analyst Intern assessment row.  
Sample CSVs: `csv/` in this folder.
Passwords are not stored here. Alias accounts use the owner-held alias password. On 2026-12-26 the `placementhubsupport+4@gmail.com` stored password was aligned to the owner Downloads password file so that account can sign in. The password value is not recorded here.

Westbridge currently has three enrolled students: Meera Iyer (alias2, campus, 2026), Karthik Iyer (`placementhubsupport+4`, campus, 2026, placed), and Arjun Shah (alias3, alumni, 2022).

## Account purposes

| Account | Role | Purpose |
|---|---|---|
| `alias2@placementhub.online` | Campus student, Meera Iyer, 2026, unverified, unplaced | Primary unrestricted student: browse, apply, drafts, Not interested, mixed tracker states, pending offers |
| `placementhubsupport+4@gmail.com` | Campus student, Karthik Iyer, 2026, verified, placed | Locked / FCFS / PPO / accepted-offer / placement-restriction student |
| `alias3@placementhub.online` | Alumni, Arjun Shah | Alumni jobs, alumni offers and interviews |
| `alias1@placementhub.online` | Employer, Brightpath Labs (Testing) | Listings, applications, FCFS competition, offers |
| `alias4@placementhub.online` | Westbridge college admin | Students, pending listing approval, queues |
| `alias5@placementhub.online` | Placement committee, Ananya Desai | Read-only college view |
| `cleandesk399@mail.bu.app` | Employer, QA Test Co | Second approved Westbridge employer for cross-employer FCFS. Password is not the alias password and was not changed. |

Do not select an internship on alias2. Do not accept alias2 pending offers if the pending-offer showcase must stay. Do not restore hidden rows unless you also want those examples back.

---

## alias2 — primary campus student

Sign in as `alias2@placementhub.online`. Land on `/dashboard/student`.

### Profile, CVs, documents, preferences

| Screen | Navigation | Samples | Action | Expected |
|---|---|---|---|---|
| My Profile | Profile & Documents → My Profile `/dashboard/student/profile` | Meera Iyer, CGPA 8.40, CSE, roll WB2022014, preferences Software Engineer / Data Analyst, hybrid / remote, Bengaluru / Hyderabad / Pune. Certifications include Google Analytics and AWS Cloud Practitioner | Open Preferences, Certifications, Skills, Education | Unverified banner is informational. Apply is still allowed. |
| My CVs | My CVs `/dashboard/student/my-cvs` | Default `Meera Iyer CV`; also `ZZ-QA-ERRORS`, `ZZ-QA-S4-DATA`, `ZZ-QA-TMP` | Open the default CV | Synthetic CVs retained. `ZZ-QA-TMP` file is still missing from storage. |
| Documents | Documents `/dashboard/student/documents` | Verified files plus `ZZ-QA-SHOWCASE unverified ID proof` | Open the list | Unverified document remains unverified. |

### Browse, search, filters, eligibility, Not interested

| Screen | Navigation | Samples | Action | Expected |
|---|---|---|---|---|
| Browse Internships | Opportunities → Browse Internships `/dashboard/student/internships` | 17 internships available. Unused: Backend Intern, Analytics Intern (draft). Applied: Applied Research Intern, Machine Learning Intern. Shortlisted: FCFS Competition Intern, Shortlisted QA Intern, Software Testing Intern, QA Test Campus Intern. In progress: In Progress Support Intern. Eligibility: High CGPA Intern (min 9.50), ECE Only Intern, Past Deadline Intern. Keep-list Software Testing Intern requires CGPA 8.50. | Search `Backend Intern`. Open Hidden opportunities (1). On Backend Intern click **Not interested**, then **Undo**. | Search hides other internships. Content Intern is hidden and can be **Restore**d. Undo returns Backend Intern to the open list. No FCFS lock banner. Apply is present on unused eligible rows. |
| Browse Drives | Browse Drives `/dashboard/student/drives` | Unused: Product Engineer Drive, Cloud Support Drive, QA Analyst Drive, Frontend Drive. Applied: Applied Support Drive, Showcase Applied Drive. Shortlisted: Shortlisted Interview Drive, QA Test Campus Drive. On hold: On Hold Review Drive. Hidden: Hide Sample Drive. | Search / filter by status. Open Hidden opportunities (1). | 20 drives match. Apply now is available on unused approved drives. |
| Browse Projects | Browse Projects `/dashboard/student/projects` | Unused: Library Search Project, Campus Energy Dashboard Project. Applied: Applied Mapping Project. On hold: On Hold Survey Project. Rejected: Rejected Analytics Project. Hidden: Alumni Directory Project. plus4’s Plus4 Hide Sample Project stays visible here. | Open an unused project. Confirm Hidden opportunities (1). | 7 projects available. Apply / Not interested on unused cards. |
| Browse Hackathons | Browse Hackathons `/dashboard/student/hackathons` | Unused: Open Civic, Open Design, Open Climate. Applied: Applied Campus Hackathon. Withdrawn: Withdrawn Robotics Hackathon. | Open an unused hackathon. | 7 hackathons available. |

Rejected visibility intern `ZZ-QA-SHOWCASE Rejected Visibility Intern` does not appear to students. Pending Approval Intern does not appear until alias4 approves it.

### Applications, drafts, interviews, offers

| Screen | Navigation | Samples | Action | Expected |
|---|---|---|---|---|
| Job Tracker | My Applications → Job Tracker `/dashboard/student/tracker` | Drafts: Analytics Intern, Draft Prep Drive, Showcase Draft Drive, Associate Data Analyst Drive. Mixed active / outcomes / withdrawn rows. | Open Incomplete drafts. | Resume / Discard on drafts. Withdrawn stays on My Applications. |
| My Internships | `/dashboard/student/applications/internships` | Applied Research, FCFS Competition, Machine Learning, Shortlisted QA, Software Testing, In Progress Support, QA Test Campus Intern | Filter by status | Applied, Shortlisted, In Progress. Competition Intern and QA Test Campus Intern are Shortlisted from the assessment CSVs. |
| My Interviews | `/dashboard/student/interviews` | Scheduled on Shortlisted Interview Drive. Completed on Graduate Software Engineer Drive and Showcase Pending Offer Drive. | Switch List / Calendar | Scheduled and Completed rows. |
| My Offers | `/dashboard/student/offers` | Pending: Graduate Software Engineer; Showcase Pending Offer Drive. Closed: declined, expired, revoked showcase drive offers. | Open the list only. Do not Accept if the pending showcase must stay. | Pending and closed statuses. Opening My Offers keeps closed-offer applications withdrawn. |
| Not processed | `/dashboard/student/internships/not-processed` | alias2 is not internship-locked | Open the page | Message that the student is not locked by an internship selection yet. |

Data Analyst Intern is no longer on alias2. The internship lock moved to plus4.

### Other student features

| Screen | Navigation | Samples | Expected |
|---|---|---|---|
| Mentor Connect | Career Services → Mentor Connect | Draft, rejected, closed showcase requests, plus earlier submitted/approved examples | More than one status |
| Clarifications | Clarifications | Showcase clarification threads | Published Q&A visible |
| Discussions | Discussions | Westbridge / Brightpath drive discussion | Thread present |
| Calendar | Calendar | Showcase calendar items | Events listed |
| Notifications | Bell | Unread: Browse unused listings, Deadline approaching, Offer reminder | Mix of read and unread |

Temporary reset: if a manual Apply or Not interested consumes an unused row, re-run `node scripts/seed_westbridge_showcase_2026.js`. Do not apply to every unused keep-list internship if later demos still need open rows.

---

## plus4 — secondary campus student

Use this account only for lock, FCFS, PPO, accepted offers, and placement restriction. Those states cannot coexist with unrestricted browsing on alias2.

Sign in as `placementhubsupport+4@gmail.com` with the owner Downloads password file. That file did not match the live hash earlier on 2026-12-26; the stored hash was then aligned to the file. The password value is not recorded here.

| Screen | Navigation | Samples | Action | Expected |
|---|---|---|---|---|
| My Profile | `/dashboard/student/profile` | Karthik Iyer, Software Engineering, IT, CGPA 8.25, Batch 2022, graduation 2026, verified, placed. Phone, tenth/twelfth, bio, preferences, certification, document completed. Existing roll number IT2024049 was left unchanged. Profile **Batch** is the joining / admission year. For this 4-year 2026 cohort that year is 2022, matching Meera. | Open profile | Westbridge campus student, not alumni. Batch 2022. Graduation year 2026. |
| My CVs | `/dashboard/student/my-cvs` | `Karthik Iyer CV` | Open CV | Browse/apply gate can pass. |
| Browse Internships | `/dashboard/student/internships` | One row: Data Analyst Intern, Selected. Competition intern application remains Shortlisted in My Internships, but the lock list shows the selected internship. | Open the page | Placement Complete banner, plus FCFS banner: selected for Brightpath — Data Analyst Intern. Campus rule allows 1 internship (FCFS). **1 internship available**. **Not processed (16)**. Other internships hidden. |
| Not processed | `/dashboard/student/internships/not-processed` | Unused and unapplied internships, including Backend Intern and Content Intern that alias2 can still open | Open the list | 16 not-processed internships. |
| PPO | Internship Outcomes → PPO `/dashboard/student/internship-ppo` | Data Analyst Intern, pending student response | Open PPO | Karthik notes, not Meera. Do not accept/decline if the showcase must stay. |
| Internship Progress Reviews | `/dashboard/student/internship-feedback` | Employer/student feedback, campus guide, company supervisor | Open reviews | Data Analyst Intern progress rows. |
| My Offers | `/dashboard/student/offers` | Accepted: Plus4 Accepted Offer Drive; Plus4 Second Accepted Drive. Pending: Data Analyst Intern internship offer. | Open offers | Two accepted drive offers plus pending internship offer. |
| Browse Drives | `/dashboard/student/drives` | Plus4 Shortlisted Interview Drive; two accepted-offer drives | Try Apply | **Placement Complete.** You have already accepted a placement offer and cannot apply to new jobs or drives. |
| Browse Projects | `/dashboard/student/projects` | Hidden: Plus4 Hide Sample Project. Alumni Directory Project remains visible because alias2 hid it, not plus4. | Open Hidden opportunities | Isolation: one student’s hide does not hide the listing for the other. |
| My Interviews | `/dashboard/student/interviews` | Scheduled on Plus4 Shortlisted Interview Drive. Completed on the two accepted-offer drives. | Open interviews | Scheduled and Completed. |

Manual path: Browse Internships → confirm only Data Analyst Intern → Not processed → My Offers → confirm accepted offers → Browse Drives → confirm Apply is blocked by placement complete.

---

## Shared FCFS competition and isolation

`ZZ-QA-SHOWCASE FCFS Competition Intern` has 1 vacancy. Both campus students are Shortlisted from the Brightpath competition CSV.

| Account | Navigation | Expected |
|---|---|---|
| alias1 | Candidate Pipeline → Applications `/dashboard/employer/applications?tab=internships` | Meera Iyer and Karthik Iyer both listed on FCFS Competition Intern. Karthik selected on Data Analyst Intern. |
| alias2 | Browse Internships | Still unlocked. Competition intern shows Shortlisted. Other unused internships remain open. |
| plus4 | Browse Internships | Locked by the selected Data Analyst Intern. Cannot apply further. |
| alias1 | Shortlisted / Unavailable (FCFS) `/dashboard/employer/fcfs-unavailable` after Campus: Westbridge Institute (Testing) | Internships (0), Alumni Jobs (0), Placement (0). Brightpath already holds the valid Westbridge claims, so no other employer appears here. A second campus student cannot be Selected without locking alias2 or taking Karthik’s Brightpath claim. |

Isolation checks: alias2 hide of Content Intern / Hide Sample Drive / Alumni Directory Project does not hide those rows for plus4. plus4 hide of Plus4 Hide Sample Project does not hide it for alias2.

---

## alias3 — alumni

Sign in as `alias3@placementhub.online`. Alumni home still uses the student dashboard with alumni jobs under `/dashboard/alumni/jobs`.

| Screen | Navigation | Samples | Action | Expected |
|---|---|---|---|---|
| Alumni Jobs | Alumni → Browse Alumni Jobs | Unused full-time includes Alumni Full Stack Engineer, Alumni Data Engineer, Alumni Product Analyst. Unused contract: Alumni Contract QA Lead, Alumni Contract UX Writer. Applied: Alumni Applied Platform Engineer. Shortlisted: Alumni Shortlisted SRE and QA Test Alumni Role. High CGPA: Alumni High CGPA Role (min 9.20). Hidden: Alumni Hide Sample Role. Keep-list: Software Engineer, Platform (shortlisted) and Senior Backend Engineer (selected). | Search / filter. Open Hidden opportunities (1). | Unused roles, applied/shortlisted statuses, eligibility block, Restore on the hidden role. Campus students are redirected away from this page. |
| My Offers | `/dashboard/student/offers` | Pending Software Engineer, Platform. Accepted Senior Backend Engineer. | Open offers | Alumni offer scope only. |
| My Interviews | `/dashboard/student/interviews` | Scheduled and Completed alumni interviews | Open interviews | Alumni interview rows. |
| My Profile | `/dashboard/student/profile` | Preferences Software Engineer / Platform Engineer; AWS certification | Open profile | Alumni 2022 profile. |

---

## alias1 — employer

Sign in as `alias1@placementhub.online`. Brightpath Labs (Testing) is approved only with Westbridge.

| Screen | Navigation | Samples | Action | Expected |
|---|---|---|---|---|
| Internships | Student Opportunities → Internships `/dashboard/employer/internships` | Keep-list internships plus `ZZ-QA-SHOWCASE` internships, including FCFS Competition Intern and Pending Approval Intern | Filter / open a listing | Showcase internships listed for Westbridge. |
| Projects | `/dashboard/employer/projects` | Showcase projects and hackathons | Open the list | Shared listings retained after alias6 removal. |
| Alumni Job Postings | `/dashboard/employer/jobs` | Showcase alumni full-time and contract jobs | Open the list | Alumni showcase jobs present. |
| Placement Drives | `/dashboard/employer/drives` | Approved, scheduled, completed, cancelled showcase drives. Associate Data Analyst Drive stays requested. | Filter by status | Mixed drive statuses. |
| Applications | `/dashboard/employer/applications` | Drives, Alumni Jobs, Internships, Projects tabs. Status pills: Applied, Shortlisted, In Progress, Selected, Rejected, On Hold. | Open Internships tab | Both campus students on the competition intern. |
| Offers | `/dashboard/employer/offers` | Pending, accepted, declined, expired, revoked examples across alias2 / plus4 / alias3 | Filter by status | Mixed offer statuses. |
| FCFS Unavailable | `/dashboard/employer/fcfs-unavailable` | Brightpath already holds the valid claims | Wait until Campus: Westbridge Institute (Testing) | Internships (0), Alumni Jobs (0), Placement (0). |
| Assessment Uploads (CSV) | `/dashboard/employer/assessment-uploads` | Brightpath internship CSVs: DAI Select for Karthik, competition Shortlist, testing intern Shortlist. Drive CSVs include Graduate Software Engineer Drive Select for Meera. | Open Internship and Drive tabs | Upload history lists the showcase CSV file names. |
| Hiring Results Dashboard | `/dashboard/employer/hiring-assessment` | Drive tab: Meera Select on Graduate Software Engineer Drive; Karthik Shortlist on Plus4 Shortlisted Interview Drive | Open Drive | Select and Shortlist rows. |
| Interviews | `/dashboard/employer/interviews` | Drive interviews that feed student My Interviews | Open the list | Scheduled / completed examples. |
| PPO / supervisors / feedback | Internship Outcomes menus | Data Analyst Intern PPO and progress for Karthik | Open the lists | Karthik, not Meera. |

Customer Success Intern stays pending college approval. PlacementHub Solutions stays a pending partnership request. QA Test Co is approved.

`csv/QATestCo_Westbridge_intern_fcfs_reject_sample.csv` is a sample only. It is not uploaded. A Select for Karthik on the QA Test intern would be rejected because Brightpath already confirmed him.

Cross-employer FCFS is demonstrated from **QA Test Co**, not by moving Brightpath claims. Live claim query 2026-12-26: a QA Test Co viewer sees Unavailable Internships Karthik (Brightpath Data Analyst Intern); Placement Meera (Graduate Software Engineer Drive) and Karthik (Plus4 Accepted Offer Drive); Alumni Jobs Arjun (Brightpath Senior Backend Engineer). Brightpath Unavailable stays 0/0/0. QA Test Co sign-in still needs the owner password; the password is not the alias password and was not changed. The sample reject CSV is the competing Select: QA Test Co cannot Select Karthik on the QA intern because Brightpath already confirmed him. Live QA CSV upload of that sample was not run because QA Test Co was not signed in.

---

## alias4 — college admin

Sign in as `alias4@placementhub.online`.

| Screen | Navigation | Samples | Action | Expected |
|---|---|---|---|---|
| Students | Students & Applications → Students `/dashboard/college/students` | 3 enrolled: Arjun Shah, Karthik Iyer, Meera Iyer | Search / filter job status | alias6 absent. Meera unverified. Karthik placed. Arjun alumni. |
| Internships | Programs & Drives → Internships `/dashboard/college/internships` | Pending Approval Intern; Customer Success Intern pending; Rejected Visibility Intern rejected | Filter by college status | Pending queue has the showcase intern. |
| Applications | `/dashboard/college/applications` | Drive and program applications from the three students | Filter by status | Mixed statuses. |
| Offers | `/dashboard/college/offers` | Pending, accepted, closed offers | Open the list | alias2 pending, plus4 accepted, alias3 mixed. |
| Employers | Employers & Partnerships → Employers `/dashboard/college/employers` | Brightpath Labs (Testing) Approved; QA Test Co Approved; PlacementHub Solutions Pending | Open the list | 3 tie-up records, 1 awaiting approval. |
| Employer Partnership Requests | `/dashboard/college/employers/requests` | PlacementHub Solutions pending | Open requests | Pending request remains. QA Test Co is no longer pending. |
| Hiring Assessments | Evaluation & Selection → Hiring Assessments `/dashboard/college/hiring-assessment` | Showcase CSV batches remain. Newest QA Test Co rows are Shortlist only: Meera on the campus intern and drive, Arjun on the alumni role. Select examples stay on Brightpath Data Analyst Intern (Karthik), Graduate Software Engineer Drive (Meera), and Senior Backend Engineer (Arjun). | Open the page | Select and Shortlist rows. |
| Placement Drives | `/dashboard/college/drives` | Approved showcase drives; Associate Data Analyst Drive requested | Filter by status | Mixed drive statuses. |
| Interviews | `/dashboard/college/interviews` | Shortlisted drive interviews | Open the list | Interview rows present. |

Do not approve Pending Approval Intern unless the demo needs that listing to appear for students. Approving it is a temporary state change; re-run the seed to restore pending.

---

## alias5 — placement committee

Sign in as `alias5@placementhub.online`.

| Screen | Navigation | Samples | Action | Expected |
|---|---|---|---|---|
| Students | Student data (read-only) → Students `/dashboard/college/students` | Same 3 Westbridge students | Open a student | Read-only banner. No Add Student. |
| Applications | `/dashboard/college/applications` | College application list | Open the list | Read-only applications. |

---

## Unused rows left on purpose

After applications, drafts and exclusions, alias2 still has unused approved showcase internships, projects, hackathons and drives so later tests can apply or hide without consuming every keep-list row. Seed counts after the last run: unused internships 4, unused projects 4, unused hackathons 3, unused alumni jobs 6, unused approved drives for alias2 8.

## Temporary test-state resets

| If this happens | Reset |
|---|---|
| Manual Apply / Not interested / Restore consumes a showcase example | `node scripts/seed_westbridge_showcase_2026.js` |
| alias2 pending offer accepted or declined | Re-run the seed |
| plus4 PPO or pending internship offer answered | Re-run the seed |
| Pending Approval Intern approved or rejected | Re-run the seed |
| Owner wants the showcase removed | Owner-only `node scripts/rollback_westbridge_showcase_2026.js` |

## Features that still lack sufficient test data

- Super Admin screens are not part of this campus showcase.
- QA Test Co sign-in: the live password is not the alias password. The password was not changed. Use that account for the cross-employer Unavailable (FCFS) screen once the owner supplies the password. College and Brightpath screens already show the approved partnership and assessment CSVs.
- PH-FN-23 is on Vercel after `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6`. Alumni Shortlist on Backend Intern and campus Shortlist on Alumni Full Stack Engineer returned 422. Probe review sessions were deleted afterwards.

## Do not

- Create another campus student.
- Recreate alias6.
- Delete keep-list internships or alias2 CVs.
- Change the plus4 password.
- Send apply, offer, interview or welcome mail as part of a showcase check.
- Re-run rollback unless the owner asks to remove this showcase.
