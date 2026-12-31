# PlacementHub — Functionality, Features & Flows

**Version:** June 2026 (sandbox / pre-launch)  
**Audience:** Product, engineering, QA, college TPOs, and employer partners  
**Scope:** What the platform does, how roles interact, and the main end-to-end journeys  
**Word export:** [`placementhub-functionality.docx`](placementhub-functionality.docx) — diagrams embedded as PNG (regenerate: `python scripts/md_to_docx.py`; refresh diagrams: `python scripts/md_to_docx.py --force-diagrams`)

---

## 1. What PlacementHub is

PlacementHub is a **multi-tenant campus placement and engagement platform**. It connects three primary audiences on one system:

| Audience | Primary job on the platform |
|----------|-----------------------------|
| **Students** | Discover opportunities, apply, attend interviews, respond to offers |
| **College admins (TPO / placement office)** | Run the placement season, approve employers, enforce rules, coordinate selection |
| **Employers** | Partner with campuses, publish roles and drives, run hiring, record offers |

A **super admin** layer operates the whole platform: onboarding colleges and employers, user support, global settings, and audit visibility.

Beyond core placement, the product supports **internships, short projects, hackathons, alumni hiring, sponsorships, startup seed funding, guest faculty, student mentorship requests, and campus calendars** — so industry engagement and final placements live in one place rather than scattered spreadsheets and email threads.

---

## 2. Multi-tenant model

Every college is a **tenant**. Data is scoped by tenant:

- Students belong to one college tenant.
- Employers are **cross-tenant**: one company account can request tie-ups with many colleges.
- **Employer–campus partnerships** (`employer_approvals`) gate what an employer can see or do for each institute (pending → approved → rejected).
- **Academic years** and **placement season** labels separate batches and reporting across years.

Employers work across **all approved campuses** (campus switcher is disabled; the top bar shows “All campuses”). Per-screen campus dropdowns still exist where a specific campus context is required (assessments, interviews, some exports).

---

## 3. Roles and access

| Role | Signs up via | Home after login |
|------|----------------|------------------|
| **Student** | **Not self-service** — college provisions the master list; student receives login email | Student dashboard |
| **Employer** | `/register` (platform approval may apply) | Employer dashboard |
| **College admin** | `/register` or super-admin onboarding | College dashboard |
| **Super admin** | Provisioned by platform ops | Admin dashboard |

**Alumni students** are flagged on the student account; they see alumni job browse/apply menus instead of campus placement drives.

Navigation is **role-based** (sidebar + full-screen hub). Alerts, data export, and feedback are shared across roles where enabled.

---

## 4. Opportunity types (programs)

PlacementHub treats each program type as a first-class pipeline with its own browse, apply, and application tabs.

| Type | Typical use | Who publishes | College gate |
|------|-------------|---------------|--------------|
| **Placement drives** | On-campus / virtual hiring events linked to roles | Employer requests; college approves | Drive visibility + employer partnership |
| **Jobs** | Full-time, part-time, PPO | Employer publishes to selected campuses | College approves listing visibility per campus |
| **Internships** | Summer / semester internships | Employer | College approves visibility |
| **Short projects** | Portfolio / exposure work | Employer | College approves visibility |
| **Hackathons** | Competitions (optional PPO link) | Employer | College approves visibility |
| **Alumni jobs** | Lateral roles for graduated alumni | Employer | Published to alumni on campus |

**Informal engagement (lightweight, not a hiring pipeline):**

| Type | Typical use | Who initiates | College gate |
|------|-------------|---------------|--------------|
| **Mentorship requests** | Career guidance, domain mentoring, résumé/industry exposure | **Student** posts need | College **approves** before employers see it; employers **volunteer** (no apply/offer pipeline) |

Students apply from **Browse** screens for formal programs; status is tracked under **My Applications** (separate tabs per type). **Mentorship requests** are tracked separately — interest-based matching, not selection or offers. Employers manage listings under **Student Opportunities**; colleges monitor **Applications** and program boards.

---

## 5. Features by role

### 5.1 Student

