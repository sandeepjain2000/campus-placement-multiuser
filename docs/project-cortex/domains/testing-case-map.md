# Testing — every main-workbook case and its recorded status

Generated 2026-12-23 from `qa/data/placementhub_test_cases.json` and `qa/data/placementhub_test_results.json`. Status is what those files hold now. Runners and commands: `domains/testing.md`.

The main suite JSON holds **271** cases. Delta sheets 06–10 are separate (`qa/data/placementhub_delta_cases.json` still lists only the original `TC-D*` rows). `docs/test-cases/README.md` describes the main workbook as 313 cases; this map follows the JSON.

Since 2026-12-23, `qa/runners/manualOnlyGuard.mjs` turns a **Pass** whose only evidence is a page load into **Not Run** (PH-QA-02).

Regenerate this map from those two JSON files after a runner updates results. Do not regenerate the workbook itself.

| Sheet | Cases | Pass | Fail | Blocked | Not Run |
|---|---|---|---|---|---|
| 01 Auth & Access | 28 | 7 | 1 | 2 | 18 |
| 02 Student | 35 | 4 | 1 | 13 | 17 |
| 03 Employer | 41 | 6 | 0 | 20 | 15 |
| 04 College Admin | 44 | 1 | 0 | 20 | 23 |
| 05 Super Admin | 19 | 0 | 0 | 8 | 11 |
| 06 Partnerships | 5 | 0 | 0 | 5 | 0 |
| 07 Drives | 5 | 1 | 0 | 2 | 2 |
| 08 Jobs Internships Projects | 5 | 0 | 0 | 2 | 3 |
| 09 Applications Pipeline | 5 | 0 | 0 | 4 | 1 |
| 10 Assessments | 6 | 0 | 0 | 4 | 2 |
| 11 Interviews | 4 | 0 | 0 | 2 | 2 |
| 12 Offers | 4 | 0 | 0 | 2 | 2 |
| 13 Placement Rules FCFS | 7 | 0 | 0 | 3 | 4 |
| 14 Alerts Notifications | 11 | 0 | 0 | 2 | 9 |
| 15 Communication | 5 | 0 | 0 | 3 | 2 |
| 16 Mentorship | 4 | 0 | 0 | 4 | 0 |
| 17 Alumni | 3 | 0 | 0 | 1 | 2 |
| 18 Engagement Calendar | 4 | 0 | 0 | 3 | 1 |
| 19 Reports Audit Export | 5 | 0 | 0 | 2 | 3 |
| 20 CVs Documents Storage | 5 | 1 | 0 | 1 | 3 |
| 21 Multi-tenant Security | 6 | 1 | 0 | 0 | 5 |
| 22 Mobile UI | 5 | 0 | 0 | 0 | 5 |
| 23 Error Handling Logging | 5 | 0 | 0 | 0 | 5 |
| 24 Marketplace Help Feedback | 5 | 1 | 0 | 0 | 4 |
| 25 Sandbox Demo QA | 5 | 0 | 0 | 1 | 4 |


## 01 Auth & Access

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-01-001 | Sign-in | Candidate | Pass |
| TC-01-002 | Sign-in | Candidate | Pass |
| TC-01-003 | Sign-in | Candidate | Pass |
| TC-01-004 | Sign-in | Candidate | Not Run |
| TC-01-005 | Sign-in | Candidate | Pass |
| TC-01-006 | Sign-in | Manual | Not Run |
| TC-01-007 | Sign-in | Candidate | Not Run |
| TC-01-008 | Sign-in | Manual | Not Run |
| TC-01-009 | Sign-in | Manual | Not Run |
| TC-01-010 | Sign-out | Candidate | Pass |
| TC-01-011 | Password reset | Manual | Not Run |
| TC-01-012 | Password reset | Manual | Not Run |
| TC-01-013 | Password reset | Manual | Not Run |
| TC-01-014 | Registration | Manual | Not Run |
| TC-01-015 | Registration | Manual | Not Run |
| TC-01-016 | Registration | Manual | Not Run |
| TC-01-017 | Registration | Candidate | Fail |
| TC-01-018 | Session | Candidate | Pass |
| TC-01-019 | Session | Candidate | Pass |
| TC-01-020 | Session | Manual | Not Run |
| TC-01-021 | Landing | Candidate | Not Run |
| TC-01-022 | Landing | Manual | Blocked |
| TC-01-023 | Mobile nav | Manual | Blocked |
| TC-01-024 | Session | Candidate | Not Run |
| TC-01-025 | Session | Manual | Not Run |
| TC-01-026 | Security | Candidate | Not Run |
| TC-01-027 | Password reset | Candidate | Not Run |
| TC-01-028 | Session | Manual | Not Run |

