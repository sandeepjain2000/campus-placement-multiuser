# Domain: Product

## Responsibility

What Placement Hub is: roles, core concepts and journeys.

## Central sources

| Path | Role |
|------|------|
| `docs/product/placementhub-functionality.md` | Maintained product manual |
| `PRODUCT.md`, `DESIGN.md` | Purpose, users, brand tone, design principles |
| `domains/workflow-core.md` | Placement lifecycle |

## Confirmed behaviour

Placement Hub connects students, college placement offices, and employers on one multi-tenant system. A super admin operates the platform.

The maintained description of roles, features, and journeys is:

`docs/product/placementhub-functionality.md`

Do not paste that manual into Cortex. Open it when the task needs product behaviour. Root `PRODUCT.md` holds purpose, users and brand tone; `DESIGN.md` holds the design principles.

## Summary for orientation

| Concept | Meaning in the code |
|---|---|
| Tenant | A college (`tenants`). College staff, students and college settings are scoped to one tenant |
| Group tenant | A college group; students can carry an affiliation (migration 004) |
| Employer tie-up | `employer_approvals` row per employer + college. An employer can post to a college only after that college approves the tie-up |
| Posting | `job_postings` (jobs, internships, projects, hackathons, alumni jobs). `job_posting_visibility` holds one approval per target college |
| Drive | `placement_drives`: campus recruitment event requested by an employer and run by the college |
| Application | `applications` (jobs/drives) and `program_applications` (internships, projects, hackathons) |
| Offer | `offers`; one `is_latest` per student + posting. College rules decide what a student may still apply to after an offer |
| Assessment | Employer hiring rounds imported from a sheet (staged → committed), visible to the college |
| Alumni | Students with `is_alumni`; alumni-only jobs need college approval (migrations 074–078) |
| Placement committee | Read-only college staff role (`placement_committee`), per tenant, limited to overview, getting started, students and applications (migrations 100–101) |

## Journeys (short)

1. **Onboarding:** college or employer registers → verifies email → super admin approves (`is_active`, `registration_approved_at`) → can sign in. Students are created by their college (single add or CSV) and get a welcome email.
2. **Posting:** employer creates a posting → picks campuses with an approved tie-up → each college approves its visibility → students of that college see it.
3. **Applying:** student completes required profile fields → picks a CV → applies (apply gate checks eligibility: batch/pass-out year, CGPA, backlogs, program, offer rules).
4. **Hiring:** employer moves applications through rounds / assessments / interviews → issues offers → student accepts or declines; college sees outcomes.
5. **Operations:** super admin manages settings, email templates, help content, proxy login and audit.

## AI features (each has a notice, limits and a local fallback)

| Feature | Where | Ops note |
|---|---|---|
| AI opportunity search | Student browse pages | `ai-opportunity-search.md` |
| CV review (AI Resume Strength Review) | Student My CVs | `resume-strength-review.md` |
| Suggest Skills | Student My Profile | `skill-suggest.md` |
| Help Chat | Help widget (public, also on sign-in) | `help-chat.md` (corpus rules, PH-SEC-03) |

Public marketing site `https://placementhub.online/` is a separate homepage. It is not this Next.js app. The app runs on the subdomain `https://app.placementhub.online/` on AWS, and on Vercel.