| Area | Capabilities |
|------|----------------|
| **Profile & documents** | Academic details, skills, resume and proofs; profile completion guidance |
| **Discovery** | Browse drives, jobs, internships, projects, hackathons; placement calendar |
| **Applications** | Apply before deadlines; track status (applied → shortlisted → in progress → selected, etc.) |
| **Job Tracker** | One view of every application across drives, internships, projects, hackathons and (for alumni) alumni jobs: Active, Incomplete (explicitly saved drafts), Outcomes and Withdrawn, with pending offer or PPO responses flagged. Read-only except Resume and Discard on drafts; withdrawing stays in My Applications |
| **CV review** | On My CVs, "Review this CV" checks an active PDF/DOCX for best practices, spelling and grammar, and missing details, with issue counts (no score, no rewriting). Check without AI always available; AI checks only when switched on. See 7.3c |
| **Skill Insights** | Read-only view of the skills most often requested in opportunities approved for the campus, compared with skills recorded on profiles. College admins get a Skill Demand page under Insights. On Vercel 2026-12-29. See 7.3d |
| **Search** | One box on every browse page: keyword search, or describe what you want (AI interprets longer searches after a one-time notice; results always fall back to keyword search). See 7.3b |
| **Selection** | My Interviews; view hiring outcomes where exposed |
| **Offers** | Review and accept/decline per college rules |
| **Communication** | Clarifications (official Q&A batches); alerts; feedback |
| **Mentorship** | Post informal mentorship needs (topic, goals, availability); track college approval and employer volunteers |
| **Compliance** | Eligibility checks (CGPA, backlogs, graduating batch / pass-out year, deadlines); withdrawal flows. A posting's batch year is the year students finish their degree and is matched to the student's graduation year, not the admission year |
| **Privacy** | My data export (where supported) |

### 5.2 Employer

| Area | Capabilities |
|------|----------------|
| **Organization** | Company profile, sponsorships, startup seed funding, campus guest needs |
| **Partnerships** | Request campus tie-ups; track approved / pending / rejected |
| **Publishing** | Internships, placement drives, projects (and jobs via dedicated flows) |
| **Recruitment & selection** | Hiring Results Dashboard (read); Assessment uploads (CSV); Assessment Update Online (write); Assessment map (round labels, legacy) |
| **Pipeline** | Applications; FCFS “unavailable” list; offers (including CSV upload from Offers page) |
| **Operations** | Interview scheduling; events calendar |
| **Communication** | Clarifications, discussions, email templates, feedback |
| **Engagement** | Campus guest needs (respond to college listings); **mentorship requests** (volunteer on approved student posts) |

### 5.3 College admin (TPO)

| Area | Capabilities |
|------|----------------|
| **Partnerships** | Approve/reject employer requests; employer directory |
| **Programs** | Placement drives board; internships; internship results |
| **Students** | Master list, verification, add student, enrollment key |
| **Pipeline** | Campus applications board; offers |
| **Evaluation** | Hiring Assessment (read-only mirror of employer results); interview scheduling |
| **Rules** | Placement rules (CGPA, offer limits, season dates, FCFS, etc.) |
| **Engagement** | Calendar, events, guest faculty & lectures, sponsorships, startup funding |
| **Insights** | Reports, audit reports |
| **Communication** | Clarifications (publish batches), discussions, templates, feedback |
| **Mentorship requests** | Review & approve student posts; moderate visibility to partnered employers |

### 5.4 Super admin

| Area | Capabilities |
|------|----------------|
| **Directory** | Colleges, employers, users, placement listings, archived students |
| **Onboarding** | Pending registrations (college + employer approval queue) |
| **Operations** | Feedback inbox, error logs, email logs, audit reports |
| **Configuration** | Platform settings (SMTP, branding URLs, feature-related globals) |

---

## 6. End-to-end flows

### 6.1 One placement season (all roles)

```mermaid
flowchart LR
  SA[Super admin onboards college & employer]
  CA[College approves employer partnership]
  EM[Employer publishes drive / job]
  CA2[College approves listing visibility]
  ST[Students apply]
  EM2[Employer records assessments & interviews]
  EM3[Employer records offers]
  CA3[College rules enforce limits]
  RPT[Reports & audit]

  SA --> CA --> EM --> CA2 --> ST --> EM2 --> EM3 --> CA3 --> RPT
```

**Narrative:** Platform enables a college and employer → TPO approves the partnership → employer publishes opportunities → college curates visibility → students apply → employer runs selection (CSV/online assessments, interviews) → offers are recorded → college placement rules (e.g. one FT offer, FCFS) apply → leadership closes the season with reports.

Deployments may skip steps (auto-approved employers) or add steps (extra assessments). Role-specific sections below are the day-to-day source of truth.

### 6.2 Student journey

