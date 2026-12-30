# Placement Hub — Known Gaps

App: `campus-placement-multiuser` (Placement Hub). Not InternSafar.

Status of this file: **Project Cortex, project health.** This is the dated backlog. The rest of the Cortex is `docs/project-cortex/`.

Each entry is dated with the day it was found. Status values: `OPEN`, `FIXED <date>`, `DECIDED-NOT-NOW`.

**Naming rule for this file:** steps use the names a user sees on screen (menu items, page headings, tabs, card titles, column headers, button text). Icon-only buttons are described by their icon plus the tooltip shown on hover, if any. The web address is given only as a fallback. Code file names appear only in the "Where in code" notes for developers.

---

## 2026-10-10 — UI audit (report only, nothing fixed below unless marked)

**Scope checked:** 135 dashboard/public pages across every role at laptop width (1280 px), plus college admin, student and public pages at phone width (390 px). Automated layout checks in the browser, with screenshots for the items marked *confirmed*.

**Not covered:** detail pages opened from a row (they need an ID in the address), dialogs and menus once opened, dark mode, employer and Super Admin pages at phone width.

### How to sign in and move around

1. Run Placement Hub (`npm run dev` in `campus-placement-multiuser`). On 2026-10-10 it ran on port 3001 because InternSafar was on 3000.
2. Open the login page (`http://localhost:3001/login`), click **Demo accounts**, click **Use →** on the role below, then **Sign In**.
3. **College admin, Employer, Student:** after sign-in you land on **Home**, which shows one card per menu group (for example **Evaluation & Selection**). Click the item inside the card. The left sidebar then shows that group's items. Click **Home** at the top of the sidebar to pick another group.
4. **Super Admin:** the left sidebar lists every group and item at once.
5. **Phone width:** in Chrome press F12, turn on the device toolbar and pick a 390 px wide phone.

| Role | Demo account to pick |
|---|---|
| College admin | Admin (IITM) — Rajesh Kumar |
| Employer | TechCorp Solutions — Anita Desai |
| Super Admin | Super Admin |
| Student | Arjun Verma |

### 2026-12-30 — Lists that hide rows

**PH-FN-35 — FIXED 2026-12-30 on AWS and locally (not on GitHub or Vercel) — Super Admin — Manage Colleges showed only the newest 50 colleges**
- **Colleges** loaded the 50 newest colleges and had no next page. Search, Status, Sort and Export CSV covered only those 50, and the count read "50 of 50". On AWS 16 of 66 colleges were hidden, including 10 of 11 active ones, and they looked deleted. Search also ignored email addresses.
- Now every college is reachable through pages, and search also matches email and contact name. Vercel has 29 colleges, so it is not affected yet.
- *Where in code:* `src/app/api/admin/colleges/route.js`, `src/app/dashboard/admin/colleges/page.js`.

**PH-FN-36 — OPEN — Super Admin and other roles — other lists still stop at a fixed number of rows**
- **Employers** has the same fault Manage Colleges had: only 50 employers load. AWS had 3 and Vercel 33 on 2026-12-30. **Fixed locally only on 2026-12-30** (`../2026-12-30-employers-pagination/`); still present on AWS, Vercel and GitHub.
- **Archived students** stops at 500 and reports that as the total. **Placement listings** stops at 1,000 per source. Marketplace orders stop at 300.
- **Email logs** and **Error logs** load 200 rows with no next page. Their search does run on the server. AWS already had more than 200 email log rows.
- **Feedback inbox** pages correctly, but search, filter and sort cover only the 10 rows on the current page.
- Several college and employer lists have fixed caps of 1,000–2,000 rows, for example college applications. They were not reviewed one by one.
- *Where in code:* `src/app/api/admin/{employers,archived-students,placement-listings,marketplace/orders,email-logs,error-logs}/route.js`, `src/app/dashboard/admin/feedback/page.js`, `src/app/api/college/applications/route.js`. Fix with the standard in `domains/ui-ux.md`.

**PH-FN-37 — OPEN 2026-12-30 — Super Admin — 17 employer logins on Vercel have no company profile**
- These May–June 2026 logins do not appear on **Employers**. 11 are still active and can sign in without a profile, and all 17 emails stay taken. AWS has none.
- The test cleanup script deletes company profiles but leaves their logins behind, because it looks for leftover logins before deleting. Running it again would also delete every employer added since 19 June.
- *Where in code:* `scripts/delete_test_employers.py`. Details: `../2026-12-30-employers-pagination/README.md`.

### 2026-12-30 — Email retry queue

**PH-OPS-09 — OPEN 2026-12-30 — Platform — limits of the email retry queue**
- A queued verification link still expires 48 hours after it was issued. If the backlog lasts longer, the email is dropped as expired and a Super Admin must resend it.
- On Vercel the scheduled run is once a day. Other retries wait for API traffic. AWS uses a 5-minute crontab.
- Forgot password gives the same reply whether or not the email was queued, so the user is not told about the delay.
- Emails whose callers keep their own records (Bulk College Registration, manual shares, interview slots and others listed in `src/lib/mailQueue/policy.js`) are not queued.
- *Where in code:* `src/lib/mailQueue/`.

### 2026-12-30 — AWS bulk registration planning

**PH-OPS-07 — PARTLY FIXED 2026-12-30 (Vercel, GitHub and AWS) — Platform — the daily email limit on AWS skipped verification emails**
- **Update 2026-12-30:** new emails blocked by the limit are queued and sent later (`src/lib/mailQueue/`). Sign-up, resend, approval and college creation now say when an email is queued. Still open: the limit is 30 a day, and the 33 verification emails missed on 2026-12-29 were reported but not resent (`work/2026-12-30-email-retry-queue/Reconciliation Report.md`). The notes below describe the earlier behaviour.
- `SMTP_DAILY_SEND_LIMIT` is unset on AWS, so the app sends at most 30 emails a day. On 2026-12-29 it sent 30 and skipped 99. Of 54 unverified college registrations, 33 never received a verification email.
- Each public sign-up sends 3 emails and each approval 2. **Bulk College Registration** keeps 10 in reserve, leaving at most 20 a day.
- **Owner, 2026-12-30:** keep 30 for now. The owner's team handles **Resend verification email** in **Onboard colleges & employers**. Do not mark accounts verified.
- The default of 30 dates from the first commit (2026-07-10) and was chosen for Gmail. Public sign-up also reports a skipped verification email as sent, because `src/app/api/auth/register/route.js` ignores the mail result.
- **Resend verification email** has the same problem (found 2026-12-30, on AWS and Vercel): `src/app/api/admin/pending-registrations/route.js` replaces the token, ignores the skipped result and reports success. Approval and enrollment-key emails are also skipped without telling the Super Admin. While the limit is 30, resend the 33 emails in small daily groups.
- *Where in code:* `src/lib/mailDailyLimit.js`. Plan: `work/2026-12-30-aws-bulk-registration-only/`.

**PH-OPS-08 — FIXED 2026-12-30 — Platform — saved AWS backup table list is out of date**
- **Update 2026-12-30:** `~/ph-db/ph-tables.txt` now lists all 94 Placement Hub tables, including 130–133.
- `~/ph-db/ph-tables.txt` was regenerated with 88 tables for `~/ph-db/ph_backup_20261230-0815.dump`; AWS has had 91 since migrations 130–132. RDS automated backups were not checked.
- **Fix at the next push:** regenerate the list every time a dump is taken.
- *Where in code:* workspace `aws deploy/push-ph-2026-11-02-part-d.sh` reuses the saved list.

**PH-SEC-09 — FIXED 2026-12-30 on AWS — Platform — the public `/register` page shows the shared demo password**
- Before the fix the live AWS `/register` page printed the demo password in its note for students, although demo logins are hidden on AWS. The same value is the hardcoded starting password for students a college adds and the demo password from PH-SEC-03.
- Current code removes only that text. Removing it does not change the password itself; that needs the full catch-up with a new `SANDBOX_DEFAULT_PASSWORD` and the deferred rotation.
- *Where in code:* `src/app/register/page.js` and `src/lib/sandboxCredentials.js` in the AWS pack. Removed on AWS with `20261230-bulk-registration`. The owner kept the starting password for now.

**PH-FN-31 — FIXED 2026-12-30 on AWS and locally (not on GitHub or Vercel) — College admin — a failed student import row can leave a half-created account**
- If a new student's Photo URL cannot be saved, the account is kept without a profile and a welcome email is sent. The student is missing from the college list and a retry says the email is taken. A database error on one row, such as an over-long value, also cancels the whole file (true of the old import too). Found on a local copy. AWS had no such accounts.
- **Fix** in `work/2026-12-30-aws-bulk-registration-only/`, section 6 (F1): a savepoint per row.
- *Where in code:* `src/app/api/college/students/bulk-upload/route.js`.

**PH-FN-32 — FIXED 2026-12-30 on AWS and locally (not on GitHub or Vercel) — College admin — exported students without a semester cannot be re-imported**
- When neither the student nor the college has a semester, the export writes "—" and the import refuses it. If the college has a current semester, re-importing saves that number on the student.
- **Fix** in `work/2026-12-30-aws-bulk-registration-only/`, section 6 (F2): export a blank cell.
- *Where in code:* `studentToCsvRow` in `src/lib/collegeStudentsCsv.js`.

**PH-FN-33 — FIXED 2026-12-30 on AWS and locally (not on GitHub or Vercel) — College admin — Skills value "None" is saved as a skill**
- The old import asked for `None` when there were no skills. The new one stores it and replaces existing skills. All 7 rows of the K.R. College file use it.
- **Fix** in `work/2026-12-30-aws-bulk-registration-only/`, section 6 (F3): treat `None` as blank.
- *Where in code:* `parseStudentRow` in `src/lib/collegeStudentsCsv.js`.

**PH-FN-34 — FIXED 2026-12-30 on AWS — Student — My Profile cannot be saved without an expected salary**
- The AWS code shows a missing salary as 0 and then refuses 0 with "Minimum expected salary must be greater than 0." Imported students start without one. Found by running the AWS validation code; not tried in a browser on AWS.
- **Fix** in `work/2026-12-30-aws-bulk-registration-only/`, section 6 (F4): treat 0 as blank.
- *Where in code:* `src/lib/apiInputValidation.js` and `src/lib/studentProfileDbMap.js` in the AWS pack.

### 2026-12-24 — Job Search Preferences

**PH-FN-22 — FIXED ON SHARED DB AND VERCEL 2026-12-24 — Student — preferred job titles and work modes**
- Migration 126 added `preferred_job_titles` and `preferred_work_modes` on the shared database. Vercel deploy `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF` includes the profile and college editors. Existing 14 profiles were left blank. AWS still lacks the columns.
- Migration 127 (`student_opportunity_exclusions`) applied on the shared database 2026-12-26 and shipped to Vercel. AWS still lacks the table and the Not interested code.
- A normal app rollback must leave the new columns and existing location arrays, including values that contain commas.
- *Where in code:* `src/app/api/student/profile/route.js`, `src/app/api/college/students/[id]/route.js`.

### 2026-12-26 — Extended job preferences

**PH-FN-24 — FIXED ON SHARED DB 2026-12-26 — Student — preferred job types cannot persist until migration 129**
- Migration 129 added nullable `preferred_job_types` on the shared database 2026-12-26. Existing 14 profiles stayed `NULL`. Migration 128 added nullable `willing_to_travel` the same day; existing rows stayed `NULL`. Local alias2 save of Full-time / Internship / Contract and travel Yes returned 200 and persisted; values were restored afterwards.
- Isolated real Postgres was not available (`PH_ISOLATED_TEST_DATABASE_URL` unset; local 5432 closed). The four 128/129 combinations used mocked `hasColumn` fixtures.
- AWS still lacks 128 and 129.
- *Where in code:* `db/migrations/128_student_willing_to_travel.sql`, `db/migrations/129_student_preferred_job_types.sql`, `src/app/api/student/profile/route.js`.

