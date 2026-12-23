# `src/lib/resumeReview/` — AI Resume Strength Review (CV review)

Student "Review this CV" on My CVs. Checks an active PDF/DOCX for best practices, spelling/grammar and missing details and shows issue counts. **No score, no rewriting.** The local check works without AI; the AI part runs only when its switches, the approved notice and a key are all present. Spec: workspace `.kiro/specs/ai-resume-strength-review/` (file headers cite its design §s and requirement IDs).

Ops (env names, limits, measured quality, retention, release checklist): `docs/project-cortex/domains/resume-strength-review.md`. Product summary: product manual §7.3c.

## Flow (`runReview.js`)

```text
POST /api/student/cv-review/[cvId]   (session + student + owns the CV)
  → effectiveConfig.js   env gates + super admin settings (platform settings cache)
  → limits.js            per-student allowance, one review at a time, AI concurrency cap
  → loadReviewContext.js load the owned active CV (read only)
  → extractInChild.js → extractChild.mjs   text extraction in a child process (docxZipGuard.js first)
  → normalizeText.js     clean-up + section detection
  → localChecks.js       deterministic checks on the full text (spellingStyles, termAllowList, phonePatterns)
  → redact.js            remove identifiers BEFORE anything leaves the server
  → deepseekReviewClient.js + aiPrompt.js → aiSchema.js + rewriteGuard.js   (AI part, optional)
  → assembleReview.js    merge local + AI findings into fixed messages (messages.js)
  → storedReview.js      save latest review per CV (student_cv_reviews, migration 121)
```

| File | Role |
|---|---|
| `config.js`, `effectiveConfig.js`, `adminSettings.js` | Env (`RESUME_REVIEW_*`, `DEEPSEEK_API_KEY`) + super admin switches (Settings → CV Review tab, `/api/admin/settings/resume-review`) |
| `notice.js` | Student notice text and version (`cvreview-v5-2026-12-23`, local only). AI needs `RESUME_REVIEW_AI_APPROVED_NOTICE` to include that version |
| `storedReview.js`, `storedReviewTable.js` | Latest review per CV. Kept while the CV is active; deleted when the CV is archived (`studentCvPatchHandler.js`) or by cascade on permanent delete. No expiry, no clean-up job (Option A, 2026-12-16) |
| `usage.js`, `usageSummary.js` | Metadata-only usage counters (hourly rows in `platform_error_logs`), shown in the admin tab via `/api/admin/resume-review/usage` |

Tests: `__tests__/`. Quality eval on synthetic CVs: `qa/resume-review-eval/run-eval.mjs`.

## Rules

- **Redact before any external call.** Never send unredacted CV text, names, phone numbers or emails to the AI.
- Never log, store or return raw CV text or raw provider output. Stored findings are validated, fixed-message, bounded quotes only.
- **Migration order** for retention: 121 → 122 before the code deploy; post-deploy `db/migrations/post-deploy/123_drop_cv_reviews_expires_at.sql` only after the new code is verified (dropping the column first breaks My CVs on old code). Status per environment: Known Gaps PH-OPS-02 and the ops note.
- Changing notice text means bumping the notice version and the env value that approves it.
