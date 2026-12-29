# Domain: Suggest Skills

## Responsibility

Student My Profile → Skills → "Extract skills" (keyword) or "Use AI". Suggestions are **not saved**: they are added to the skill tags and the student saves the profile as usual.

## Central sources

| Path | Role |
|------|------|
| `src/lib/skillSuggest/service.js` | Pipeline |
| `src/lib/skillSuggest/aiSuggest.js` | Prompt, DeepSeek call, evidence check |
| `src/lib/skillSuggest/config.js` | Env-only server config |
| `src/lib/skillSuggest/notice.js` | Student text and notice version |
| `src/lib/skillDictionary/` | Keyword source |
| `src/app/api/student/profile/suggest-skills/route.js` | API |
| `src/components/student/SuggestSkillsDialog.jsx`, `SkillSuggestionsPanel.jsx` | UI |
| `src/app/api/admin/settings/skill-dictionary/` | Admin Skill Dictionary |

## Pipeline

```mermaid
flowchart TD
  I[Input] --> N[Notice, AI only]
  N --> A[Per-student allowance]
  A --> O[One run at a time]
  O --> R[Read CV or profile]
  R --> K[Keyword match from Skill Dictionary]
  K --> D[Optional DeepSeek step]
  D -->|AI failure| K2[Fall back to keyword result]
  D -->|ok| M[Merge]
  K2 --> M
  M --> U[Suggestions on the profile form]
```

## Confirmed behaviour

- Replaced the old route that sent profile/CV text to the NVIDIA/OpenAI chain without a notice and could not read PDFs (PH-SEC-02).
- Notice version `skills-v2-2026-12-23`. AI runs only when that exact version is listed in `SKILL_SUGGEST_AI_APPROVED_NOTICE`.
- Before deploying the new notice, set `SKILL_SUGGEST_AI_APPROVED_NOTICE` to include `skills-v2-2026-12-23`.
- Env names: `DEEPSEEK_API_KEY`, `DEEPSEEK_API_BASE_URL`, `SKILL_SUGGEST_MODEL`, `SKILL_SUGGEST_AI_ENABLED`, `SKILL_SUGGEST_AI_APPROVED_NOTICE`, `SKILL_SUGGEST_AI_TIMEOUT_MS`, `SKILL_SUGGEST_MAX_AI_CHARS`, `SKILL_SUGGEST_PER_HOUR` / `_PER_DAY`, `SKILL_SUGGEST_AI_PER_HOUR` / `_AI_PER_DAY`.
- A suggested skill must be supported by the text.
- Posting skills and other students' skills are not used as keyword terms.
- Since 2026-12-29 (on Vercel) Skill Insights also reads the dictionary through `getSkillDictionary()` and the shared naming helpers in `src/lib/suggestSkillsFromResume.js`. Changing an alias also changes how insights group skills. Insights uses no part of this pipeline and writes nothing (`src/lib/skillInsights/skills.js`).

## Constraints

- Nothing here logs, stores or returns CV text, provider output or key details.
- Changing the consent text requires a new notice version.

## Related domains

student, integrations, resume-strength-review.

## Inspect before modifying

`src/lib/skillSuggest/` and the suggest-skills route.