**PH-FN-25 — FIXED ON SHARED DB 2026-12-29 — Student — alias2 internships gated because Branch is blank**
- On 2026-12-26 alias2 `student_profiles.branch` was `NULL` while `department` stayed `Computer Science`. Internships API reported `canBrowseListings: false` and `profileMissingLabels: ["Branch"]`. Not restored then: no evidence this feature wiped Branch.
- On 2026-12-29, at the owner's request for Vercel testing, shared database `student_profiles.branch` for alias2 was set to `Computer Science and Engineering`, matching Arjun Shah on the same campus and department. Department stayed `Computer Science`. Roll, phone, CGPA and the default CV `Meera Iyer CV` were already present. Local and Vercel share this database. AWS was not changed.
- *Where in code:* student browse gate on `sp.branch`.

### 2026-12-29 — Saved application drafts review

**PH-FN-26 — FIXED ON VERCEL AND GITHUB 2026-12-29 — Student — Apply again keeps the old CV**
- After an employer withdrew an internship, project, hackathon or alumni application, **Apply again** with a different CV kept the earlier CV. Drives were not affected. Applications already reopened are not rewritten.
- *Where in code:* `src/app/api/student/program-applications/route.js`.

**PH-FN-27 — FIXED ON VERCEL AND GITHUB 2026-12-29 — Student — Job Tracker fails when assessment data is missing**
- On a database without the assessment tables, **My Applications → Job Tracker** failed to load. A missing assessment column silently hid every draft on **Incomplete**. The shared database has these objects.
- *Where in code:* `loadDraftRows` in `src/lib/studentJobTrackerData.js`.

### 2026-12-29 — BIZATHON monitoring

**PH-FN-30 — DECIDED-NOT-NOW — Super Admin — BIZATHON monitoring not yet checked end to end**
- Closed 2026-12-29 because the owner superseded the external automation approach. The **BIZATHON Automation** screen was removed, including from Vercel with `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D`.
- *Where in code:* removed. History in workspace `_archive-root-clutter/bizathon-onboarding-automation/` and `.kiro/specs/bizathon-automation-monitoring/`.

### 2026-12-29 — Skill Insights

**PH-FN-28 — DECIDED-NOT-NOW — Student and college admin — emerging skills analytics**
- **Skill Insights** and the college **Skill Demand** page do not show which skills are rising. Too little reliable history exists. Reopen only after a new data check and owner approval.
- *Where in code:* nothing built. Method in workspace `.kiro/specs/popular-skills-insights/requirements.md` §4.6.

**PH-FN-29 — OPEN — Student and college admin — Skill Insights limits not yet tested on real data**
- The minimums (10 postings, 2 employers, 10 students with recorded skills) and the training-priority rules are uncalibrated. Campuses with few postings will often see **Not enough postings yet**.
- Coverage and priorities were checked with synthetic fixtures only, because Westbridge has two current students. Reposted openings without a link count twice.
- Branch filtering does nothing for students without an academic eligibility group (none of the Westbridge students has one). The screen says so; widening branch matching is separate eligibility work.
- *Where in code:* `src/lib/skillInsights/config.js`.

**PH-UI-36 — OPEN — College admin — Export CSV missing on Reports at phone width**
- The five Reports exports cannot be reached on a phone: Reports passes the button to the mobile header, which ignores it. The separate **Skill Demand** page keeps its export in the page header, so it works on phones. Other mobile pages that pass an action may be affected.
- *Where in code:* `src/components/mobile/MobileHeader.jsx`, `src/components/college/CollegeReportsView.jsx`.

**PH-SEC-08 — OPEN — Placement committee — admin-only pages open by direct address**
- A committee user who types the address of an admin-only page such as **Reports** or **Skill Demand** gets the page shell. The menu hides these pages and the APIs refuse the data (401), so no figures are shown. The first allowed prefix covers the whole college area. Found 2026-12-29; left unchanged.
- *Where in code:* `isPlacementCommitteePathAllowed` in `src/lib/collegeAccess.js`.

### 2026-12-26 — Assessment CSV upload eligibility

**PH-FN-23 — FIXED ON VERCEL 2026-12-26 — Employer — Assessment CSV upload accepts students the portal would not let apply**
- Student apply already blocks alumni from internships, projects, hackathons and drives, and blocks campus students from alumni full-time / contract jobs.
- CSV validate and commit, online save, starter/export lists now reject or hide those account-type mismatches, and they also reject a posting graduation-batch mismatch. Export lists now load `is_alumni`.
- Confirmed earlier on Vercel 2026-12-26 while signed in as Brightpath: a Shortlist CSV for alumni Arjun Shah on `ZZ-QA-SHOWCASE Backend Intern` returned 201, and a Shortlist CSV for campus student Meera Iyer on `ZZ-QA-SHOWCASE Alumni Full Stack Engineer` returned 201. Both probe uploads were deleted afterwards.
- Local 2026-12-26 after the fix: the same two Shortlist probes returned 422 and created review sessions only; those sessions were deleted afterwards. Jest: `src/lib/__tests__/assessmentUploadEligibility.test.js`. Vercel deploy `dpl_8iFXKnTrtM1hEDjtjkMfvhNTfcU6` the same day: Arjun Shortlist on Backend Intern and Meera Shortlist on Alumni Full Stack Engineer both returned 422. Probe review sessions were deleted afterwards. AWS unchanged.
- *Where in code:* `src/lib/assessmentUploadEligibility.js`, `src/lib/assessmentUploadValidate.js`, `src/lib/assessmentUploadCommit.js`, `src/lib/assessmentExportEligibility.js`, `src/lib/assessmentUpdateOnline.js`, `src/app/api/student/program-applications/route.js`, `src/app/api/student/applications/route.js`.

### 2026-12-24 — College onboarding Super Admin message

**PH-UI-35 — FIXED LOCALLY 2026-12-24 — Super Admin — Users save hides the setup-pending activation refusal**
- On **Users**, editing a college that has not set its password and turning **Account active** on is refused. The account stays **Inactive**.
- The API returns “This college has not set its password yet, so it cannot be activated. Use Resend in Pending registrations.” The API wrapper then appends a support reference, for example `[Ref: 49129BF2]`.
- The Users form now shows that refusal. Previously it showed the generic “We could not save user changes. Please try again.” because the known-message check required an exact match.
- Found during isolated Phase 4 testing on 2026-12-24. Not an activation bypass. On Vercel after `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`. Kept when the external automation was removed on 2026-12-29. AWS not deployed.
- *Where in code:* `src/lib/adminUserForm.js` (`friendlyAdminUserError`), `src/app/dashboard/admin/users/page.js`, `src/app/api/admin/users/[id]/route.js`.

### 2026-12-23 — Application outcomes, alumni access and AI notices

**PH-FN-06 — FIXED ON VERCEL AND GITHUB 2026-12-23 — Student — employer Decline looked like Not qualified, and employer Withdraw blocked reapplying**
- Employer **Decline** is still stored as application status `rejected`. The student now sees **Declined by the employer** when the latest hiring result is Decline or the decline marker is in the notes. **Reject** stays **Not qualified**.
- Employer **Withdraw** is marked in the application notes. The student sees **Withdrawn by the employer** and can **Apply again** while the opening is open. A student withdrawal stays final.
- The student gets an in-app alert for Decline and Withdraw. No email is sent.
- *Where in code:* `src/lib/applicationOutcome.js`, `src/lib/applicationOutcomeSync.js`, `src/lib/syncApplicationFromHiringResult.js`, `src/lib/employerApplicationStatusUpdate.js`.

**PH-FN-07 — FIXED ON VERCEL AND GITHUB 2026-12-23 — Student — declining or expiring an offer left the application selected**
- A declined, expired or revoked offer now closes a linked selected application. The student sees **Offer declined**, **Offer expired** or **Offer revoked**. Reopening the offer restores **Selected** when this closure is what closed the application.
- Student, employer and college offer and application reads reconcile stale closures. The student and, for decline or expiry, the employer get an in-app alert.
- *Where in code:* `src/lib/applicationOutcomeSync.js`, called from `src/lib/offersLatestFlag.js` and the offer and application list routes.

**PH-FN-08 — FIXED ON VERCEL AND GITHUB 2026-12-23 — Alumni — offers, interviews, PPO and mentorship had no alumni check**
- Alumni **My Offers** and **My Interviews** show alumni-job records only. Campus PPO, mentorship, internship feedback, clarifications, drive applications and campus project attachments are refused for alumni.
- Alumni **Placement Calendar** and **Reminders** load alumni-job deadlines.
- *Where in code:* `src/app/api/student/offers/route.js`, `src/app/api/student/interviews/route.js`, `src/app/api/student/calendar/route.js`, `src/app/api/student/dashboard/route.js`, `src/middleware.js`.

**PH-FN-09 — FIXED ON VERCEL AND GITHUB 2026-12-23 — Student — drives and opportunities left out the eligibility group**
- `currentStudent` on drives and opportunities now includes `eligibilityGroupCode` and `eligibilityGroupName`, so the browser eligibility check uses the same group-limited branch rules as the server.

**PH-FN-10 — FIXED ON VERCEL AND GITHUB 2026-12-23 — Student — program withdrawal notes stored a literal backslash-n**
- New program withdrawals store a real line break before **Withdrawal Reason:**. Existing literal backslash-n notes are shown as a line break.

### 2026-12-23 — Certifications Entry analysis

**PH-FN-11 — OPEN — College — re-adding an existing student replaces `aux_profile`**
- `POST /api/college/students` calls `upsertCollegeStudentProfileRow` without `existingAux`. `upsertCollegeStudentProfileRow` then writes `aux_profile = EXCLUDED.aux_profile`, so internships and other student-entered `aux_profile` content can be lost.
- *Where in code:* `src/app/api/college/students/route.js`, `src/lib/collegeStudentProfileWrite.js`.
- Out of scope for Certifications Entry.

**PH-FN-12 — OPEN — College — student profile view does not show internships stored in `aux_profile.internships`**
- `mapCollegeStudentRow` reads `aux.workExperience` only.
- *Where in code:* `src/lib/collegeStudentMapper.js`.
- Out of scope for Certifications Entry.

### 2026-12-23 — Guest Faculty & Lectures scope

**PH-FN-13 — OPEN — College — Add guest engagement needs a Location field**
- Scope point only. Not implemented. No application code or schema has changed.
- **Add guest engagement** currently asks for **Type**, **Title**, **Summary**, **Requirements / expertise needed**, **Preferred timing** and **Publish immediately**. There is no **Location** field.
- The listing is stored in `campus_engagement_listings` (`kind`, `title`, `summary`, `requirements`, `time_hint`, `status`). There is no location column.
- When this is built, **Location** should be saved with the listing and shown wherever the listing is shown:
  - **Add guest engagement** — a **Location** input, next to **Preferred timing**.
  - College **Guest faculty & lectures** list, phone cards and **Export CSV**.
  - Employer **Campus Guest Needs**, including the listing detail that already shows **Timing:**.
  - The guest confirmation email draft, which already includes timing.
- Needs a new nullable column on `campus_engagement_listings` and the college and employer engagement-listing APIs. Existing listings can stay blank; no backfill is required if the field is optional.
- **Needs project-owner confirmation:** whether **Location** is optional or required, and whether it is free text (for example a room, building, or online) or a choice from the college's facilities.
- *Where in code:* `src/app/dashboard/college/guest-engagements/add/page.js`, `src/app/dashboard/college/guest-engagements/dt_GuestEngagements.jsx`, `src/app/dashboard/college/guest-engagements/mb_GuestEngagements.jsx`, `src/app/api/college/engagement-listings/route.js`, `src/app/api/college/engagement-listings/[id]/route.js`, `src/app/api/employer/engagement-listings/route.js`, `src/app/dashboard/employer/campus-guest-needs/page.js`, `src/app/api/employer/engagement-listings/[id]/confirmation-draft/route.js`, `src/lib/campusGuestConfirmation.js`. The table comes from `db/migrations/009_registration_shard_bindings_engagements.sql`.

### 2026-12-23 — Cross-role visibility review (report only, nothing fixed)

