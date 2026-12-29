# `src/lib/skillInsights/` — Skill Insights

Read-only aggregate figures for **Career Services → Skill Insights** (students and alumni) and **Insights → Skill Demand** (college admins, `/dashboard/college/skill-demand`). On Vercel since 2026-12-29. Spec: workspace `.kiro/specs/popular-skills-insights/`. Calculation rules: `docs/project-cortex/domains/student.md` and `domains/college.md`.

APIs: `GET /api/student/skill-insights`, `GET /api/college/reports/skills`. UI: `src/components/skillInsights/`. No table, migration, AI call or cache of results.

| File | Role |
|---|---|
| `config.js` | Periods, opportunity types, thresholds and limits. Client-safe. Type lists mirror `studentAlumni.js`; a test keeps them equal |
| `filters.js` | Parses query parameters. Bad values 400, the other audience's types 403 |
| `data.js` | Four scoped SELECTs. Predicates are strict, so a missing column fails the request |
| `skills.js` | Maps tags to keys with the shared helpers in `../suggestSkillsFromResume.js` and the Skill Dictionary |
| `analytics.js` | Pure calculation: relevance (shared eligibility helpers), linked-record merge, demand, coverage, priorities |
| `response.js` | Allow-listed response bodies, headers and `showTestDataNotice` (off while `SHOW_TEST_DATA_NOTICE` is false) |
| `display.js` | Client-safe formatting and CSV rows |

## Rules

- Keep every statement a SELECT. Do not call `getOrCreateStudentProfileId` or offer reconciliation from here.
- Evaluate all thresholds after filtering. Withheld coverage and priorities must not leave the server.
- Responses carry aggregates only: no ids, titles, employer names or student names.
- Expected outcomes are 200 with a `state`. Never use `unavailable`, `success` or `ok` fields.

Tests: `__tests__/`. `sqlShadow.pg.test.js` runs only with `PH_SKILL_INSIGHTS_SQL_CHECK=1`. `goldenFixtures.test.js` pins `qa/fixtures/skill-insights/` (regenerate with `PH_WRITE_SKILL_FIXTURES=1`).
