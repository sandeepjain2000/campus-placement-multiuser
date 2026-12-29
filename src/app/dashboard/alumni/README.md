# `dashboard/alumni/` — alumni job surfaces

Alumni are **students** (`role = 'student'`) whose `student_profiles.is_alumni` is true. The JWT carries `isAlumni`; server code that must be exact re-reads it from the database (`src/lib/studentAlumniServer.js`) because the token can lag a profile change.

| Page | Folder | What it is |
|---|---|---|
| Browse Alumni Jobs | `jobs/` | Re-exports `../student/jobs/page` (lateral job list from `/api/student/program-opportunities`) |
| My Alumni Jobs | `applications/[type]/` (menu link `/dashboard/alumni/applications/jobs`) | Re-exports `../student/applications/[type]/page` |
| Getting Started | `getting-started/` | `GettingStartedPage` with alumni steps |

Path constants live in `src/lib/alumniRoutes.js`. The middleware redirects:

- alumni opening `/dashboard/student/jobs`, `/dashboard/student/applications/jobs` or `/dashboard/student/getting-started` → the alumni equivalents;
- alumni opening `/dashboard/student/clarifications`, drives, internships, projects, hackathons, their applications, internship PPO, internship feedback or mentorship requests → alumni browse jobs (2026-12-23, PH-FN-08);
- non-alumni students opening an alumni job path → the campus equivalent (`campusStudentJobRedirectPath`).

Alumni open **Career Services → Skill Insights** at `/dashboard/student/skill-insights` (on Vercel 2026-12-29). It counts alumni jobs only.

Alumni offers and interviews are limited to alumni jobs. See `docs/project-cortex/domains/student.md`.

Alumni use the same My Profile **Job Preferences** card as campus students, including willingness to travel (shared database 2026-12-26; migration 128 applied) and preferred job types (shared database 2026-12-26; migration 129 applied).

Alumni jobs are published by employers (`/dashboard/employer/alumni/jobs`) and need college approval for each campus (migrations 074–078). Lateral job types and salary label rules: `src/lib/studentAlumni.js`, `src/lib/alumniJobPosting.js`.