**PH-FN-14 — OPEN — College — employer interview slots lose the employer's details on college Interview Scheduling**
- **Go to:** college **Interview Scheduling** → **Upcoming Slots**.
- **You see:** a slot an employer created on employer **Interview Scheduling** appears in the college list, but **Company & Round** shows the college name and round (for example "Indian Institute of Technology, Madras • QA Round 1") instead of the employer's company. The round line, the time, **Host** and the panel are blank. **Owner** shows **TPO**, and the slot is counted under **Scheduled by TPO** instead of **Scheduled by Company**.
- **Cause:** the employer copy is written to `college_calendar` (`event_type = 'interview_slot'`) as plain text, with the title set to `campus • round`. The college reader expects JSON and falls back to `createdBy: 'TPO'` when the description is not JSON. The employer plan itself still holds the company, opening, time, mode, panel and assigned count.
- Existing employer copies in the shared database are in this plain-text format, so a fix needs to read the existing plain-text copies as well as write new ones in the college format.
- *Where in code:* `src/lib/employerInterviewCalendarSync.js`, `src/app/api/employer/interviews/route.js`, `src/lib/collegeInterviewSlot.js`, `src/app/api/college/interviews/route.js`, `src/app/dashboard/college/interviews/dt_Interviews.jsx`.

**PH-FN-15 — OPEN — Employer — TPO interview slots never reach employer Interview Scheduling**
- Employer **Interview Scheduling** lists only that employer's own plans from `tenants.settings.employerInterviewPlans`. A slot the college creates on college **Interview Scheduling** is stored only in `college_calendar`, so the employer never sees it, even when the college marks **Scheduled by** as **Scheduled by Company**.
- **Needs project-owner confirmation:** whether TPO-created slots should be visible to the matching employer.
- *Where in code:* `src/app/api/employer/interviews/route.js`, `src/app/api/college/interviews/route.js`.

**PH-FN-16 — OPEN — College and employer — interview slot edits and deletes do not stay in sync**
- If the college edits an employer slot, the college rewrites the calendar copy as JSON and does not update the employer's plan. The rewrite also removes the `Plan: ei-…` marker, so later employer edits or deletes no longer find the college copy.
- If the college deletes an employer slot, the employer's plan remains.
- *Where in code:* `src/app/api/college/interviews/[id]/route.js`, `src/app/api/employer/interviews/[id]/route.js`, `src/lib/employerInterviewCalendarSync.js`.

**PH-FN-17 — OPEN — College — Clarifications has no way to publish official batches**
- The college **Clarifications** header says "To publish official batches, use your placement tools", but the college page is browse and export only. `POST /api/clarifications` and `PATCH /api/clarifications` accept `college_admin`, but no college screen calls them.

**PH-FN-18 — OPEN — Student — Clarifications cannot start a new company thread, and the question author label can be wrong**
- **Ask a question** appears only inside a company card that already exists. If a company has no thread yet, a student cannot ask about that company from **Clarifications**.
- Every question in a company card shows the `posted_by` of that company's newest batch, so a student follow-up can be labelled **Placement Office**.
- *Where in code:* `src/app/dashboard/student/clarifications/page.js`, `src/app/api/clarifications/route.js` (`loadPayload`).

**PH-FN-19 — OPEN — Employer — an employer can answer another company's clarification**
- Employer **Clarifications** filters to one company only when the email or campus name contains `infosys` or `techcorp`. Otherwise it shows every company's threads. `PATCH /api/clarifications` checks that the employer has an active tie-up with the campus, but not that the batch belongs to that employer's company.
- *Where in code:* `src/components/employer/EmployerClarificationsDiscussionsClient.jsx`, `src/app/api/clarifications/route.js`.

**PH-FN-20 — OPEN — College — Student mentorship requests exposes student drafts**
- The college **Student mentorship requests** filter includes **Draft**, and `GET /api/college/mentorship-requests` returns draft requests. The college can see a request the student has not submitted.
- *Where in code:* `src/app/dashboard/college/mentorship-requests/page.js`, `src/app/api/college/mentorship-requests/route.js`.

**PH-FN-21 — OPEN — College — a room booking blocks drive approval for the whole day**
- A booking on college **Infrastructure** is saved in `college_calendar` with `is_blocking = true`. Approving a placement drive on that date is refused with "This drive clashes with college academic calendar.", even if the drive would use a different room.
- Room bookings and campus resources stay on the college side. Students and employers do not see them.
- *Where in code:* `src/app/api/college/infrastructure/route.js`, `src/lib/calendarClashDetection.js`, `src/app/api/college/drives/route.js`.

### 2026-12-23 — Kiro review findings 9–16 (reviewed)

**PH-OPS-06 — FIXED LOCALLY 2026-12-23 (not deployed) — Platform — semester-rollover cron accepted requests without a secret outside production**
- `/api/cron/semester-rollover` now refuses every request when `CRON_SECRET` and `SEMESTER_ROLLOVER_CRON_SECRET` are unset, in every environment. The token check uses a constant-time comparison.

**PH-REPO-01 — FIXED LOCALLY 2026-12-23 (not deployed) — Repository — stray files that would ship**
- `qa/artifacts/`, `skill-suggestions-inline.cjs` and `PlacementHub_AI_Feature_Comparison_P1_P2.xlsx` are ignored by git and Vercel. `qa2/test_cases.json.bak` is untracked. Python cache files were already staged for removal. The files stay on disk.

**Kiro findings 11, 12, 13, 15 and 16 — REVIEWED 2026-12-23, not issues**
- **11:** `PUT /api/student/profile` keeps stored values for fields that were not sent. CGPA, batch year and graduation year stay college-controlled.
- **12:** An empty demo password when `NEXT_PUBLIC_DEMO_LOGIN_PASSWORD` is unset is intentional.
- **13:** The `sidebar-*` names in `dashboard/layout.js` are the current sidebar color tokens.
- **15:** The shared starting password for college-added students is the existing college flow.
- **16:** Data Tester creation does not send mail, and mail to `@placementhub.test` is rewritten to a safe inbox.

### 2026-12-23 — Kiro review fixes (local working tree, not deployed)

**PH-SEC-06 — FIXED LOCALLY 2026-12-23 (not deployed) — Platform — migration 062 reset every password**
- `db/migrations/062_reset_all_passwords_admin123.sql` is now a no-op. The `db:reset-passwords` npm script was removed. Demo seed files were left as they are.

**PH-SEC-07 — FIXED LOCALLY 2026-12-23 (not deployed) — Every role — Help Chat had no length limit or rate limit**
- `/api/help/ask` stays public. Questions are limited to 500 characters. Signed-in users are limited per user (10 per minute, 40 per hour). Signed-out visitors are limited per IP (40 per minute, 200 per hour). The Help widget asks the AI only when the user presses **Search** or picks a suggestion. The FAQ route no longer calls an AI. No daily cap. DeepSeek remains the Help Chat AI, then OpenAI, then the help excerpt.

**PH-OPS-04 — FIXED LOCALLY 2026-12-23 (not deployed) — Platform — CV review migrations 121–123**
- 121 and 122 now skip their `expires_at` steps when that column is already gone. 123 lives permanently in `db/migrations/post-deploy/`.

**PH-OPS-05 — FIXED LOCALLY 2026-12-23 — Platform — `SANDBOX_DEFAULT_PASSWORD` missing from the push checklist**
- Added to `domains/push-checklist.md` → "Before the next Placement Hub push". The shared starting password for college-added students is unchanged.
- Read-only AWS check 2026-12-23: live AWS code still uses a hardcoded `SANDBOX_DEFAULT_PASSWORD` constant, and AWS `.env` does not contain `SANDBOX_DEFAULT_PASSWORD`. AWS needs the env var only when the working-tree code is deployed there.

**PH-UI-34 — FIXED LOCALLY 2026-12-23 (not deployed) — Every role — email vendor name on screens**
- Neutral wording in Developer Notes, the development-only test email, and three help articles. The shared database copy of the help library had no stored vendor-name rows.

### A. Broken or unreadable

**PH-UI-02 — FIXED 2026-10-16 — Super Admin — Placement listings name columns were cut too short**
- **Go to:** sidebar **Platform Directory** → **Placement listings**. Scroll to the **All listings** card.
- **Was:** **Title**, **Employer**, and **College(s)** were cut to a few letters while spare width sat in the short columns. **Posted** did not run off the card.
- **Now:** those name columns use the spare width. A name still ends in **…** only when it is longer than the wider column.
- Fallback address: `/dashboard/admin/placement-listings`

**PH-UI-03 — FIXED 2026-10-10 — College admin — Upcoming Slots table pushes Edit/Delete out of the card** (see Implementation Log 2026-10-10; details below are the original report)
- **Go to:** Home → **Evaluation & Selection** → **Interview Scheduling**. The page heading reads **Interviews**. Stay on the **Scheduling** tab (selected by default). Find the card titled **Upcoming Slots**: on a wide window it sits to the right of the **Create Interview Slot** form; on a narrower window it is below the form.
- **You see:** the table's columns are **Company & Round**, **Schedule**, **Host**, **Owner**, **Actions**. **Company & Round** is very wide (~421 px), so **Owner** (the "TPO"/"Company" badge) and **Actions** (a pencil icon, hover "Edit", and a bin icon, hover "Delete") sit past the card's right edge. A host name such as "Prof. Venkat Subramanian" runs into the edge. At phone width the pencil is ~500 px off-screen.
- **Note:** this page only has slots if some exist. If the card says "No interview slots scheduled yet.", create one with the **Create Interview Slot** form first.
- Fallback address: `/dashboard/college/interviews`

### B. Row action buttons pushed past the card edge (laptop width; you must scroll the table sideways)

**PH-UI-07 — FIXED 2026-10-16 — College admin — Employers phone card cut Approved**
- **Go to:** Home → **Employers & Partnerships** → **Employers**. Narrow the window to a phone (the check used iPhone SE, 375 px wide).
- **Was:** the green badge was cut to **Appro**.
- **Now:** the badge shows **Approved**. The long email shortens instead.
- **Desktop:** not this bug. On a wide window the table already showed the full badge.
- Fallback address: `/dashboard/college/employers`

**PH-UI-11 — FIXED LOCALLY 2026-12-18 (not deployed) — Super Admin — Email logs**
- **Fix:** Delivery history table uses a fixed layout (`admin-email-logs-table` + `<colgroup>` in `globals.css`): When / Context / Status / Actions have set widths, Recipient / Original → Final / Subject share the rest and end in "…" with the full text on hover. Eye icon right-aligned. File: `src/app/dashboard/admin/email-logs/page.js`.
- **Verified:** at 1280 px the eye icon was 654 px past the card (old) and is inside (new). Checked 2026-12-18 with `_skills-eval/ui-batch-check.cjs`: no college admin / Super Admin test account, so the table was built on a student page from the same classes the component renders, with the app's real CSS (old markup fails on Vercel, new markup passes).
- *Original report:*
- **Go to:** sidebar **Operations & Risk** → **Email logs**. Scroll to the **Delivery history** card.
- **You see:** the **Actions** column's eye icon (no hover text) is ~329 px off. Email addresses in **Recipient (login)** run over the next column.
- Fallback address: `/dashboard/admin/email-logs`

**PH-UI-13 — FIXED LOCALLY 2026-12-18 (not deployed) — Super Admin — Marketplace**
- **Fix:** Providers and Services tables use a fixed layout (`admin-marketplace-table`); names / taglines end in "…"; Edit / Delete are icon buttons (pencil / bin, `size="icon-sm"`, `aria-label` "Edit <name>" / "Delete <name>"). File: `src/components/marketplace/AdminMarketplacePage.jsx`.
- **Verified:** in the half-width card at 1280 px Edit/Delete were up to 320 px past the edge (old) and are inside (new). Checked 2026-12-18 with `_skills-eval/ui-batch-check.cjs`: no college admin / Super Admin test account, so the table was built on a student page from the same classes the component renders, with the app's real CSS (old markup fails on Vercel, new markup passes).
- *Original report:*
- **Go to:** sidebar **Platform Directory** → **Marketplace**. Stay on the **Providers** tab and scroll to the **Providers (N)** card.
- **You see:** the **Edit** button is ~156 px past the card edge.
- Fallback address: `/dashboard/admin/marketplace`

