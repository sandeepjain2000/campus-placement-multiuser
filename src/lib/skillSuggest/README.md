# `src/lib/skillSuggest/` — Suggest Skills (student profile)

Student My Profile → Skills → "Extract skills" (keyword) or "Use AI". Suggestions are **not saved**: they are added to the skill tags and the student saves the profile as usual. Replaced the old route that sent profile/CV text to the NVIDIA/OpenAI chain without a notice and could not read PDFs (PH-SEC-02; old `extractResumeText.js` and `suggestSkillsFromResumeOpenai.js` are deleted). Spec: workspace `.kiro/specs/skill-dictionary-management/`.

| File | Role |
|---|---|
| `service.js` | Order: input → notice (AI only) → per-student allowance → one run at a time → read CV/profile → keyword match (Skill Dictionary) → optional DeepSeek step (own allowance, redaction, evidence check) → merge. AI failure always falls back to the keyword result |
| `aiSuggest.js` | Prompt, DeepSeek call, evidence check (a suggested skill must be supported by the text) |
| `config.js` | Env-only config (server side): `DEEPSEEK_API_KEY`, `DEEPSEEK_API_BASE_URL`, `SKILL_SUGGEST_MODEL` (default `deepseek-flash`), `SKILL_SUGGEST_AI_ENABLED` (emergency off), `SKILL_SUGGEST_AI_APPROVED_NOTICE`, `SKILL_SUGGEST_AI_TIMEOUT_MS`, `SKILL_SUGGEST_MAX_AI_CHARS`, `SKILL_SUGGEST_PER_HOUR` / `_PER_DAY`, `SKILL_SUGGEST_AI_PER_HOUR` / `_AI_PER_DAY` |
| `notice.js` | Student text and `SKILL_SUGGEST_NOTICE_VERSION` (`skills-v2-2026-12-23`). AI runs only when that exact version is listed in `SKILL_SUGGEST_AI_APPROVED_NOTICE`; changing the consent text ⇒ bump the version |

API: `POST /api/student/profile/suggest-skills`. UI: `components/student/SuggestSkillsDialog.jsx`, `SkillSuggestionsPanel.jsx`. Keyword source: `../skillDictionary/`. Tests: `__tests__/`.

Rules: nothing here logs, stores or returns CV text, provider output or key details. Posting skills and other students' skills are deliberately not used as keyword terms.