1. **Provisioned** by college (CSV / add student) — receives login email (no self-registration on `/register`).
2. **Sign in**, complete **My Profile** and **Documents**.
3. **Browse** drives, internships, jobs, projects, or hackathons; use **Placement calendar** for dates.
4. **Apply** before each deadline; eligibility enforced (CGPA, backlogs, batch, deadline; branch matching is display-only until taxonomy ships).
5. Track **My Applications** or the **Job Tracker**; respond to **My Interviews** and **Alerts**. Use **Save draft** in the apply dialog to finish an application later (it appears under the tracker's Incomplete tab and is not an application until submitted).
6. Read **Clarifications** from the placement committee.
7. Act on **My Offers** per institute policy.

### 6.3 Employer journey

1. **Register** (or be onboarded by super admin); complete **Company Profile**.
2. **Campus Partnerships** — request tie-ups; wait for college **approved** status.
3. **Publish** internships, drives, projects; select campuses where posting constraints allow.
4. **College approves** job/internship visibility per campus where required.
5. **Recruitment & selection:**
   - Enter results via **Assessment uploads (CSV)** or **Assessment Update Online** (`hiring_result`: Shortlist, Reject, Select, Decline, Withdraw).
   - Review on **Hiring Results Dashboard**; **Submit results** when final.
   - Schedule interviews; review **Applications**.
6. Record **Offers** (UI or CSV from Offers page).
7. Participate in **Clarifications** / **Discussions** when the college publishes threads.

### 6.4 College admin journey

1. Configure **Settings** (season label, policies exposed in product).
2. **Approve employer partnerships** before companies run on campus.
3. Manage **Students** — verify profiles; rotate **Enrollment key** if needed (legacy flows; students are primarily provisioned directly).
4. Curate **Placement drives** / **Internships** visibility.
5. Monitor **Applications** and **Offers**; mirror employer **Hiring Assessment** (read-only).
6. Coordinate **Interview Scheduling** with employers.
7. Publish **Clarifications**; moderate **Discussions**.
8. Enforce **Placement Rules**; export **Reports** / **Audit reports**.

### 6.5 Assessment CSV workflow (employer)

```mermaid
flowchart TD
  A[Select campus + drive/job target] --> B[Export CSV - all campus students]
  B --> C[Fill hiring_result offline]
  C --> D[Upload CSV]
  D --> E{Validation OK?}
  E -->|No| F[Import review - fix rows]
  F --> D
  E -->|Yes| G[Rows committed]
  G --> H[Submit results - locks edits]
  H --> I[Hiring Results Dashboard]
  I --> J[College Hiring Assessment read-only]
```

**Alternative:** **Assessment Update Online** — same data model, inline edits, no file.

Assessment updates are **dashboard-visible**; they do not email students by default.

### 6.6 Student mentorship requests (informal)

Lightweight career mentoring — **not** a placement drive, application pipeline, or offer workflow.

```mermaid
flowchart LR
  ST[Student posts mentorship need]
  CA[College reviews & approves]
  EM[Approved employers volunteer]
  ST --> CA --> EM
```

**Narrative:**

1. **Student** describes what they want (e.g. industry, skills, goals, preferred format, optional time window). No employer listing required.
2. **College** approves, edits, or rejects — keeps posts appropriate and on-brand for the institute.
3. Once approved, **partnered employers** see open requests and **volunteer** (express interest / offer to mentor). Matching is informal: email or in-app handoff, not Select/Offer states.
4. No CGPA/offer-lock side effects unless college configures optional rules later.

**Contrast with formal “mentorship” job postings:** Employers may still publish structured mentorship programs under **Student Opportunities** (apply → track like internships). Student-initiated requests are the inverse: demand-led, college-moderated, volunteer-based.

---

## 7. Key subsystems

### 7.1 Employer–campus partnerships

- Employer requests access from **Campus Partnerships**.
- College approves via **Employer Partnership Requests**.
- Until approved, employer actions for that tenant are blocked or empty at the API layer (`employer_approvals`).
- Employers see a **directory of all colleges** (for requests), not only approved ones.

### 7.2 Job posting visibility

- Employer publishes a job/internship/project to selected campuses.
- Each campus has a **college_status** on visibility (pending / approved / rejected).
- Students only see **approved, published** listings for their tenant.

### 7.3 Placement drives

- Employer **requests** a drive with role details, dates, venue, eligibility.
- College **approves** the drive; students **register/apply**.
- Drive lifecycle includes scheduled, in progress, completed; venue warnings surface when date is near and venue unconfirmed.

### 7.3a Job Tracker

Student and alumni page at `/dashboard/student/tracker` (menu: My Applications, first item). API: `GET /api/student/job-tracker` (read-only). Drafts: `POST /api/student/application-drafts` and `DELETE /api/student/application-drafts/[id]`; table `student_application_drafts` (migration 120).

- **Views by status:** applied is *Awaiting review* and shortlisted / in progress / on hold are *In progress* (both under Active); selected and rejected are Outcomes; withdrawn is its own view. Each application appears once.
- **Selected** shows the formal offer state from the `offers` table, because accepting, declining or expiry of an offer does not change the application status.
- **Needs your action** means a pending offer that has not passed its deadline, or an internship PPO waiting for the student. Responding uses the existing My Offers and PPO pages. No reminders are sent.
- **Drafts** are created only by Save draft. They are not applications, are invisible to employers and colleges, and are removed after a successful submit through the existing apply endpoints. There is no expiry.
- **Withdrawn** shows who withdrew only where the stored data identifies it (student, or employer withdrawing the posting); otherwise plain Withdrawn. The tracker has no Withdraw action and no status-change history.

### 7.3b Opportunity search (keyword and AI)

One search box on Drives, Internships, Alumni Jobs, Projects and Hackathons. Interpret API: `POST /api/student/opportunity-search/interpret` (body: page and typed text only). Operations note: `docs/project-cortex/domains/ai-opportunity-search.md`.

- **Local first:** keyword search, pay, date, eligibility and mode words are understood in the browser and filter the list the page already loaded. With an empty box the page behaves exactly as before.
- **AI only on a longer, descriptive submit**, after a one-time notice that names the provider (DeepSeek). Only the typed text is sent; no user id, profile or résumé. The model returns criteria; it never sees, ranks or writes postings. A fixed scorer ranks the page's own list.
- **Shown to the student:** criteria chips (removable), a "Not applied" note for anything the page cannot filter on, and "Best match" as a sort while a search is active.
- **Safe failure:** rate limit (10 per user per minute), timeout, cancel or a disabled service all fall back to keyword results. Kill switch: `AI_SEARCH_ENABLED=false`; no key means keyword-only.
- **Alumni pay:** alumni salary is annual CTC and is labelled per year. Searches such as "over 8 LPA", "6-10 LPA" or "at least ₹50,000 per month" (converted to per year) filter Alumni Jobs by pay. A band counts if any part of it meets the figure. "More than" and "under" exclude the figure itself; "at least" and "up to" include it. Jobs without a salary are left out and can be included again. A bare figure with no unit or period ("over 50k") shows "Not applied: pay".

### 7.3c CV review (AI Resume Strength Review)

Students and alumni, on My CVs, per active PDF or DOCX CV. Routes: `POST /api/student/cv-review/[cvId]` (body: `stage: 'local' | 'ai'`, `noticeVersion`; legacy `useAi` is mapped) and `GET /api/student/cv-review/[cvId]` (opens the stored latest review). Operations note: `docs/project-cortex/domains/resume-strength-review.md`. Both switches are off by default (`RESUME_REVIEW_ENABLED`, `RESUME_REVIEW_AI_ENABLED`).

- **On demand only:** nothing runs on upload or page load. The dialog shows the notice first; Cancel sends nothing.
- **Check without AI:** local checks on the server (contact details, education, experience of any kind, skills, length, date styles, repeated lines, headings). Fair to freshers: projects, internships, hackathons and volunteering count as experience; CGPA, LinkedIn, GitHub and certifications are never required.
- **With AI (when enabled):** personal identifiers and the student's college are removed first (best effort, not anonymisation); the reply is validated (exact quotes, allowed types, term allow-list, mixed spelling only when both styles appear, no rewritten sentences) before display, and labelled as AI-assisted.
- **Honest coverage:** "No issues found" only when everything was read and every check ran; otherwise "No issues found in the part we could read", "No issues found by the checks that ran" or "Could not check".
- **Replace CV (2026-12-16):** "Replace CV" on each active CV in My CVs and "Upload revised CV" in the review dialog use one endpoint, `POST /api/student/cv-replace/[id]`. The replacement is a new CV row with the same label and default status; the old row is archived in the same transaction, so applications already submitted (which reference the CV row) keep the original file for employers and the college. The old CV's stored review is deleted, unsubmitted drafts move to the new CV, the profile résumé follows the default, and the college Verified badge is cleared (as on every upload). A per-CV college verification starts again for the new file. A byte-identical file changes nothing. Same validation as upload (PDF/DOC/DOCX, 5 MB, magic bytes).
- **One AI review per CV version:** a second AI-assisted review of the same CV is refused (`ai_already_reviewed`) before any file is read; uploading a revised CV gives a fresh standard and AI review.
- **Local first:** PlacementHub's own checks run first; "Enhance review with AI" is a separate step with its own consent panel, shown every time.
- **Limits:** separate allowances per student, set in SuperAdmin → CV review: local 10 per hour / 30 per day, AI 5 per hour / 15 per day by default. No in-memory reuse; each new review reads the file again.
- **Stored latest review (`student_cv_reviews`, one row per CV):** kept while the CV is active, with no expiry and no scheduled clean-up (product retention decision 2026-12-16, not a legal-compliance confirmation). Re-review updates the same row (local part replaced, latest completed AI part kept; a new AI review replaces the AI part). Archiving the CV deletes the review in the same transaction. College archive of a student keeps the reviews (the student is blocked) and SuperAdmin restore brings them back. Permanent deletion of the student cascades.

### 7.3d Skill Insights (on Vercel 2026-12-29)

Students and alumni open **Career Services → Skill Insights** (`/dashboard/student/skill-insights`, `GET /api/student/skill-insights`). College admins open **Insights → Skill Demand** (`/dashboard/college/skill-demand`, `GET /api/college/reports/skills`). Its figures load only on that page. Both are read-only and use no AI. Details: `docs/project-cortex/domains/student.md` and `domains/college.md`.

- **Counted:** skills listed on opportunities approved for the campus in the last 90, 180 or 365 days (default 365), including closed and completed ones. Campus views cover placement drives, internships and projects, with hackathons optional. Alumni see full-time and contract jobs.
- **Minimums:** 10 postings with skills from at least 2 employers after filtering. The top 20 skills are shown with the share of postings asking for each.
- **Profile comparison:** each skill is marked recorded or not recorded in the student's profile. Profile skills are self-reported, and an unrecorded skill is not necessarily absent.
- **Relevance:** campus students default to openings for their branch and batch. Branch limits apply only when the profile has an academic eligibility group; otherwise the page says so.
- **College view:** current students only, filterable by department and graduation batch. Coverage needs 10 students with recorded skills. Possible training priorities also need at least half of them to have recorded skills. A Skill demand CSV export is available. The student-level events table on Reports shows 10 rows per page; the CSV still includes every event.
- **Gated Skill Insights:** a student who has not finished the profile or CV sees Skill Insights wording on the same checklist used by browse. Browse pages keep the listings wording.
- **Test environments:** the sample-data notice and the CSV `Data_note` are hidden for now (2026-12-29). The detection code remains and can be turned back on.
- Emerging skills analytics is deferred.

### 7.4 FCFS (first-come-first-served)


When enabled in college settings, the **first employer to confirm** a student on a track (internship, placement, jobs) blocks other employers from selecting that student on the same track for that campus. **Unavailable (FCFS)** on the employer menu lists students already claimed.

### 7.5 Placement rules (college)

Configurable per tenant, including:

- Offer limits (e.g. max simultaneous offers)
- Minimum CGPA and backlog rules
- Placement season windows
- FCFS enablement
- Academic year scoping on drives and postings

Rules are enforced at apply time and offer time where implemented.

### 7.6 Communication

| Channel | Purpose |
|---------|---------|
| **Alerts** | In-app notifications (applications, approvals, reminders) |
| **Email** | Transactional mail (welcome, selection, password reset, etc.); super-admin **Email logs** |
| **Clarifications** | Official batched Q&A — college publishes questions/answers for employers |
| **Discussions** | Moderated threads where enabled |
| **Email / message templates** | Reusable copy for college and employer outreach |

### 7.7 Data export & audit

- **My data export** — role-scoped self-service downloads where supported.
- **Audit reports** — college and super-admin compliance views.
- CSV export on many tabular screens (applications, assessments, interviews, offers).

### 7.8 Help & feedback

- In-app **Help** widget — natural-language answers from indexed help docs (sync via `npm run qa:sync-help-knowledge`).
- **Feedback** — product feedback routed to admin inbox.
- **Developer Notes** (`/developer`) — QA runbooks, demo APIs, guided runner (password-gated).

---

## 8. Accounts and security (summary)

| Topic | Behavior |
|-------|----------|
| **Student onboarding** | College adds to master list; student signs in with issued credentials — **not** via public student registration |
| **Employer / college signup** | `/register` with captcha; may require super-admin approval before first login |
| **Sessions** | Role-based dashboard access; middleware protects routes |
| **Dev / QA surfaces** | `/developer`, `/data-entry` password-gated; screen ID pills for guided testing (hide in production via env) |
| **Multi-tenant isolation** | Tenant ID on student data; employer campus scope checked on sensitive APIs |

---

## 9. Engagement modules (beyond core placement)

| Module | Employer | College |
|--------|----------|---------|
| **Sponsorships** | Offer sponsorships | View / coordinate |
| **Startup seed funding** | Apply / track | Review campus startups |
| **Campus guest needs** | Respond to lecture needs | **Guest faculty & lectures** — list needs |
| **Mentorship requests** | Volunteer on approved student posts | Review & approve student mentorship needs |
| **Events & calendar** | Employer calendar | College calendar + events |

These share the same tenant and partnership model as hiring but do not replace the application/offer pipeline. **Mentorship requests** are the most informal: no assessments, interviews, or offers — only post → approve → volunteer.

---

## 10. Alumni

- Employers post **alumni jobs** (lateral roles).
- Alumni-flagged students browse **Alumni Jobs** instead of campus placement drives.
- Separate application tabs and interview flows where configured.
- The **Job Tracker** shows alumni job applications (and saved drafts) the same way it shows campus applications for students; alumni never see drives or campus programs there.
- **Alumni Job Assessment Online** on employer menu for alumni hiring updates.

---

## 11. Platform matrix (quick reference)

| Capability | Student | Employer | College | Super admin |
|------------|:-------:|:--------:|:-------:|:-----------:|
| Browse / apply to programs | ✓ | — | monitor | — |
| Publish drives & listings | — | ✓ | approve | listings admin |
| Assessment results entry | view | ✓ CSV/online | read-only | — |
| Interview scheduling | view | ✓ | ✓ | — |
| Offers | accept/decline | ✓ + CSV | monitor | — |
| Placement rules | subject to | — | configure | — |
| Partnership approval | — | request | approve | — |
| User / tenant admin | — | profile | students | ✓ |
| Audit / email logs | export self | export self | audit | ✓ |
| Mentorship requests | post | volunteer | approve | — |

---

### Job alerts (live, email off)

When a college approves a drive, internship or job, eligible students on that campus get an in-app alert linking to Alerts. A Super Admin switches each campus Off, In-app only, or In-app and email (Platform Settings, Job alerts tab). Switching on never alerts earlier approvals. Email is a pilot for at most 3 owner-confirmed recipients, one generic email per person per day, and stays disabled until the owner approves it. Alumni no longer receive the older campus-wide approval broadcast.

## 12. Related documentation

| Document | Use when |
|----------|----------|
| [`docs/help/README.md`](../help/README.md) | Role-specific help markdown (synced from in-app help) |
| [`docs/help/use-case-flows/`](../help/use-case-flows/) | Step-by-step flows per role |
| [`PRODUCT.md`](../../PRODUCT.md) | Product purpose, users, brand tone |
| [`DESIGN.md`](../../DESIGN.md) | UI / design principles |
| [`/developer`](../../src/content/developerNotes.js) | QA playbooks, demo APIs, pending backlog |
| [`docs/help/developer/database-schema.md`](../help/developer/database-schema.md) | Tables and relationships |

---

## 13. Glossary

| Term | Meaning |
|------|---------|
| **TPO** | Training & Placement Officer; college admin role |
| **Tie-up / partnership** | Approved link between employer and college tenant |
| **hiring_result** | Employer assessment outcome: Shortlist, Reject, Select, Decline, Withdraw |
| **FCFS** | First-come-first-served locking of a student on a track per campus |
| **Tenant** | One college instance in the multi-tenant database |
| **Visibility row** | Per-campus approval state for a job posting |
| **Guided Runner** | QA automation that steps through screens using dev screen IDs |
| **Mentorship request** | Student-initiated informal ask for career mentoring; college approves; employers volunteer (not a hiring pipeline) |

---

*This document describes intended product behavior for the current sandbox build. Some help pages may still mention student self-registration with an enrollment key; production provisioning is college-driven. For the latest menu names, use the in-app sidebar or `src/config/dashboardMenu.js`.*
