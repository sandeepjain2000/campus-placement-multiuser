# `src/lib/skillDictionary/` — Skill Dictionary Management

The keyword list Suggest Skills matches against. Super admin edits it in Settings → Skill Dictionary (`components/admin/SkillDictionarySettingsTab.jsx`, `/api/admin/settings/skill-dictionary` and `/test`). Spec: workspace `.kiro/specs/skill-dictionary-management/`.

| File | Role |
|---|---|
| `rules.js` | Pure validation, conflicts, warnings, change diff. No DB, env or I/O |
| `store.js` | Load for Suggest Skills via the platform settings cache (30 s per instance; patterns rebuilt only on version change). Save is one atomic statement guarded by the stored version the admin loaded; clears this instance's cache |
| `adminView.js` | Super admin view state (reads the DB directly so it always shows what is saved) |

Stored in `platform_settings.settings.skillDictionary`. Nothing stored or unreadable ⇒ the built-in dictionary. Touches no student, employer or job data. Since 2026-12-29 (on Vercel) `../skillInsights/` also reads it to combine spellings of one skill. Tests: `__tests__/`.