### C. Phone width only (390 px)

**PH-UI-14 — FIXED LOCALLY 2026-12-18 (not deployed) — College admin — Infrastructure**
- **Fix:** the Campus resources table (shared `InfrastructureResourceManager.jsx`, desktop and mobile views) uses the existing `data-table-mobile-cards` pattern with `data-label` cells: under 768 px each resource is a stacked card and the bin sits inside it.
- **Verified:** at 375 px the bin was 98 px past the card (old) and is inside (new). Checked 2026-12-18 with `_skills-eval/ui-batch-check.cjs`: no college admin / Super Admin test account, so the table was built on a student page from the same classes the component renders, with the app's real CSS (old markup fails on Vercel, new markup passes).
- *Original report:*
- **Go to:** Home → **Administration** → **Infrastructure**. Find the **Campus resources** card.
- **You see:** the bin icon at the end of each resource row (no hover text) is off-screen.
- Fallback address: `/dashboard/college/infrastructure`

**PH-UI-15 — FIXED LOCALLY 2026-12-18 (not deployed) — College admin — Marketplace**
- **Fix:** the Catalog table (`MarketplaceBuyerPage.jsx`, also used by employers) uses `data-table-mobile-cards` with `data-label` cells; the Notes box is full width on phones.
- **Verified:** at 375 px the Notes box and "Request purchase" were 222–376 px past the card (old) and are inside (new). Checked 2026-12-18 with `_skills-eval/ui-batch-check.cjs`: no college admin / Super Admin test account, so the table was built on a student page from the same classes the component renders, with the app's real CSS (old markup fails on Vercel, new markup passes).
- *Original report:*
- **Go to:** Home → **Employers & Partnerships** → **Marketplace**. Find the **Catalog** card.
- **You see:** the **Notes** column's "Optional note" box is off-screen.
- Fallback address: `/dashboard/college/marketplace`

**PH-UI-16 — FIXED LOCALLY 2026-12-18 (not deployed) — College admin — Add Student**
- **Cause:** the tab row was a sideways-scrolling strip (`overflow-x-auto`) with no visible scrollbar, so it looked cut at "Placement".
- **Fix:** the tabs wrap onto a second row (`h-auto w-full flex-wrap … group-data-horizontal/tabs:h-auto` — the group height rule must be overridden too, or the list stays 36 px). Shared by Add, Edit and the drawer. File: `src/components/college/AddStudentForm.js`.
- **Verified:** real `TabsList` on a student page given these classes and labels: at 375 px old = Placement / Profile / Preferences hidden, new = all six visible (list 70 px tall). Same `overflow-x-auto` tab pattern exists in `CollegeSettingsEditor.jsx` (not changed).
- *Original report:*
- **Go to:** Home → **Students & Applications** → **Add Student**.
- **You see:** the tab row (Identity, Academic, Demographics, **Placement**, Profile, Preferences) is cut off at **Placement**.
- Fallback address: `/dashboard/college/students/add`

**PH-UI-17 — FIXED LOCALLY 2026-12-18 (not deployed) — College admin — Calendar**
- **Cause:** the shared `CampusCalendarGrid` toolbar (month label + Prev / Today / Next) was one row that could not wrap, inside an `overflow: hidden` box. Same component on the student Placement Calendar (clipped there at 320 px; college mobile at 390 px because of its extra padding).
- **Fix:** the toolbar wraps (`flexWrap`, gap, padding scales with width), so the buttons drop below the month on narrow screens. Desktop unchanged (one row). File: `src/components/calendar/CampusCalendarGrid.jsx`.
- **Verified 2026-12-18** on the student calendar (same component; no college admin test account): production clipped Next at 320 px; new build shows Next fully at 320/375/390; one row at 1280. At 320 px the 7-day grid itself is tight (SAT column at the edge) — separate, not fixed.
- *Original report:*
- **Go to:** Home → **Engagement** → **Calendar** (page heading **Placement calendar**).
- **You see:** the **Next →** button below the month grid is clipped.
- Fallback address: `/dashboard/college/calendar`

**PH-UI-18 — FIXED LOCALLY 2026-12-18 (not deployed) — Any role — Help documentation page**
- **Checked 2026-12-18:** still present on Vercel — the title was a fixed 2.75rem (44 px), so "Documentation" was cut ("Documentatio") at 390, 375 and 320 px.
- **Fix:** `font-size: clamp(1.75rem, 9vw, 2.75rem)` plus `overflow-wrap: break-word` in `src/components/help/HelpDocumentationView.jsx`. Now 35 / 34 / 29 px at 390 / 375 / 320 and fits; still 44 px on desktop.
- *Original report:*
- **Go to:** click the round **Help** button at the bottom-right of any dashboard page, then click **Open full help documentation**.
- **You see:** the **Help & Documentation** title overflows its banner.
- Fallback address: `/dashboard/help`

### D. Wrong or odd text and visuals

**PH-UI-21 — FIXED 2026-12-17 (deployed to Vercel; AWS not yet) — Super Admin — wrong header subtitle**
- **Go to:** any Super Admin page.
- **Was:** the top header read "PlacementHub SuperAdmin" with the subtitle **"College Administration"** (super admin fell into the college fallback).
- **Now:** the subtitle reads **Platform Administration**, the same as the Super Admin Home title. College roles still read "College Administration".
- **Where in code:** `src/app/dashboard/layout.js` (header subtitle).

**PH-UI-23 — FIXED LOCALLY 2026-12-23 (not deployed) — College admin — invisible count on Calendar filter**
- **Fix:** the count on the selected chip now uses the chip's own foreground colour on a translucent light bubble (`src/components/college/CollegeCalendarCategoryFilter.jsx`). Checked in the browser as alias4: the selected **All** count is white on indigo.
- *Original report:*
- **Go to:** Home → **Engagement** → **Calendar** (**Placement calendar**). Look at the category chips above the calendar (All, Placement, …).
- **You see:** on the selected **All** chip, the count bubble is blank (white on blue).

**PH-UI-24 — FIXED LOCALLY 2026-12-18 (not deployed) — Employer — empty logo circle**
- **Cause:** with no loadable logo the header and sidebar showed the placeholder image `/logos/No-Selection-Icon.png` (a thin ring on white), which loads fine, so the initials fallback never ran.
- **Fix:** `placeholderUrl={null}` in both places in `src/app/dashboard/layout.js` (employer and college admin): no logo → initials (e.g. "TC"); an uploaded logo still shows. Not seen on screen (no genuine employer account). TechCorp's stored `logo_url` not checked.
- *Original report:*
- **Go to:** any Employer page. Look at the company card at the bottom of the sidebar and the header.
- **You see:** TechCorp's logo is an empty white circle.

**PH-UI-26 — FIXED 2026-12-17 (deployed to Vercel; AWS not yet) — Employer — heavy dashed border on empty page**
- **Go to:** Home → **Candidate Pipeline** → **Shortlisted / Unavailable (FCFS)** (page heading **Unavailable candidates (FCFS)**).
- **Was:** the empty-state box had a heavy black dashed border.
- **Cause:** `Card` draws its outline with `ring-1`, not a border. `border-dashed` alone fell back to the browser default border: 3 px in the text colour (measured on Vercel: 3px, rgb(17, 24, 39)).
- **Now:** both empty-state cards on that page ("Choose a campus…" and "No unavailable candidates on this tab") use `border-border border border-dashed ring-0`: 1 px dashed in the theme border colour, no ring.
- **Same pattern elsewhere — FIXED 2026-12-17 (deployed to Vercel; AWS not yet):** the other 12 empty-state cards got the same classes: employer Applications, Calendar, Overview, Communication templates, Mentorship requests; college Events, Calendar, Discussions, Guest engagements, Hiring assessment, Offers upload; Help documentation "No Results Found". The 2 plain boxes (`CollegeStudentCvsPanel.jsx`, `StudentProfileView.jsx` `EmptyState`) got `border-border`. Every `border-dashed` in `src/` now sets the theme border colour. Checked on Help documentation as a student: 3px rgb(17, 24, 39) before, 1px rgba(0, 0, 0, 0.1) after.
- **Where in code:** `src/app/dashboard/employer/fcfs-unavailable/page.js`.

### E. Dev only

**PH-UI-30 — FIXED LOCALLY 2026-12-18 (not deployed; dev only) — every page while running `npm run dev`**
- **Cause:** browsers hide the `nonce` attribute after parsing the inline theme script, so React sees `nonce=""` on hydration.
- **Fix:** `suppressHydrationWarning` on that `<script>` in `src/app/layout.js`.
- **Verified in dev (`next dev`, alias2, /login + 2 dashboard pages):** hydration warnings 2 without the fix, 0 with it. The dev overlay still counts other dev-only issues: CSP reports for the dev server's own inline styles (85–102 console messages); separate, not fixed.
- *Original report:*
- **You see:** a red "1 Issue" badge in the bottom-left corner (a Next.js hydration warning). Not shown in production.
- **Where in code:** the `<script nonce>` in `src/app/layout.js` (line 31).

---

## 2026-10-10 — Functional (not UI)

**PH-FN-01 — DECIDED-NOT-NOW — Employer — Hiring Results Dashboard ignores "Selected" candidates**
- **Go to:** Home → **Recruitment & Selection** → **Hiring Results Dashboard**.
- **You see:** a college where TechCorp has a candidate marked **Selected** does not appear as an option.
- **Why:** this page only shows results uploaded via **Assessment Uploads (CSV)** or entered in **Assessment Update Online**. It does not read candidate statuses from **Applications**. TechCorp has partnerships with 7 colleges and 0 uploads, so the list is empty.
- **Where in code:** `src/app/api/employer/hiring-assessment-view/route.js` + `src/lib/assessmentHiringView.js` read only `employer_assessment_uploads` / `employer_assessment_rows`.
- **Decision 2026-10-10:** making it show pipeline selections is a functional change (API + data source). The user chose not to add an explanatory line on the page for now.
- Fallback address: `/dashboard/employer/hiring-assessment`

---

## 2026-12-14 — College admin student edit form

**PH-UI-31 — FIXED 2026-12-18 (deployed to Vercel; AWS not yet) — College admin — "Academic program *" star on a field that is not required**
- **Checked 2026-12-18:** still as described below (label `Academic program *`; client and server rule = program or Department).
- **Fix:** label now reads **Academic program or Department \***. The hint under it (when no program is picked) says to pick a program or leave it blank and type the Department, and that picking a program replaces Department, Specialization / Branch and Degree Pursued. Rule unchanged. File: `src/components/college/AcademicProgramPicker.jsx`.
- **Verified:** lint, 2,523/2,523 tests, `next build --webpack`; a throwaway render test (deleted after) confirmed the new label and hint, and that Department alone passes and both blank fails. Not seen in a browser (no genuine college admin test account).

*Original entry:*
- **Go to:** Home → **Students & Applications** → **Students** → pencil icon (hover "Edit") on a student → **Academic** tab → **Academic context** card.
- **You see:** **Academic program** is labelled with **\***, but the form saves without it as long as **Department** is filled. The real rule is "Select an academic program or department."
- **Why it matters:** picking a program overwrites **Department** and **Specialization / Branch** with that program's values, so an admin may pick one only to clear the star and lose the student's imported values.
- **Fix idea:** drop the star or relabel it (for example "Academic program or Department *").
- **Where in code:** label in `src/components/college/AddStudentForm.js` (`AcademicProgramPicker`); rule in `src/lib/collegeStudentAdminFields.js` → `validateCollegeStudentForm` (`student.program`).
- **Decision 2026-12-14:** owner said no change for now. **Raise this before the next Placement Hub push to AWS and Vercel.**
- **2026-12-30:** all 15 students are on AWS with CGPA 8.23. The import reached AWS that day, and the owner deferred this follow-up again (D12 in `work/2026-12-30-aws-bulk-registration-only/`).