## 02 Student

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-02-001 | Dashboard | Candidate | Pass |
| TC-02-002 | Profile | Candidate | Not Run |
| TC-02-003 | Profile | Candidate | Not Run |
| TC-02-004 | Profile | Candidate | Not Run |
| TC-02-005 | Documents | Manual | Pass |
| TC-02-006 | Documents | Manual | Blocked |
| TC-02-007 | Documents | Manual | Blocked |
| TC-02-008 | Browse drives | Candidate | Blocked |
| TC-02-009 | Browse drives | Manual | Blocked |
| TC-02-010 | Browse jobs | Candidate | Not Run |
| TC-02-011 | Browse internships | Candidate | Not Run |
| TC-02-012 | Browse projects | Manual | Blocked |
| TC-02-013 | Browse hackathons | Manual | Not Run |
| TC-02-014 | Apply | Candidate | Blocked |
| TC-02-015 | Apply | Manual | Blocked |
| TC-02-016 | Apply | Candidate | Blocked |
| TC-02-017 | Apply | Manual | Not Run |
| TC-02-018 | My Applications | Candidate | Not Run |
| TC-02-019 | Interviews | Manual | Not Run |
| TC-02-020 | Offers | Manual | Not Run |
| TC-02-021 | Offers | Manual | Not Run |
| TC-02-022 | Offers | Manual | Not Run |
| TC-02-023 | Calendar | Manual | Not Run |
| TC-02-024 | Mentorship | Manual | Pass |
| TC-02-025 | Mentorship | Manual | Blocked |
| TC-02-026 | Clarifications | Manual | Blocked |
| TC-02-027 | Alerts | Candidate | Not Run |
| TC-02-028 | Data export | Manual | Not Run |
| TC-02-029 | Alumni | Manual | Not Run |
| TC-02-030 | Feedback | Manual | Not Run |
| TC-02-031 | Apply | Candidate | Blocked |
| TC-02-032 | Documents | Candidate | Pass |
| TC-02-033 | Documents | Candidate | Fail |
| TC-02-034 | Apply | Manual | Blocked |
| TC-02-035 | Apply | Candidate | Blocked |

