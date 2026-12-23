# `src/lib/academicTaxonomy/` — degree and program taxonomy

Platform-wide academic taxonomy (migration 096, `taxonomy_*` tables: degree levels, degrees, discipline categories, disciplines, specializations, academic programs, eligibility groups). Colleges choose which programs they offer; students and posting eligibility map to it.

| File | Role |
|---|---|
| `seedData.js` | Engineering-first defaults for Indian colleges. Loaded by `npm run seed:academic-taxonomy` (`scripts/seed_academic_taxonomy.js`) after migration 096 |
| `queries.js` | DB reads, `programFilterSql()` for a college's enabled programs; re-exports the mapping helpers |
| `mapProgram.js` | Client-safe: program → student profile fields, student → eligibility group code |
| `tenantSettings.js` | Parse a college's taxonomy settings (`college_settings`) |

API: `/api/academic-taxonomy` (signed-in read; super admin write). UI: `components/college/AcademicProgramPicker.jsx`, `AcademicTaxonomySettingsPanel.jsx`, `components/employer/EligibilityGroupPicker.jsx`.

PH-UI-31 (fixed 2026-12-18, Vercel only): the college student form no longer stars Academic program as required; Department alone is enough.