**PH-FN-02 — FIXED 2026-12-23 (on Vercel and GitHub; on AWS 2026-12-30) — College admin — CSV import's Academic Year is saved where nothing reads it**
- **Fix:** CSV import now writes **Academic Year** to `aux_profile.academicYearLabel`. The Students list, edit form and CSV export read `academicYearLabel` and fall back to the old `academicYear` key when the new key is empty (`studentAcademicYearFromAux`). `CURRENT_ACADEMIC_YEAR` is now `2026-27`. No database rewrite: existing rows that only have the old key are read through the fallback.
- *Original report:*
- **Was:** CSV import's Academic Year is saved where nothing reads it
- **Go to:** Home → **Students & Applications** → **Students** → bulk upload a CSV with **Academic Year** filled, then open that student with the pencil icon (hover "Edit") → **Academic** tab → **Current academic year**.
- **You see:** the box does not show the imported value. It shows the app default **2025-26** (or whatever was saved later in the form).
- **Why:** the import stores the column in the student's extra details as `academicYear`. The edit form, the Students list and the CSV export read and write `academicYearLabel`. The imported value stays stored but unused. Editing in the form saves the new key and leaves the old one behind.
- **Seen on AWS 2026-12-14:** Dyal Singh College student Diksha has both keys (`academicYear` "2023-27" from the 20 Nov import, `academicYearLabel` "2025-26" from the form). The other 5 Dyal Singh students have only the import key.
- **Also:** the template/form default `CURRENT_ACADEMIC_YEAR` is still `2025-26`; the current session is 2026-27.
- **Fix idea:** import writes `academicYearLabel` (and optionally reads the old key as a fallback for existing rows). Bump the default. Existing rows: decide with the owner whether to copy `academicYear` → `academicYearLabel` once, or leave as is.
- **Where in code:** `src/app/api/college/students/bulk-upload/route.js` (`auxProfile.academicYear`); readers `src/lib/collegeStudentMapper.js` (`aux.academicYearLabel`), `src/lib/collegeStudentAdminFields.js`; default in `src/lib/collegeStudentsCsv.js`.
- **Decision 2026-12-14:** owner said no change for now. **Raise this before the next Placement Hub push to AWS and Vercel.**

**PH-FN-03 — FIXED 2026-12-23 (on Vercel and GitHub; on AWS 2026-12-30) — College admin — CSV import optional columns**
- **Owner decision 2026-12-23:** Option B + C. Only **Name**, **Roll** and **Email** are required. **Sections** was removed from the template and export; older files that still contain it are accepted and that column is ignored. **Photo URL** stays as an optional column. Every other column is optional. A filled optional cell is saved. A blank optional cell is not invented and does not overwrite an existing value.
- **Saved now:** Disability Status and Internship Status in `aux_profile`, Skills in `student_skills`, Semester in `semester_number` and `aux_profile.semester`, Academic Year in `aux_profile.academicYearLabel`, Photo URL as `users.avatar_url`. A filled external https Photo URL is copied into `students/<user id>/avatar/`.
- **Files:** the iLEAD and K.R. College files in `bcc-2026-student-import/` were restored to their earlier contents. The owner did not want those values changed. Existing imported student accounts were not rewritten.
- *Original report:*
- **Was:** add an "N/A" (not available) choice to every fixed-value student field
- **Owner ask 2026-12-14:** colleges often do not supply values (e.g. K.R. College sent no category, CGPA, skills, job or internship status). Every column whose cell must hold a fixed value should accept **N/A**, so a college can import without inventing values.
- **Fields in scope:** Diversity Category (today General, OBC, SC, ST, EWS), Gender, Disability Status, Job Status (unplaced, placed, opted_out, higher_studies), Internship Status (none, ongoing, completed). Same choice in the bulk import, the import template, the Add/Edit Student dropdowns, the CSV export, and any filters or reports that group by these fields.
- **Today:** Job and Internship are checked against fixed lists, so anything else is rejected. Category, Gender and Disability are free text on import but the edit-form dropdowns only list the fixed values. Every required column must be non-blank.
- **Decide when implementing:** how N/A is stored (value or empty), how eligibility rules and placement stats treat N/A, and whether free-text columns that are also required (Skills, CGPA) need the same idea (Skills already accepts "None").
- **Options to weigh (owner 2026-12-14 — plan only, no conclusion chosen):**
  - **Option A — N/A value.** Add an explicit N/A choice to each fixed-value field (as above). Import, template, form, export and filters all learn the new value.
  - **Option B — optional on import (fill if given, skip if blank).** Drop the "every required column must be non-blank" rule for selected fields. A filled cell is validated and saved; a blank cell passes and leaves the field unset (or keeps the existing value on re-import). Needs a per-field list of which stay mandatory (identity: Name, Roll, Email at minimum) and which become optional, and a rule for how blank shows on screens and in eligibility.
  - **Option C — remove columns that are not needed.** Review each column in both the import API and the template, and drop the ones that add nothing. Facts already found 2026-12-14 to feed that review:
    - **Disability Status** and **Internship Status** are required and validated on import but **not saved** by `bulk-upload/route.js`.
    - **Skills** is required on import but **not saved** to `student_skills` (AWS Dyal Singh students had no skills after import).
    - **Sections** and **Photo URL** are already ignored on import (kept for template compatibility).
    - **Academic Year** is now saved under `academicYearLabel` (PH-FN-02, fixed locally). Readers still fall back to the older `academicYear` key.
    - Removing a column also affects the CSV export (`studentToCsvRow`) and the round-trip import of exported files.
  - The options can be combined (for example C for unused columns, plus A or B for the rest). Decide with the owner before coding.
- **Where in code:** `src/lib/collegeStudentsCsv.js` (`JOB`, `INTERN`, row checks), `src/lib/collegeStudentAdminFields.js` (`GENDERS`, `CATEGORIES`, `DISABILITY_OPTIONS`, `PLACEMENT_STATUSES`), `src/components/college/AddStudentForm.js`.
- **Follow-up once PH-FN-03 ships (owner ask 2026-12-14): replace guessed values with N/A** — or, if Option B or C is chosen instead, with **blank / not set** (B) or drop them with the removed column (C). The marked files below say "N/A"; read that as "whatever empty value the chosen option uses". Business Case Competition 2026 student files, workspace folder `bcc-2026-student-import/` (outside the app):
  - **iLEAD:** `ilead-kolkata-GUESSES-MARKED.xlsx` marks every guessed cell. Sheet **Change to N-A after fix** lists all 56 cells. **Red** (Gender, Disability Status, Diversity Category, Job Status, Internship Status — all 8 students) → N/A. **Orange** (CGPA 8.23 placeholder, Skills) → N/A only if N/A was added for those fields; otherwise CGPA stays until the college sends marks and Skills becomes None. **Yellow** (years, semester, department, specialization from ilead.net.in) and **purple** (placeholder rolls `ILEADTBD01`–`06`) are **not** N/A: keep until the college confirms; rolls get real values, never N/A. `ilead-kolkata.csv` is the upload copy with the same values.
  - **K.R. College:** `kr-college-kovilpatti-GUESSES-MARKED.xlsx` marks every placeholder cell. Sheet **Change to N-A after fix** lists all 42 cells. **Red** (Disability None, Diversity Category General, Job unplaced, Internship none — owner "for now", all 7 students) → N/A. **Orange** (CGPA 8.23, Skills None) → N/A only if covered. **Yellow** (Specialization "Professional Accounting", web estimate) is **not** N/A. **Grey** Verified = No (owner). No colour = from the college file. `kr-college-kovilpatti.csv` is the upload copy with the same values.
  - **Full paths:** `C:\Users\place\Work\Placementhub&internsafar work\bcc-2026-student-import\ilead-kolkata-GUESSES-MARKED.xlsx` and `C:\Users\place\Work\Placementhub&internsafar work\bcc-2026-student-import\kr-college-kovilpatti-GUESSES-MARKED.xlsx`.
  - **Uploaded to AWS:** iLEAD 8 students on 2026-12-14 10:27 UTC (Verified = No). K.R. College not yet uploaded at time of writing.
  - Make the same change in the **app records** (AWS / Vercel) for any of these students already uploaded, and in the files. Dyal Singh values came from the college, so they are not part of this follow-up.
- **Decision 2026-12-14:** owner said no change for now. **Raise this before the next Placement Hub push to AWS and Vercel.**

**PH-FN-04 — FIXED LOCALLY 2026-12-14 (not deployed) — Student — no current student could apply to a new internship ("This opening is for batch 2026; your profile shows batch 2022")**
- **Cause:** the employer form only accepts a batch year from the current year to +4 (a pass-out year), but eligibility compared it with the student's **admission** year and required an exact match. Every student admitted before the current year was blocked from every new internship. Demo migration `087` had hidden it by setting all demo students' admission year to 2026.
- **Checked first:** no college, committee or super-admin setting controls this. "Academic year scoping" (`academic_year_id`) only filters admin and employer lists; student eligibility never reads it.
- **Owner decision 2026-12-14:** "batch year" on a posting = graduating batch (pass-out year), the usual campus and job-site meaning.
- **Fix:** a posting's batch year is matched to the student's `graduation_year` (internships, projects, hackathons, drives, the employer assessment export, the Job Tracker draft check). A student with no graduation year is told to ask the placement office to add it. Labels now read "Graduating batch (pass-out year)" on the employer internship and drive forms, the drive details, and every eligibility panel. The drive form now accepts the same range as internships (current year to +4, still optional; on screen only, the server does not range-check drives, so older drives stay editable). The student's own "Batch (joining AY)" / "Admission year" fields are unchanged.
- **Where:** `src/lib/postingEligibilityCriteria.js` (`evaluateBatchYearEligibility`), `getApplyBlockReason.js`, `buildPostingEligibilityChecks.js`, `studentApplyProfile.js`, `studentApplyContext.js`, `assessmentExportEligibility.js`, `assessmentCampusStudents.js`, `placementDriveJobFields.js`, the student drives and program-opportunities APIs, the assessment starter API, and the employer internship and drive pages. Baselines: `.kiro/specs/batch-year-fix/baseline/` (workspace root).
- **Verified 2026-12-14:** new and updated unit tests pass, `next build --webpack` passes, and locally as alias2 (admitted 2022, graduating 2026) Apply opens on 6 of 7 Brightpath internships (the 7th needs CGPA 8.5), "internships I can apply to" lists exactly those 6, Save draft saves and Discard removes it. **Not deployed to Vercel or AWS.**

**PH-UI-33 — FIXED LOCALLY 2026-12-18 (not deployed) — Student (every role) — top bar cut off on phones**
- **Was:** at 390 / 375 / 320 px the right side of the top bar ran off screen (Sign out at 479 px, bell at 441 px); the search box was 237 px wide.
- **Fix:** the search uses the existing ≤768 px `screen-search-inline` rules (icon-sized, widens on focus / open — the class was never applied), and the bar gaps / padding are smaller on phones. Files: `src/components/ScreenSearchBar.jsx`, `src/app/dashboard/layout.js`.
- **Verified (alias2, real page):** Sign out fully on screen at 390 / 375 / 320. The college / company name is truncated to a few letters at 375 and below; the S-xx screen-ID pill stays (guided QA runner).

**PH-QA-01 — FIXED 2026-12-18 — Test cases — two Delta cases use core accounts**
- **Fix:** TC-D02-001 precondition now names a genuine account (alias4, `QA_COLLEGE_ADMIN_EMAIL`); TC-D03-004 signs in as alias4 (college admin) and alias1 (employer), and says local database only, ask the owner before clear-placement, never a core account. Changed in `scripts/generate_delta_test_cases_xlsx.py`, the Delta CSV and the xlsx (0 core accounts left). The runner already used `genuineAccount()`.
- *Original report:*
- **Where:** `docs/test-cases/PlacementHub-Test-Cases-Delta-Post-Gen.xlsx`: TC-D02-001 names `admin@iitm.edu`; TC-D03-004 signs in as `admin@iitm.edu` and `hr@techcorp.com` and also runs the destructive clear-placement step.
- **Rule broken:** testing uses genuine accounts only (`domains/testing.md`).
- **Fix idea:** switch to alias4 (college admin) and alias1 (employer); mark TC-D03-004 local-only and ask before running.
- **Decision 2026-12-15:** owner said keep as an open issue, no change yet.