## 03 Employer

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-03-001 | Dashboard | Candidate | Pass |
| TC-03-002 | Profile | Manual | Blocked |
| TC-03-003 | Partnerships | Candidate | Blocked |
| TC-03-004 | Partnerships | Manual | Pass |
| TC-03-005 | Partnerships | Candidate | Pass |
| TC-03-006 | Drives | Candidate | Pass |
| TC-03-007 | Drives | Manual | Blocked |
| TC-03-008 | Drives | Manual | Not Run |
| TC-03-009 | Internships | Candidate | Blocked |
| TC-03-010 | Jobs | Manual | Not Run |
| TC-03-011 | Projects | Manual | Blocked |
| TC-03-012 | Hackathons | Manual | Blocked |
| TC-03-013 | Applications | Candidate | Not Run |
| TC-03-014 | Applications | Manual | Blocked |
| TC-03-015 | Assessments CSV | Manual | Blocked |
| TC-03-016 | Assessments CSV | Manual | Blocked |
| TC-03-017 | Assessments CSV | Manual | Not Run |
| TC-03-018 | Assessments CSV | Manual | Not Run |
| TC-03-019 | Assessments Online | Manual | Blocked |
| TC-03-020 | Assessments | Manual | Not Run |
| TC-03-021 | Hiring Results | Manual | Not Run |
| TC-03-022 | Interviews | Manual | Not Run |
| TC-03-023 | Interviews | Manual | Not Run |
| TC-03-024 | Offers | Manual | Blocked |
| TC-03-025 | Offers | Manual | Blocked |
| TC-03-026 | Offers | Manual | Not Run |
| TC-03-027 | Alumni jobs | Manual | Blocked |
| TC-03-028 | Alumni assessment | Manual | Blocked |
| TC-03-029 | Mentorship | Manual | Blocked |
| TC-03-030 | Guest needs | Manual | Not Run |
| TC-03-031 | Sponsorships | Manual | Blocked |
| TC-03-032 | Seed funding | Manual | Not Run |
| TC-03-033 | Calendar | Manual | Not Run |
| TC-03-034 | Clarifications | Manual | Not Run |
| TC-03-035 | Templates | Manual | Blocked |
| TC-03-036 | Alerts | Manual | Not Run |
| TC-03-037 | Marketplace | Manual | Pass |
| TC-03-038 | Assessments CSV | Manual | Blocked |
| TC-03-039 | Assessments CSV | Candidate | Pass |
| TC-03-040 | Applications | Manual | Blocked |
| TC-03-041 | Drives | Candidate | Blocked |

## 04 College Admin

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-04-001 | Dashboard | Candidate | Not Run |
| TC-04-002 | Settings | Manual | Blocked |
| TC-04-003 | Academic year | Manual | Not Run |
| TC-04-004 | Students list | Candidate | Not Run |
| TC-04-005 | Students import | Candidate | Not Run |
| TC-04-006 | Students import | Manual | Blocked |
| TC-04-007 | Students import | Candidate | Not Run |
| TC-04-008 | Students import | Candidate | Not Run |
| TC-04-009 | Students import | Candidate | Blocked |
| TC-04-010 | Students | Manual | Blocked |
| TC-04-011 | Students | Manual | Not Run |
| TC-04-012 | Students | Manual | Not Run |
| TC-04-013 | Students | Manual | Not Run |
| TC-04-014 | Enrollment key | Manual | Not Run |
| TC-04-015 | Employers | Candidate | Blocked |
| TC-04-016 | Employers | Candidate | Blocked |
| TC-04-017 | Employers | Manual | Not Run |
| TC-04-018 | Drives | Candidate | Blocked |
| TC-04-019 | Drives | Manual | Blocked |
| TC-04-020 | Visibility | Candidate | Blocked |
| TC-04-021 | Visibility | Manual | Blocked |
| TC-04-022 | Applications | Manual | Not Run |
| TC-04-023 | Offers | Manual | Not Run |
| TC-04-024 | Hiring Assessment | Manual | Not Run |
| TC-04-025 | Interviews | Manual | Not Run |
| TC-04-026 | Placement rules | Manual | Blocked |
| TC-04-027 | Placement rules | Manual | Not Run |
| TC-04-028 | Placement rules | Manual | Not Run |
| TC-04-029 | Placement rules | Manual | Not Run |
| TC-04-030 | Reports | Manual | Blocked |
| TC-04-031 | Audit | Candidate | Not Run |
| TC-04-032 | Audit | Manual | Not Run |
| TC-04-033 | Clarifications | Manual | Blocked |
| TC-04-034 | Mentorship | Manual | Blocked |
| TC-04-035 | Mentorship | Manual | Blocked |
| TC-04-036 | Calendar/Events | Manual | Blocked |
| TC-04-037 | Guest faculty | Manual | Not Run |
| TC-04-038 | Sponsorships | Manual | Pass |
| TC-04-039 | Logo | Manual | Blocked |
| TC-04-040 | Committee | Manual | Not Run |
| TC-04-041 | Students import | Candidate | Blocked |
| TC-04-042 | Placement rules | Manual | Not Run |
| TC-04-043 | Employers | Manual | Blocked |
| TC-04-044 | Students import | Candidate | Blocked |