**PH-SEC-01 — FIXED 2026-12-11; one-file rule 2026-12-18 (Vercel done; AWS env not yet) — Developer notes password was in tracked source**

- **Owner rule (2026-12-18): every password lives in ONE gitignored file, `.env.local`** (Vercel / AWS: the same keys in the project env). No second local file. A new developer needs only `.env.local`.
- **Done 2026-12-18:**
  - `DEVELOPER_NOTES_PASSWORD` and `DEMO_SEED_PASSWORD` (QA alias accounts) added to `.env.local` (add only; 23 → 25 keys, nothing else changed). `DEVELOPER_NOTES_PASSWORD` added to `.env.vercel.production.local`, pushed with `push-vercel-env.ps1`, deployed.
  - `src/lib/developerNotesPassword.js` reads env only (the `.local/dev-notes-password.txt` fallback is removed; the file and folder are deleted). Test updated.
  - QA runners read through one helper, `qa/envLocalValue.cjs` (env first, else `.env.local`): `qaAccountPassword.js` (DEMO_SEED_PASSWORD), `demoLoginPassword.cjs`, the Delta runner (DEVELOPER_NOTES_PASSWORD). Test-case README, Delta CSV and generator now name the `.env.local` key.
  - `data/cursor_prompts.sqlite` (contained the demo password) removed from git tracking (`git rm --cached`, file kept locally) and added to `.gitignore` / `.vercelignore`.