## 05 Super Admin

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-05-001 | Dashboard | Candidate | Not Run |
| TC-05-002 | Colleges | Candidate | Not Run |
| TC-05-003 | Colleges | Manual | Blocked |
| TC-05-004 | Colleges | Manual | Blocked |
| TC-05-005 | Employers | Candidate | Not Run |
| TC-05-006 | Users | Candidate | Not Run |
| TC-05-007 | Users | Manual | Blocked |
| TC-05-008 | Onboarding | Manual | Blocked |
| TC-05-009 | Onboarding | Manual | Blocked |
| TC-05-010 | Onboarding | Manual | Blocked |
| TC-05-011 | Listings | Manual | Not Run |
| TC-05-012 | Archived students | Manual | Not Run |
| TC-05-013 | Error logs | Manual | Not Run |
| TC-05-014 | Error logs | Manual | Not Run |
| TC-05-015 | Email logs | Manual | Not Run |
| TC-05-016 | Audit | Manual | Not Run |
| TC-05-017 | Feedback | Manual | Not Run |
| TC-05-018 | Settings | Manual | Blocked |
| TC-05-019 | Isolation | Manual | Blocked |

## 06 Partnerships

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-06-001 | Lifecycle | Manual | Blocked |
| TC-06-002 | Lifecycle | Manual | Blocked |
| TC-06-003 | Directory | Manual | Blocked |
| TC-06-004 | Scope | Candidate | Blocked |
| TC-06-005 | Multi-campus | Manual | Blocked |

## 07 Drives

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-07-001 | Create | Candidate | Pass |
| TC-07-002 | Lifecycle | Manual | Not Run |
| TC-07-003 | Venue | Manual | Not Run |
| TC-07-004 | Eligibility | Manual | Blocked |
| TC-07-005 | Apply window | Manual | Blocked |

## 08 Jobs Internships Projects

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-08-001 | Visibility | Candidate | Not Run |
| TC-08-002 | Visibility | Manual | Blocked |
| TC-08-003 | Edit | Manual | Not Run |
| TC-08-004 | Deadline | Manual | Blocked |
| TC-08-005 | Campus multi | Manual | Not Run |

## 09 Applications Pipeline

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-09-001 | Status | Manual | Not Run |
| TC-09-002 | Status | Manual | Blocked |
| TC-09-003 | Filters | Manual | Blocked |
| TC-09-004 | Export | Manual | Blocked |
| TC-09-005 | Concurrency | Manual | Blocked |

## 10 Assessments

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-10-001 | CSV | Manual | Blocked |
| TC-10-002 | CSV | Manual | Blocked |
| TC-10-003 | Online | Manual | Not Run |
| TC-10-004 | Lock | Manual | Blocked |
| TC-10-005 | College mirror | Manual | Not Run |
| TC-10-006 | No email | Manual | Blocked |

## 11 Interviews

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-11-001 | Create | Manual | Blocked |
| TC-11-002 | Notify | Manual | Not Run |
| TC-11-003 | Timezone | Manual | Not Run |
| TC-11-004 | Past | Manual | Blocked |

## 12 Offers

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-12-001 | Create | Manual | Blocked |
| TC-12-002 | Rules | Manual | Not Run |
| TC-12-003 | Letter | Manual | Not Run |
| TC-12-004 | CSV | Manual | Blocked |

## 13 Placement Rules FCFS

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-13-001 | FCFS | Manual | Not Run |
| TC-13-002 | FCFS | Manual | Not Run |
| TC-13-003 | CGPA | Manual | Blocked |
| TC-13-004 | Backlogs | Manual | Blocked |
| TC-13-005 | Season | Manual | Blocked |
| TC-13-006 | FCFS | Manual | Not Run |
| TC-13-007 | Limits | Manual | Not Run |