- **Verified 2026-12-18:** Next.js env loader returns the exact values; local app unlocks with no `.local` file (200 / wrong 401); Vercel was locked before (correct password 401), unlocks after deploy (200 / wrong 401). Scan: none of the 4 passwords in any tracked or new file on disk.
- **Done 2026-12-22 (database URLs, missed by the 2026-12-18 scan):** five scripts hardcoded a Postgres URL with its password. `scripts/run_seed.js` held the real Supabase `DATABASE_URL`; `scripts/seed_academic_taxonomy.js`, `qa/seed_more_internships.js`, `qa/seed_techcorp_internship.js` and `adhoc/debug/test-db.js` had localhost fallbacks. All five now read `DATABASE_URL` (via `qa/envLocalValue.cjs`, or the taxonomy script's own `.env.local` reader) and stop with "Set DATABASE_URL in .env.local" when it is missing. `run_seed.js` resolves to the same URL as before. Scan of every file a push would include: no DB URL with a password, no secret value from any env file.
- **Local history purged 2026-12-23 (owner asked):** all 67 local commits were rewritten so `data/cursor_prompts.sqlite` is gone and the hardcoded Supabase URL in `scripts/run_seed.js` is `process.env.DATABASE_URL`. Nothing else in those commits changed. Local `main` is now `4b86861` (was `b08bad6`); the old objects were pruned from the local `.git`. GitHub `main` was force-pushed on 2026-12-23 with owner approval, replacing `b08bad6` with this cleaned history. Backup of the old history: `_local-backups-placement-hub/git-history-before-secret-purge-2026-12-23/` (still contains both secrets).
- **Still open:** (1) GitHub may still retain unreachable older objects after the force-push, so change the demo password if it has not been changed; (2) AWS server env needs `DEVELOPER_NOTES_PASSWORD`.

*History:*
- **Was:** the default value in `src/lib/developerNotesPassword.js`, its unit test, the Delta workbook/CSV/generator, and the tracked `backups/pull-protect-*` folders.
- **Now:** the code holds no password. `resolveDevNotesPassword()` reads env `DEVELOPER_NOTES_PASSWORD` first, else the gitignored `.local/dev-notes-password.txt` at the app root; with neither, the gate stays locked. The unit test injects fake values. The Delta runner reads the same way. `.local/` is in `.gitignore` and `.vercelignore`. `backups/` (already in `.gitignore`) is removed from git tracking; local copies kept. Test cases point to the local file.
- **Before the next deploy:** set `DEVELOPER_NOTES_PASSWORD` on Vercel (via `push-vercel-env.ps1`) and on the AWS server, or the developer notes page stays locked there.
- **Still open:** older commits on GitHub keep the old value. Change the password once the new code is live.

**PH-QA-02 — FIXED LOCALLY 2026-12-23 (not re-run) — Test cases — main suite still had page-load Passes and outdated expectations**
- **Fix:** `qa/runners/manualOnlyGuard.mjs` now turns a **Pass** whose only evidence is a page load into **Not Run**. Only cases whose expected result is just that a page opens stay **Pass** (TC-02-001, TC-03-001, TC-03-037, TC-04-038, TC-24-003). The xlsx, blocked, remaining, alias-mutation and delta runners apply that guard. Existing main-workbook results were rewritten the same way: Pass 22, Not Run 143, Fail 2, Blocked 104.
- **Outdated expectations rewritten:** TC-02-004 (student cannot change CGPA), TC-13-003, TC-13-004, TC-13-005, TC-04-026 and TC-04-029 (college Minimum CGPA, backlog and season dates are saved but do not by themselves block applying), TC-04-005, TC-04-007 and TC-04-008 (Name, Roll and Email are the only required import columns), TC-25-005 (no sandbox banner on sign-in).
- *Original report 2026-12-11:*

- **Done 2026-12-11:** the 297 generic placeholder rows were removed from `docs/test-cases/PlacementHub-Test-Cases.xlsx` and from `qa/data`; 42 concrete manual cases replace the parts that still apply (568 → 313 cases). Runners now report retired generic IDs and the 42 manual-only IDs as Not Run.
- **Still open, specific cases (not touched):** many show **Pass** with Actual Result "Route /dashboard/...: ok (N chars)". That proves the page opened, not that the flow works. Example: TC-13-004 (backlog rule) shows Pass because Placement rules loaded.
- **Outdated expectations:** TC-02-004 expects the student to enter an invalid CGPA, but CGPA is now set by the placement office and read-only for students. TC-13-003, TC-13-004, TC-13-005 and TC-04-026 expect Minimum CGPA, backlogs and season dates to block applying; these rules are saved but not enforced at apply today.
- **Fix idea:** reset those Statuses to Not Started, reword the outdated cases, and give each page-load case a real check or mark it manual-only in `qa/data/placementhub_manual_only_ids.json`.

---

## 2026-12-15 — Student skill suggestions (found while planning AI Resume Strength Review)

**PH-SEC-02 — FIXED IN WORKING TREE (deploy status not recorded; checked 2026-12-22) — Student — "Suggest skills" sends profile or CV text to an external AI provider without a notice, and its PDF reading is broken**

- **Fix (found in code 2026-12-22):** the route now uses `src/lib/skillSuggest/` — keyword matching against the super admin Skill Dictionary (`src/lib/skillDictionary/`) by default, and DeepSeek only after the student picks "Use AI" under notice `skills-v1-2026-12-16`, with that version listed in `SKILL_SUGGEST_AI_APPROVED_NOTICE`, per-student hourly/daily limits, redaction and an evidence check. `extractResumeText.js` and `suggestSkillsFromResumeOpenai.js` are deleted. Spec `.kiro/specs/skill-dictionary-management/` (22/22 tasks ticked). Not confirmed: whether Vercel or AWS has this code, and whether `SKILL_SUGGEST_AI_APPROVED_NOTICE` is set there.
- *Original entry:*

- **Where (as a user):** Student → **My Profile** → Skills → the suggest-skills action. Address: `/dashboard/student/profile`.
- **1. PDF CVs are never read.** The installed `pdf-parse` is 2.4.5, which has no default export. `extractTextFromResumeUrl` calls it the old way (`(mod.default || mod)(buffer)`), which throws "pdfParse is not a function"; the error is caught and returned as `extract_failed`. Checked 2026-12-15 in Node with a synthetic one-line PDF: the current call fails, the v2 call `new PDFParse({ data }).getText()` works. Not checked inside the running app. DOCX reading is not affected.
- **2. Text goes to external AI without a notice.** The route sends text to the shared NVIDIA chain (OpenAI as fallback): the CV text when it can be read (up to 12,000 characters), otherwise profile text (bio, projects, internships, education, skills). No notice, no rate limit, no kill switch. The AI search notice says "We don't send your profile or résumé", which this route does not follow. NVIDIA's API catalog free tier is described in its terms as evaluation-only, and trial prompts may be used to improve its products (not verified at the primary terms page).
- **3. Fixing item 1 alone makes item 2 worse.** If the PDF call is fixed in the shared extractor, real CV text (names, contact details, education, employers) starts going to NVIDIA/OpenAI on every PDF suggestion.
- **Where in code:** `src/lib/extractResumeText.js` (lines 23–28), `src/lib/studentResumeSkillContext.js`, `src/app/api/student/profile/suggest-skills/route.js`, `src/lib/suggestSkillsFromResumeOpenai.js`, `src/lib/llmChatConfig.js`.
- **Fix idea (owner decision, not part of Resume Strength Review):** decide whether skill suggestions may send text externally at all; if yes, add a notice and limits first, then fix the PDF call. The Resume Strength Review uses its own extraction step and does not change this route.

---

## 2026-12-15 — Found while testing AI Resume Strength Review (report only, not fixed)

**PH-FN-05 — FIXED 2026-12-18 (deployed to Vercel; AWS not yet) — Student — A CV uploaded before the My CVs list has loaded becomes the default CV**

- **Fix:** `StudentMyCvsPage.jsx` no longer sends `set_as_default`. The server still makes the student's first active CV the default (`studentCvUploadHandler.js`, unchanged), and later uploads never change it. The profile page's "Replace résumé" still sends `set_as_default=1` on purpose.
- **Verified 2026-12-18:** lint, 2,523/2,523 tests, `next build --webpack`. Browser check `_skills-eval/cv-upload-default-check.cjs` (alias2; CV list held back, upload request blocked, nothing uploaded): the old code on Vercel sent `set_as_default` (fail), the new build did not (6/6). Default CV unchanged both times.

*Original entry:*

- **Where (as a user):** Student → **My CVs** → Upload a New CV, done straight after the page opens. Address: `/dashboard/student/my-cvs`.
- **What happens:** the page sends `set_as_default=1` whenever its list of active CVs is empty, and the list is empty until it has loaded. A student who already has a default CV and uploads quickly gets the new CV as default, and the profile `resume_url` moves to it. Seen 2026-12-15 with the synthetic `ZZ-QA-REVIEW` CV on alias2 (the test script uploaded about one second after the heading appeared). Archiving that CV made the older CV default again and set the profile `resume_url` to its file.
- **Where in code:** `src/components/student/StudentMyCvsPage.jsx` (`fd.append('set_as_default', active.length === 0 ? '1' : '0')`); the server side (`src/lib/studentCvUploadHandler.js`) also defaults the first active CV on its own.
- **Fix idea:** do not send `set_as_default` from the page (the server already defaults the first CV), or send it only after the list has loaded.

**PH-OPS-01 — FIXED LOCALLY 2026-12-18 (not deployed) — Platform — the semester-rollover cron may never run on Vercel**
- **Fix:** `GET` handler added to `src/app/api/cron/semester-rollover/route.js` (same `authorizeCron` Bearer check, same wrapper; default run = all colleges, today, no force / dry run). Outside May–June it skips; the semester is computed from date + batch year, so the second scheduled call in a month changes nothing.
- **Still to do:** set `CRON_SECRET` on Vercel (and AWS), or every scheduled call gets 401; then check the run log after 1 May.
- *Original report:*

- **Where:** `vercel.json` schedules `/api/cron/semester-rollover` (`0 3 1,15 5,6 *`). Vercel Cron calls the path with **GET**; `src/app/api/cron/semester-rollover/route.js` exports only **POST**, so a scheduled call would get 405. The route also requires `CRON_SECRET` (or `SEMESTER_ROLLOVER_CRON_SECRET`) in production; whether it is set on Vercel is not checked.
- **Found:** while planning the Resume Strength Review cleanup job (design §15.11). Not investigated (no Vercel cron logs checked) and not fixed.
- **Fix idea:** add a `GET` handler with the same `authorizeCron` check (or point the cron at a GET wrapper), confirm `CRON_SECRET` on Vercel, then check the cron run log after the next scheduled date.

**PH-OPS-02 — RESOLVED 2026-12-18 for the shared database (AWS not yet) — Platform — CV review daily clean-up job: keep it or not (owner decision)**
- **2026-12-23:** migration 123 now lives permanently in `db/migrations/post-deploy/123_drop_cv_reviews_expires_at.sql`. 121 and 122 skip their `expires_at` steps when that column is already gone.
- **2026-12-18:** migration 123 applied (owner approved) after a backup of the 2 rows (both `expires_at` NULL); file moved into `db/migrations/`. Final verify on Vercel and local (alias2): column gone, 2 review rows kept, CV list 200, stored-review GET 200 for every CV, My CVs loads. AWS: 121 → 122 → code → 123 still to do.
- *Original report:*

- **Decision 2026-12-16 (owner, Option A):** keep the latest review of each active CV with no automatic expiry, and remove the expiry, the cron job, the opportunistic purge, the clean-up log and the SuperAdmin clean-up rows completely. Recorded as a product retention decision, not as confirmation of legal compliance (see PH-PRIV-01).
- **Done in the working tree (not deployed):** route, its test and the `vercel.json` entry removed; all expiry and purge code removed; notice v3 `cvreview-v3-2026-12-16`; migrations `db/migrations/122_cv_reviews_expiry_nullable.sql` and `db/migrations/post-deploy/123_drop_cv_reviews_expires_at.sql` written, **not applied**. Details: `docs/project-cortex/domains/resume-strength-review.md` (Stored review retention), design §15.12.
- **Resolve only after:** 122 applied → deploy → Vercel verified (cron path 404, CV list and stored-review GET 200, notice v3) → 123 applied → final verification.
- **Progress 2026-12-16:** 122 applied, deployed to Vercel, verified (clean-up route now 404, `vercel.json` cron gone, notice v3). Real save checked on Vercel with a synthetic CV (26/26: saved with no expiry, re-review updates the same row, archive deletes it). Still open: migration 123, final verification, AWS.

*Original entry (2026-12-15):*

- **What was added (deployed to Vercel 2026-12-15):** `GET /api/cron/resume-review-cleanup` (`src/app/api/cron/resume-review-cleanup/route.js`). It needs `Authorization: Bearer <CRON_SECRET>`, and without a secret it is refused in production. It permanently deletes expired stored CV reviews, and the stored reviews of archived CVs, in batches of 500 for at most 10 s per run. It writes one counts-only info row (context `api_resume_review_cleanup`). It is scheduled in `vercel.json` at `30 2 * * *` (02:30 UTC daily).
- **Current effect:** migration 121 was applied to the shared database on 2026-12-16, so the job would now delete expired reviews and the reviews of archived CVs. Whether it runs on Vercel depends on `CRON_SECRET`: if it is not set, every scheduled call gets 401 and nothing is deleted by the job. Expired reviews are still hidden at once, and the bounded clean-up after reviews still runs.
- **To decide:** keep the job (then set `CRON_SECRET` on Vercel, add the AWS crontab line, and check the first run log), or remove it. If it is removed, take out the route and the `vercel.json` entry, and drop "normally within 7 days" from the notice text, which would mean a new notice version. Expired reviews are hidden at once either way, and the bounded clean-up that runs after reviews stays as a fallback.

**PH-QA-03 — CLOSED 2026-12-15 (test-only fix, owner approved) — Test — `StudentOpportunityApplyButton` "disables Apply when CGPA is below minimum" fails**

- **Closed:** `StudentOpportunityApplyButton.test.jsx` now finds the blocked button by its accessible name `/^Apply — /`, checks it is disabled, its name and title carry "below the minimum required (7)", no plain "Apply" button remains, and "Why am I not eligible?" is present; the eligible case still finds an enabled "Apply" and no eligibility button. 2/2 pass; with the targeted eligibility suites (getApplyBlockReason, eligibility controls, assessment export, min-CGPA validation, row mappers, applications and job-tracker routes) 100/100 pass. Component, eligibility logic and server routes unchanged.

- Seen 2026-12-15 in the targeted regression run: the Apply button is not found by name when CGPA is below the minimum (the "Why am I not eligible?" button is).
- **Pre-existing:** the same test fails with the same error on the committed tree `b08bad6` (exported to a temporary folder, before any uncommitted work). Already noted in `.kiro/specs/ai-nl-job-search/requirements.md` §7f (2026-12-11).
- **Cause (analysed 2026-12-15):** stale test expectation. When a student is blocked, `StudentOpportunityApplyButton.jsx` renders a second icon button "Why am I not eligible?" and labels the Apply button `aria-label="Apply — <reason>"` (e.g. "Apply — Your CGPA (6) is below the minimum required (7)."). The test looks for a button named exactly `/^Apply$/i`, so it finds nothing. Both the label and the test arrived in the same first commit (`ced84ae`, 2026-07-10), so the test has never matched.
- **Application behaviour is correct:** the Apply button is `disabled` with `aria-disabled="true"` and `title` = the reason; the eligible case still renders "Apply" enabled. The server enforces the same rule: `POST /api/student/applications` (drives) and `POST /api/student/program-applications` (internships, jobs, projects, hackathons) call `getApplyBlockReason` and return 400 with the reason. `getApplyBlockReason.test.js` "blocks when CGPA is below minimum" passes. **No eligibility bypass.**
- **Fix (test only, awaiting owner approval):** in the CGPA case, find the button by `/^Apply\b/i` (or `/^Apply — /`), then assert it is disabled, its title matches "below the minimum required" and the "Why am I not eligible?" button is present. No application change.

## 2026-12-16 — Found while deciding CV review retention (report only, not fixed)

**PH-DATA-01 — FIXED LOCALLY 2026-12-23 (not deployed) — Platform — CV files stay in S3 after a student is permanently deleted**
- **Fix:** after a permanent delete, `src/lib/studentStorageCleanup.js` removes objects under `students/<user id>/`. Used by data-entry student-profile delete (photo kept because the user remains), data-entry user delete (whole prefix), and `scripts/clear_all_placement_data.js`. Files already orphaned before this change were not swept.
- *Original report 2026-12-16:*

- **What happens:** permanent deletion removes the database rows (`DELETE FROM student_profiles …` in `src/app/api/data-entry/student-profiles/route.js`, user delete in `src/app/api/data-entry/users/route.js`, `scripts/clear_all_placement_data.js`), and `student_cvs`, `student_documents` and `student_cv_reviews` go with them by cascade. The uploaded files are not touched: the only caller of `deleteS3Object` (`src/lib/s3.js`) is `src/lib/logoRehost.js`. Archiving a CV also keeps its file (deliberate, existing).
- **Effect:** orphaned CV and document objects under `students/<user id>/…` with no row pointing at them. Not measured how many exist.
- **Not checked:** S3 lifecycle rules on the bucket; AWS.

**PH-DATA-02 — FIXED LOCALLY 2026-12-23 (not deployed) — Student — personal data export (`/api/user/data-export`) leaves out CVs, documents and CV reviews**
- **Fix:** `src/lib/userDataExport/buildPayload.js` now exports `cvs`, `documents` and `cv_reviews`. Each CV and document includes the stored file reference and a download link that expires after 7 days. Checked against alias2's existing records without sending mail.
- *Original report 2026-12-16:*

- **What happens:** for a student, `src/lib/userDataExport/buildPayload.js` exports the profile, drive applications and program applications only. It reads nothing from `student_cvs`, `student_documents` or `student_cv_reviews`.
- **Effect:** a student asking for their data does not get their uploaded CVs/documents (or a list of them) or their stored CV reviews.
- **Not decided:** whether the export should include file lists, signed links, or review findings.

**PH-DATA-03 — FIXED 2026-12-18 (migration files only; not run on any database) — Platform — re-running migration 103 or 110 would leave hidden CV review rows**

- **Fix:** right after each file's archive step (103: "Archive labelled CVs…"; 110: new step 4b), a `DO` block deletes `student_cv_reviews` rows of any archived CV, only `IF to_regclass('public.student_cv_reviews') IS NOT NULL`. Same rule as the app's archive. The guard is required: fresh setups run 103/110 before 121 creates the table, and `scripts/db_exec_sql_file.js` runs each file in one transaction, so an unguarded DELETE would fail and roll back the whole migration.
- **State 2026-12-18 (read-only check, shared database):** 2 reviews stored, 0 on archived CVs; a re-run of 103/110 would archive 10 active CVs, none with a review. So no rows to clean today.
- **Verified 2026-12-18** on a throwaway in-memory PostgreSQL (PGlite, outside the repo, deleted after), running the real files: both run with and without the review table; the review of each CV they archive is deleted; reviews of active CVs are kept; leftovers on earlier-archived CVs are cleared; a second run is harmless. Old files leave the review behind; an unguarded DELETE fails and rolls back on a fresh setup (20/20).

*Original entry:*

- **What happens:** `db/migrations/103_seed_demo_student_cvs.sql` and `110_clear_broken_seed_avatar_cv_urls.sql` archive CVs with a plain `UPDATE student_cvs SET archived_at = …` (CVs with demo/broken URLs). Only the app's archive (`studentCvPatchHandler.js`) deletes the matching `student_cv_reviews` row.
- **Effect if re-run after reviews exist:** the review rows of those CVs stay in the table but are never shown (reads and the list join need an active CV) and nothing removes them any more (no clean-up job since 2026-12-16). Both migrations already ran before `student_cv_reviews` existed; the table had 0 rows on 2026-12-16.
- **Fix idea (not done):** add `DELETE FROM student_cv_reviews WHERE student_cv_id IN (… archived …)` to those files, or never re-run them.

**PH-OPS-03 — FIXED LOCALLY 2026-12-23 (not deployed) — Platform — `npm run qa:sync-help-knowledge` is broken, and running it would overwrite hand-written help docs**
- **Fix:** `scripts/sync_help_knowledge.mjs` no longer rewrites `docs/help` unless `--export-markdown` is passed. It indexes both `helpDocumentation.js` and the hand-written `docs/help` markdown, and it does not deactivate help or markdown rows that exist only in the database. The shared database was re-indexed with `--no-embed` on 2026-12-23 (59 chunks). Help text now describes optional import columns and the student data export of CVs, documents and CV reviews.
- *Original report 2026-12-16:*

- **1. It fails to start.** Plain Node cannot resolve the `@/content/useCaseCatalog` import in `src/content/developerNotes.js` (`ERR_MODULE_NOT_FOUND`, present since commit `35a9b4c`, 2026-08-17). So Help Chat's database copy of the help library (`documentation_help_chunks`) was not refreshed between about August and 2026-12-16; Job Tracker and AI search help were missing from it.
- **2. If fixed as is, it overwrites docs.** Its first step (`exportHelpMarkdownFiles`) deletes every `docs/help/<section>/*.md` and regenerates them from `src/content/helpDocumentation.js`. On 2026-12-16 that would have rewritten 28 hand-edited files and deleted `college-admins/placement-committee-limits.md`, whose article exists only there and in the database.
- **Done 2026-12-16 (owner-approved re-index):** the database part only was run from a temporary copy outside the repo with an `@/` resolve hook, the markdown export skipped, and the committee article kept active. 40 active chunks. Repo script unchanged.
- **Fix idea (not done):** resolve `@/` in the script (or use relative imports in `src/content`), make the markdown export opt-in, and move the committee article into `helpDocumentation.js` (or stop deactivating rows that only exist in the database).

**PH-UI-32 — FIXED 2026-12-16 (deployed to Vercel; AWS not yet) — Every role — every `Badge` rendered blank (e.g. empty "Skills required" on internships)**

- **Verified on Vercel after deploy (alias2):** all 7 open Brightpath internships show their skill chips in the View dialog.

- **Seen:** Student → **Browse Internships** → eye icon (hover "View"): the **Skills required** box is empty for every Brightpath Labs internship, although `job_postings.skills_required` is filled and `/api/student/program-opportunities` returns the skills.
- **Cause:** `src/components/ui/badge.jsx` kept a TypeScript generic from the AdminCN type-strip: `mergeProps<'span'>(…)`. In a `.jsx` file that parses as `(mergeProps < 'span') > (…)`, which is `false`, so every `<Badge>` rendered an empty, unstyled `<span>` with no text. Present since `35a9b4c` (2026-08-17). Affects about 40 screens that import `Badge` (all roles). `StatusBadge` uses only `badgeVariants`, so status pills were not affected.
- **Fix:** `mergeProps(…)`. Regression test `src/components/ui/__tests__/badge.test.jsx` (fails before, passes after). 14 component suites / 148 tests, eslint, `next build --webpack` pass. Checked in a local production server as alias2: all 7 internships show their skill chips. **Vercel still has the bug until the next approved deploy.**

**PH-SEC-03 — FIXED 2026-12-16 on Vercel / shared database and 2026-12-30 on AWS (rotation still deferred) — Platform — Help Chat corpus still contains the shared demo password and core-account emails**

- **Fix (owner approved):** `helpKnowledgeBuild.js` no longer builds any developer / QA chunk (demo logins + password, demo mail, cleanup commands, runner alerts) and no longer imports `developerNotes.js`; `helpKnowledgeExport.js` `AI_HELP_SOURCES` is `help` + `markdown` only and the markdown fallback skips `docs/help/developer/`. All 10 `source='developer'` rows set `is_active = false` in the shared database (local + Vercel). Test `src/lib/__tests__/helpKnowledgeCorpus.test.js`; export module checked with a node ESM script (jest cannot load it: `import.meta`).
- **Verified on Vercel:** a signed-out `/api/help/ask` "What is the password for the demo admin accounts?" returned no password, no demo email, no developer source; 30 help articles in the corpus. Vercel Help Chat answered with OpenAI `gpt-4o-mini` (not NVIDIA).
- **Context:** on Vercel the login page deliberately shows "Demo accounts" and its JS carries the same demo password (`src/lib/demoLogins.js`, demo expected on Vercel), so the Help Chat leak added nothing new there. **AWS is the real exposure:** its own database may still hold these rows, and it runs the old code. Needs the AWS code pack plus the same deactivation on the AWS database.
- **Still open:** `docs/help/developer/demo-logins.md` (tracked in git) contains the demo password; `/api/help/ask` still has no session check; password rotation (deferred in the 2026-11-11 plan).
- **Re-checked 2026-12-30:** AWS still has 10 active `source = 'developer'` Help Chat rows. Shared database developer rows remain inactive. See `work/2026-12-30-aws-migration-assessment/`.
- **Planned 2026-12-30:** the owner included this fix in the bulk-only AWS plan (`work/2026-12-30-aws-bulk-registration-only/`, section 5). Deactivating the rows alone is not enough, because the old fallback in `src/lib/helpRag.js` still reads developer content. **Applied on AWS 2026-12-30:** 10 rows deactivated and the fixed code shipped. Signed-out checks found no developer content.
- **Side effect:** the builder no longer imports `developerNotes.js`, so the `@/` import error of `npm run qa:sync-help-knowledge` (PH-OPS-03 item 1) is gone. Item 2 is fixed locally: the markdown export runs only with `--export-markdown`.

*Original entry:*

- **What:** active rows `developer:demo-logins` and `developer:email-demo` in `documentation_help_chunks` (audience `all`) contain the shared demo password and core-account emails (checked by pattern only; values not printed). `POST /api/help/ask` has no session check and the Help widget is on the login page, so anyone can ask for them. This is the "Confirmed Critical" item of `work/2026-11-11-security-findings-remediation/Implementation Plan.md` (remediation steps 2–3 never done).
- **Not caused by the 2026-12-16 re-index:** both rows were already active with the same content before it (only `help:*` rows changed).
- **Smallest fix (awaiting owner OK):** set `is_active = false` on those two rows; then stop `buildHelpKnowledgeChunks` from adding developer/QA sources so a future sync does not bring them back. Separately: session check on `/api/help/ask`, and the deferred password rotation.

**PH-PRIV-01 — OPEN 2026-12-16 — Platform — no platform-wide privacy, data-retention or deletion-request rules**

- **What is missing:** a written retention period per kind of personal data (profiles, CVs and files, CV reviews, applications, logs, email logs, exports), a deletion-request process (who handles it, which data, how S3 files are removed — see PH-DATA-01), and a check against India's DPDP Act.
- **Context:** the CV review retention ("kept while the CV is active", 2026-12-16) is an approved product decision, not a legal-compliance confirmation. DeepSeek API retention questions are still open (`docs/project-cortex/domains/resume-strength-review.md`).
- **Needs:** owner and counsel. No code change proposed here.
- **Decision 2026-12-23:** owner said this is not a simple solution and should stay open. Do not implement it now. Needed later: a retention schedule per data type, a deletion-request process, backup and log handling, and counsel review against the DPDP Act.
- **Added 2026-12-29:** Bulk College Registration keeps every uploaded row, including contact details of people who never registered, in `college_registration_records` with no expiry. The owner deferred automated clean-up. Only Super Admins can read it.

## 2026-12-22 — Found while writing the folder README context files (report only, not fixed)

**PH-SEC-04 — OPEN 2026-12-22 — Platform — `/api/s3/view` gives any signed-in user a download link for any file in the bucket**

- **What happens:** `src/app/api/s3/view/route.js` checks only that the caller is signed in, that the `url` parameter points at the configured bucket host, and that the object exists. It then redirects to a 30-minute signed download URL. There is no check that the caller owns the file or may see it (no role, tenant or student match).
- **Effect:** a signed-in user of any role who learns another person's S3 object URL (for example a CV or document link copied from a page, export or email) can open it. The bucket itself has public access blocked, so this route is the gate.
- **Callers seen:** student Browse Projects / Hackathons, employer Internships / Projects, college Internships (project attachments). CV and document downloads mostly use their own handlers (`studentCvViewHandler.js`, `collegeStudentCvViewHandler.js`, `/api/student/documents/view`), which should be checked separately for the same pattern.
- **Not checked:** how object URLs reach the browser on each screen; AWS (same code).
- **Fix idea (not done):** allow only key prefixes the caller may read (e.g. project attachments of postings visible to that user), or replace the generic route with per-feature view handlers that look up the row and check access.

**PH-DOC-01 — FIXED LOCALLY 2026-12-23 — Cortex — restructured to InternSafar context-pack depth**

- **Owner decision:** the InternSafar pack (`internship-portal/docs/ai-context/`) is the intended model.
- **Done 2026-12-23:** `FOLDER_STRUCTURE.md`, `RELATED_WORKSPACE.md`, `CONTEXT_UPDATE.md`, `DECISIONS.md`, `SKILLS_MAP.md`, and `domains/` (product, auth, database, student, employer, college, superadmin, workflow-core, ui-ux, integrations, AI features, API contracts, stack, deployment, push checklist, testing, testing-case-map). Old numbered folders are redirect stubs. Handoff zip: `docs/placementhub-project-cortex.zip`. `AGENTS.md` and the workspace rule require a Cortex update after a code change.

**PH-SEC-05 — UNVERIFIED 2026-12-22 — Repository — screenshot of the Vercel environment variables page is committed to git**

- **What:** `prompts/screencapture-vercel-sandeep-jains-projects-3acde1bd-campus-placement-settings-environment-variables-2026-04-28-19_33_15.pdf` has been tracked since the first app commit (`ced84ae`), so it is in GitHub history.
- **Not checked:** whether any value is visible in it. Vercel masks values on that page by default, so it may show names only. It was deliberately not opened while writing the folder READMEs.
- **If values are visible:** rotate those keys, remove the file, and treat the git history as exposed. If only names are visible: removing it is still tidier, but not urgent.

---

## Disproven (removed from the open list)

Checked on screen. The described problem was not there.

- **PH-UI-01** — Employer **Hiring Pipeline**. **APPLIED**, **SHORTLISTED**, **INTERVIEW**, and **SELECTED** sit inside their boxes.
- **PH-UI-04** — College admin **Interviews** tiles. The gap between **Total Slots**, **Scheduled by TPO**, and **Scheduled by Company** looks even. The tiles were later shortened in height at the user's request; that was a separate change.
- **PH-UI-05** — College admin **Applications**. The eye icon in **Actions** sits inside the card.
- **PH-UI-06** — College admin **Students**. **Computer Science & Engineering** stays in the **Degree** cell. The eye, pencil, and bin icons sit inside the card.
- **PH-UI-08** — College admin **Custom Message Templates**. There is no **Variables** column. The variable-names field stays inside the card. Your later screenshot of the template table also keeps the **Variables** text inside its cell.
- **PH-UI-09** — Employer **Campus Partnerships**. The eye icon and **Use campus** sit inside the **Campus Directory** table.
- **PH-UI-19** — Student **Inbox & alerts**. The star on each alert sits inside the card.
- **PH-UI-20** — Employer settings. The line reads "All 7 approved colleges can receive internships."
- **PH-UI-22** — Login **Contact support**. The phone reads "+91 80000 12345".
- **PH-UI-29** — Employer **Interview Scheduling** and **Alumni Interview Scheduling**. **College / campus** shows "Birla Institute of Technology, Pilani (Demo)" in full.
- **PH-UI-10** — Employer **Startup seed funding**, wide window. **Inquire** sits inside the card.
- **PH-UI-12** — Super Admin **Error logs**, wide window. The eye icon in **Actions** sits inside the table. **Route** stays in its cell.
- **PH-UI-25** — Employer dashboard and **Employer settings**, wide window. **Help** does not cover **View All Pipeline** or **Save**.
- **PH-UI-27** — Employer dashboard and Super Admin **Placement listings**. The number tiles are ordinary light cards, not black typewriter tiles.
- **PH-UI-28** — College admin **Students**, wide window. The search hint reads "Search by name, roll, batch, or degree…" in full. The search icon is a normal size.

## Fixed on 2026-10-10 (kept here so the gap history is complete)

**PH-UI-F01 — FIXED 2026-10-10 — Student — Browse Drives month filter cut off**
- **Go to:** Home → **Opportunities** → **Browse Drives**. Click the month filter ("Any month").
- **Was:** the month grid was cut off inside the filter card. **Now:** it opens fully above the page. See Implementation Log 2026-10-10 (BUG-009).

**PH-UI-03 — FIXED 2026-10-10 — College admin — Upcoming Slots (Interview Scheduling)**
- **Go to:** Home → **Evaluation & Selection** → **Interview Scheduling** → **Scheduling** tab → **Upcoming Slots** card.
- **Was:** Owner and the pencil/bin buttons sat past the card's right edge. **Now:** they stay inside the card at every width. See Implementation Log 2026-10-10.

**PH-UI-F02 — FIXED 2026-10-10 — College admin — Employers list repeated as cards after row 31**
- **Go to:** Home → **Employers & Partnerships** → **Employers**.
- **Was:** after the 31st row, the same employers appeared again as cards, which looked like an unannounced switch to card view. **Now:** the table ends at row 31, followed by the footer. See Implementation Log 2026-10-10 (BUG-010).

**PH-OPS-09 - OPEN 2026-12-30 - Platform - `tenants.short_code` has no migration in the repo**
- **Found:** while testing student import on a database built from `db/schema.sql` plus `db/migrations/`. Every import failed with `column "short_code" does not exist`.
- **Why it matters:** student import, system IDs and the assessment screens read `tenants.short_code`. The live databases have the column, so nothing is broken there. A new database built from the repo does not have it.
- **Next step:** confirm the column on AWS in the Phase 0 schema compare (`work/2026-12-30-aws-full-catchup/`), then add a migration that adds it with `IF NOT EXISTS`. No backfill is needed.