## 14 Alerts Notifications

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-14-001 | Inbox | Manual | Not Run |
| TC-14-002 | Inbox | Manual | Not Run |
| TC-14-003 | Inbox | Manual | Not Run |
| TC-14-004 | Inbox | Manual | Blocked |
| TC-14-005 | Inbox | Candidate | Not Run |
| TC-14-006 | Inbox | Candidate | Not Run |
| TC-14-007 | Inbox | Manual | Blocked |
| TC-14-008 | Inbox | Candidate | Not Run |
| TC-14-009 | Bell | Manual | Not Run |
| TC-14-010 | Bell | Manual | Not Run |
| TC-14-011 | Mobile back | Manual | Not Run |

## 15 Communication

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-15-001 | Clarifications | Manual | Blocked |
| TC-15-002 | Discussions | Manual | Blocked |
| TC-15-003 | Templates | Manual | Not Run |
| TC-15-004 | Email | Manual | Blocked |
| TC-15-005 | Email | Manual | Not Run |

## 16 Mentorship

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-16-001 | Flow | Manual | Blocked |
| TC-16-002 | Scope | Manual | Blocked |
| TC-16-003 | Scope | Manual | Blocked |
| TC-16-004 | Contrast | Manual | Blocked |

## 17 Alumni

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-17-001 | Nav | Manual | Not Run |
| TC-17-002 | Apply | Manual | Blocked |
| TC-17-003 | Non-alumni | Manual | Not Run |

## 18 Engagement Calendar

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-18-001 | Calendar | Manual | Blocked |
| TC-18-002 | Guest | Manual | Blocked |
| TC-18-003 | Sponsorship | Manual | Blocked |
| TC-18-004 | Seed funding | Manual | Not Run |

## 19 Reports Audit Export

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-19-001 | Reports | Manual | Not Run |
| TC-19-002 | Audit | Manual | Not Run |
| TC-19-003 | Audit | Candidate | Not Run |
| TC-19-004 | Export | Candidate | Blocked |
| TC-19-005 | CSV | Manual | Blocked |

## 20 CVs Documents Storage

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-20-001 | Upload | Manual | Pass |
| TC-20-002 | S3 | Manual | Not Run |
| TC-20-003 | S3 | Manual | Not Run |
| TC-20-004 | Verify | Manual | Blocked |
| TC-20-005 | Default | Manual | Not Run |

## 21 Multi-tenant Security

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-21-001 | Isolation | Candidate | Not Run |
| TC-21-002 | Isolation | Candidate | Pass |
| TC-21-003 | Isolation | Candidate | Not Run |
| TC-21-004 | RBAC | Candidate | Not Run |
| TC-21-005 | RBAC | Candidate | Not Run |
| TC-21-006 | CSRF/Auth | Candidate | Not Run |

## 22 Mobile UI

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-22-001 | Layout | Manual | Not Run |
| TC-22-002 | Layout | Manual | Not Run |
| TC-22-003 | Landing link | Manual | Not Run |
| TC-22-004 | Theme | Manual | Not Run |
| TC-22-005 | Search | Manual | Not Run |

## 23 Error Handling Logging

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-23-001 | API | Manual | Not Run |
| TC-23-002 | API | Manual | Not Run |
| TC-23-003 | Client | Manual | Not Run |
| TC-23-004 | Client | Manual | Not Run |
| TC-23-005 | UX | Manual | Not Run |

## 24 Marketplace Help Feedback

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-24-001 | Help | Manual | Not Run |
| TC-24-002 | Feedback | Manual | Not Run |
| TC-24-003 | Marketplace | Manual | Pass |
| TC-24-004 | Developer | Manual | Not Run |
| TC-24-005 | Guided runner | Manual | Not Run |

## 25 Sandbox Demo QA

| ID | Feature | Automation | Status |
|---|---|---|---|
| TC-25-001 | Demo logins | Manual | Not Run |
| TC-25-002 | Demo purge | Manual | Not Run |
| TC-25-003 | Data tester | Manual | Blocked |
| TC-25-004 | Screen IDs | Manual | Not Run |
| TC-25-005 | Banner | Manual | Not Run |
