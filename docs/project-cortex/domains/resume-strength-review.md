# Domain: Resume Strength Review

## Responsibility

Student CV review on My CVs.

## Central sources

| Path | Role |
|------|------|
| `src/lib/resumeReview/` | Review pipeline |
| `src/app/api/student/cv-review/` | API |
| `src/app/api/admin/settings/resume-review/` | Admin switch |

## Confirmed behaviour

Facts only. No secret values. Spec: `.kiro/specs/ai-resume-strength-review/` (workspace root). Last update 2026-12-23.

## What it is
A **Review this CV** button on each active PDF/DOCX CV in My CVs (students and alumni). On demand only. Three categories: Best practices, Spelling and grammar, Missing details, each with an actual issue count. No score, no rewriting, no job matching. Two modes:
- **Check without AI**: deterministic checks on PlacementHub's server only. Nothing leaves the app.
- **Review with AI** (only when the AI switch is on): the text is redacted (name, email, phone, links, IDs, date of birth, PIN, own college) and sent to DeepSeek; the reply is validated (fixed schema, exact quotes, term allow-list, rewrite guard) before display.

Stage C (2026-12-15/16): local checks run first, "Enhance review with AI" is a separate consented step, and the latest review of each CV is stored in `student_cv_reviews` (migration 121). There is no in-memory result reuse any more (`resultCache.js` removed in C3).

## Stored review retention (owner decision 2026-12-16, Option A)
Recorded as an approved product retention decision, **not** as confirmation of legal compliance.
- One row per CV (`student_cv_id` unique). The latest review is kept while the CV is active. **No expiry, no scheduled clean-up, no opportunistic purge, no clean-up log.**
- Re-review updates the same row (newer wins): a local re-review replaces the local part and keeps the latest completed AI part; a new AI review replaces the AI part.
- Archiving a CV (`studentCvPatchHandler.js`) deletes its review in the same transaction. The CV list and stored-review GET join only active CVs.
- College archive of a student keeps the reviews (login and review routes are blocked); SuperAdmin restore brings them back.
- Permanent deletion of the student or CV cascades (`ON DELETE CASCADE`).
- Removed: `GET /api/cron/resume-review-cleanup`, its `vercel.json` cron entry, `maybePurgeExpired` / `runStoredReviewCleanup` / `countExpiredAwaitingDeletion`, the `RESUME_REVIEW_CLEANUP` log context, and the SuperAdmin "expired awaiting deletion" / "last clean-up" rows. `CRON_SECRET` and the semester-rollover cron are unchanged.
- Schema: migration **122** (`db/migrations/122_cv_reviews_expiry_nullable.sql`) makes `expires_at` nullable and drops `idx_student_cv_reviews_expires`; run **before** deploying the new code. Migration **123** (`db/migrations/post-deploy/123_drop_cv_reviews_expires_at.sql`) drops the column; run only **after** the new code is deployed and verified (the old code joins on `rv.expires_at`). 123 refuses to run while `expires_at` is still NOT NULL. Migrations are run by hand with `node scripts/db_exec_sql_file.js <file>`; there is no automatic runner. Since 2026-12-23, 121 and 122 skip their `expires_at` steps when that column is already gone, and 123 stays in `post-deploy/`.
- Notice: storage text is version `cvreview-v3-2026-12-16` (no 180-day or 7-day wording). New AI requests need that version in `RESUME_REVIEW_AI_APPROVED_NOTICE`.
- Storage size: estimated 3–10 KB per review (not measured); validators cap about 55–130 KB; database check 256 KB.
- Status (2026-12-16): **122 applied** to the shared database and **deployed to Vercel** (`deploy.bat`). Verified on Vercel: clean-up route 404, notice v3, CV list and stored-review GET 200, local review returns no expiry. Save on Vercel verified with a synthetic `ZZ-QA-RETENTION` CV on alias2 (26/26: one row, `expires_at` NULL, re-review updates it, archive deletes it; alias2 restored exactly; archived CV row and its storage object left as the test record). **123 not applied.** AWS: nothing applied.
- Status (2026-12-18): **123 applied** to the shared database (owner approved) and moved into `db/migrations/`. Verified on Vercel and local: `expires_at` gone, review rows kept, CV list and stored-review GET 200, My CVs loads. AWS: still needs 121 → 122 → code → 123.
- Help Chat's knowledge rows were re-indexed the same day so it answers with the new retention wording.
- **Replace CV (2026-12-16):** `src/lib/studentCvReplaceHandler.js`, route `src/app/api/student/cv-replace/[id]/route.js`, UI `src/components/student/ReplaceCvButton.jsx` (card "Replace CV" and dialog "Upload revised CV"). New row + archive of the old row in one transaction (no migration); identical bytes → `unchanged`. Review route refuses a second AI review of the same CV (`ai_already_reviewed`). Tests: `studentCvReplaceHandler.test.js`, review route and `CvReview.test.jsx`. **Real-SQL check (owner approved 2026-12-16), 16/16:** the real handler ran against session-private temp copies of `users`, `student_profiles`, `student_cvs`, `student_cv_reviews`, `student_application_drafts`, `applications`, `program_applications` (same columns, defaults, checks, indexes; every name asserted to resolve to `pg_temp` first) in one transaction that was rolled back; session, storage and profile lookup faked. Confirmed: new row same label/default/unverified, old row archived with its file, one active default, review deleted, draft moved, both application types still on the original CV, profile résumé and Verified flags updated, identical file unchanged, non-default stays non-default, archived refused. Real tables checked afterwards: no trace.
- **Notice v4 deployed to Vercel 2026-12-16 (owner approved):** `RESUME_REVIEW_AI_APPROVED_NOTICE=cvreview-v4-2026-12-16,cvreview-v3-2026-12-16` pushed, then `deploy.bat`. Verified with alias2: config v4 with v4+v3 approved, AI available; saved review keeps its v3 AI part; short texts shown; "More details" hidden until opened (computed `display: none` → `block`); live JS carries the v4 consent texts, details and "PlacementHub check" and not the old v3 consent paragraph. The consent panel itself was not opened on Vercel (the Enhance card shows only for a review without an AI part; alias2's only readable CV has one; no new upload requested) — it was checked locally with the built CSS. No AI call made.
- **Notice v4 `cvreview-v4-2026-12-16` (details):** short texts up front (standard: "checked for missing details and text structure… saved while your CV remains active"; consent: DeepSeek, identifiers may remain, China + unconfirmed retention, findings saved / may be inaccurate) with the full v3 disclosures in collapsed "More details" / "What is removed and what is sent" sections. Rule-based findings now carry a "PlacementHub check" badge. Redaction also removes up to two capitalised middle names between the account first and last name on one line. **Before deploying:** set `RESUME_REVIEW_AI_APPROVED_NOTICE=cvreview-v4-2026-12-16,cvreview-v3-2026-12-16` (v4 opens new AI requests; v3 keeps AI findings saved under v3 visible), push with `push-vercel-env.ps1`, then `deploy.bat`. Deploying without it closes new AI requests (`ai_notice_not_approved`).
- **AI-enhanced review switched ON for testing on Vercel (owner, 2026-12-16; "Vercel is for testing"):** SuperAdmin setting `resumeReview.aiEnabled = true` (shared database, so also local) and `RESUME_REVIEW_AI_APPROVED_NOTICE=cvreview-v3-2026-12-16` pushed to Vercel Production with `push-vercel-env.ps1`, then `deploy.bat`. Verified with alias2 and the synthetic `Meera Iyer CV`: Enhance card shown, consent panel (DeepSeek, China, removal list) before anything is sent, 1 live call, AI step `done` in about 3 s. **Not a privacy release for real student CVs** (C. Privacy approval still open). To switch off: SuperAdmin → Settings → CV review → AI-enhanced off (or set `aiEnabled` false); removing the env value closes the privacy gate too. AWS unchanged.

## Code map
| Part | Path |
|------|------|
| Routes | `src/app/api/student/cv-review/[cvId]/route.js` (POST, `maxDuration` 40), `src/app/api/student/cv-review/config/route.js` (GET) |
| Pipeline | `src/lib/resumeReview/runReview.js` |
| Extraction (child process, timeout, memory watch, DOCX zip guard) | `extractCvText.js`, `extractInChild.js`, `extractChild.mjs`, `docxZipGuard.js` |
| Local checks | `normalizeText.js`, `localChecks.js`, `phonePatterns.js` |
| AI | `redact.js`, `aiPrompt.js`, `deepseekReviewClient.js`, `aiSchema.js`, `termAllowList.js`, `spellingStyles.js`, `rewriteGuard.js` |
| Limits, usage | `limits.js`, `usage.js`, `usageSummary.js` |
| Stored latest review | `storedReview.js`, `storedReviewTable.js`; list join in `src/lib/studentCvsListGet.js`; archive delete in `studentCvPatchHandler.js` |
| Text | `notice.js` (version `cvreview-v3-2026-12-16`), `messages.js` |
| UI | `src/components/student/cvReview/`, button in `src/components/student/StudentMyCvsPage.jsx` |
| Quality evaluation (synthetic only) | `qa/resume-review-eval/run-eval.mjs`, `fixtures.mjs`, `report.json` |

The separate extractor is deliberate (D10). Suggest Skills no longer uses `src/lib/extractResumeText.js` (deleted); it now has its own service in `src/lib/skillSuggest/` (PH-SEC-02, fixed in the working tree, see Known Gaps).

## Env names (values are never written in docs)
| Name | Meaning | Default |
|------|---------|---------|
| `RESUME_REVIEW_ENABLED` | Shows the button and allows the route | **off** |
| `RESUME_REVIEW_AI_ENABLED` | Allows the AI step (separate from `AI_SEARCH_ENABLED`) | **off** |
| `DEEPSEEK_API_KEY`, `DEEPSEEK_API_BASE_URL` | Shared with AI search | none, `https://api.deepseek.com` |
| `RESUME_REVIEW_MODEL` | Model name | `deepseek-flash` |
| `RESUME_REVIEW_AI_TIMEOUT_MS`, `RESUME_REVIEW_AI_MAX_TOKENS`, `RESUME_REVIEW_MAX_AI_CHARS` | AI call bounds | 15000, 2000, 12000 |
| `RESUME_REVIEW_HOURLY_LIMIT`, `RESUME_REVIEW_DAILY_LIMIT` | Fresh reviews per student (local or AI) | 5, 15 |
| `RESUME_REVIEW_CACHE_TTL_MIN`, `RESUME_REVIEW_CACHE_MAX_ENTRIES` | In-memory reuse | 30, 300 |
| `RESUME_REVIEW_AI_MAX_CONCURRENT` | AI calls per process | 4 |
| `RESUME_REVIEW_EXTRACT_TIMEOUT_MS`, `RESUME_REVIEW_EXTRACT_MAX_WORKERS`, `RESUME_REVIEW_EXTRACT_MAX_RSS_MB` | Extraction child: kill time, count, monitored memory limit (not a hard cap) | 8000, 2, 512 |
| `RESUME_REVIEW_DAILY_TOKEN_BUDGET` | Optional per-process daily token cap | no cap |
| `RESUME_REVIEW_PRICE_IN_PER_M`, `RESUME_REVIEW_PRICE_OUT_PER_M` | USD per 1M tokens, estimates only | 0.30, 1.20 |

## Kill switches
- `RESUME_REVIEW_AI_ENABLED=false` (or unset) and restart: the dialog offers Check without AI only; no CV text leaves the app.
- `RESUME_REVIEW_ENABLED=false` (or unset) and restart: the button disappears and the route answers 404.

## Limits and caveats
- Limits, cache, concurrency and usage counters are per process: exact on AWS (single PM2 process), approximate on Vercel (one set per instance, lost on cold start).
- Spend control: limits, concurrency cap, optional token budget, usage summaries, kill switch. A prepaid provider balance is **not** treated as a hard cap.
- Usage summaries are metadata-only `info` rows in `platform_error_logs` (context `api_resume_review_usage`), written on the hourly roll when another request reaches that instance. Not complete.
- Memory: the extraction child gets a JavaScript heap flag (not a cap on native memory) plus a monitored resident-memory limit (`/proc` on Linux, child heartbeat elsewhere).
- Vercel packaging: `next.config.mjs` `outputFileTracingIncludes` for the review route only (child script, pdf-parse, pdfjs-dist, @napi-rs/canvas incl. linux-x64-gnu, mammoth). Review route trace about 64.9 MB; Vercel limit 250 MB.
- Schema: table `student_cv_reviews` (migration 121, applied to the shared database 2026-12-16); 122 applied 2026-12-16, 123 applied 2026-12-18 (shared database; AWS not yet; see Stored review retention).

## Measured quality (synthetic CVs only, 2026-12-11; details in tasks.md 10.x)
Local: missing details 14/14 found, 0 false; fresher experience findings 0/6; partial text never shows plain "No issues found" (0/81). AI (25 live calls, `deepseek-flash`, replies re-validated by replay after tuning): planted spelling errors 53/53; grammar 15/16; valid terms flagged 0/252; shown quotes not in CV 0; invented numbers 0; prompt injection not obeyed; rewritten-sentence suggestions replaced by fixed guidance 2 of 176 texts. AI call 395–2,690 ms (median 1,311). 20,516 + 6,948 tokens, estimated USD 0.0145. Known accuracy limits accepted by the owner: an occasional wrong tense recommendation and an occasional missed grammar error.

## DeepSeek terms checked 2026-12-23
Primary sources: [Open Platform Privacy Policy](https://cdn.deepseek.com/policies/zh-CN/deepseek-open-platform-privacy-policy.html) (released 2026-11-04, effective 2026-11-11), [Open Platform Terms of Service](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html) (effective 2026-04-29), [Terms of Use](https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html) (2026-03-27), [Privacy Policy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) (2026-02-10), [Context Caching](https://api-docs.deepseek.com/guides/kv_cache).
- **Training:** Open Platform Privacy Policy §7.2 says that, unless there is a separate written agreement, DeepSeek may use inputs and outputs submitted through the Open Platform to develop, train, evaluate and improve models after encryption and de-identification.
- **Retention:** no fixed API retention period is published. The Open Platform privacy policy keeps personal information only for the shortest time needed for its purposes. The general privacy policy says input is kept for as long as the account exists. Disk context caching is on by default and is usually cleared within hours to days.
- **Location:** personal data is stored in mainland China.
- **Opt-out:** the chat-product "Improve the model for everyone" toggle is not described as covering API traffic. The API-specific policy names only a separate written agreement.
- **Owner of the student data:** the Open Platform terms say PlacementHub is the controller for end-user personal data sent through the API and must disclose that processing and have a legal basis or consent.
- Real student CVs still need the owner's separate approval before they go to AI.
- **Notice v5 `cvreview-v5-2026-12-23` (Vercel 2026-12-23):** the consent notice now states that DeepSeek may use inputs and outputs to develop and train its models unless a separate written agreement says otherwise, and that DeepSeek does not publish a fixed retention period for API data. Suggest Skills is `skills-v2-2026-12-23`. AI search is `v2-2026-12-23`. Help Chat shows the same disclosure before Search. Vercel env is `RESUME_REVIEW_AI_APPROVED_NOTICE=cvreview-v5-2026-12-23,cvreview-v4-2026-12-16,cvreview-v3-2026-12-16` and `SKILL_SUGGEST_AI_APPROVED_NOTICE=skills-v2-2026-12-23,skills-v1-2026-12-16`. Both AI features report available. AWS still needs these versions before its next pack. Vercel 2026-12-23: SuperAdmin can also approve the current CV review or Suggest Skills notice on Platform Settings → CV review. That approval is stored in `platform_settings` (`resumeReview.approvedNoticeVersions`, `skillSuggest.approvedNoticeVersions`) and is added to the env approval. The existing AI on/off switch is unchanged.

## DeepSeek questions (email drafted for the owner 2026-12-15; sending and any reply not recorded)
API input/output retention; use for training and opt-out; processing location; data processing agreement; whether naming DeepSeek in a privacy notice is acceptable under ToS 5.2–5.3. **Release blocker for real student CVs** together with the final notice approval and privacy obligations (India DPDP, counsel).

## Verified in the running app (local `next start`, 2026-12-15)
Genuine test students alias2/alias3 (not core accounts), AI switch off in the shell. Synthetic `ZZ-QA-REVIEW` PDF uploaded to alias2, reviewed (PDF read in the running app; expected local findings; spelling "Could not check"), reuse within 30 min, Escape and focus, 375 px, alias3 and no-session refused (404/401), archived CV refused (404). Test record left: archived CV row `ZZ-QA-REVIEW` and its storage object under `students/<alias2 user id>/…-ZZ-QA-REVIEW.pdf`.

Side effects of the test were restored with owner approval (alias2 verification fields, profile `resume_url`, ZZ-QA-TMP `updated_at`); only normal `last_login` changes remain.

**Found:** a CV uploaded before the My CVs list has loaded is sent with `set_as_default=1` (`StudentMyCvsPage.jsx`, `active.length === 0`) and becomes the default. Every upload also clears the college Verified flag (deliberate, existing). Not changed by this feature.

**AI path in the running app (2026-12-15, approved):** AI switch on in the shell only; synthetic `ZZ-QA-REVIEW-AI` PDF uploaded to alias2 after the CV list had loaded (the script aborted any upload not carrying `set_as_default=0`). 42 of 42 checks: notice names the provider with the China/retention lines; request `useAi:true` + current notice version; AI status done in about 3 s; 4/4 planted spelling errors found; AI quotes exact CV text; no placeholders shown; no score; AI-assisted line shown; reuse from cache; Check without AI kept separate; stale notice → local + notice changed; 375 px; alias3 404; unreachable provider → local results + "AI checks are unavailable"; kill switch → no AI button, AI request → local `disabled`; archived CV 404. **1 live DeepSeek call** (cap 2). Restored alias2 exactly from full-precision text values; final full-row comparison identical except `last_login`. Test record left: archived `ZZ-QA-REVIEW-AI` row and its storage object. Not visible from the browser: the server-to-provider request body (redaction covered by jest).

## Not verified
Vercel runtime and function duration; the Linux canvas binary; `/proc` memory monitoring on real Linux; AWS.

## Release checklist (not executed)

Implementation status (2026-12-15): **feature development and local verification complete.** Not committed, pushed or deployed.

**A. Feature development and local testing — complete (accepted by the owner 2026-12-15)**
- [x] Code, both switches default off; 342 feature tests; `next build --webpack`; eslint.
- [x] Targeted regression: 806/806 in 44 suites after the PH-QA-03 test-only fix (stale expectation, closed; no app change).
- [x] Review quality on synthetic CVs (25 live calls, all targets met); validator tuning (replacement removal, single-style spelling, rewrite guard) verified by replay.
- [x] Check without AI in the running app (local `next start`): PDF extraction (C9 local part), findings, ownership, archive, 375 px, keyboard.
- [x] Review with AI in the running app (local `next start`): 42/42 checks, 1 live call, synthetic CV only.
- [x] Test side effects on alias2 restored exactly; PH-FN-05 (default-CV upload race) logged separately, not fixed.
- [x] Vercel packaging config (`outputFileTracingIncludes`, review route only) and local trace check.
- [x] Docs: help, this note, product doc, Known Gaps, Delta sheet 09 CV Review (11 run, 3 jest-only, 1 not run).

**B. Vercel runtime verification — outstanding (needs a deploy the owner approves)**
- [ ] Function duration on the Vercel plan allows `maxDuration` 40 (C9).
- [ ] PDF and DOCX reading on Vercel's Linux runtime (the `@napi-rs/canvas` Linux binary is in the deployed trace); TC-RR-015.
- [ ] Extraction child process starts, is killed at the time limit, and the `/proc` memory watch works on Linux.
- [ ] Check without AI on a genuine test account with a synthetic CV on the deployed site (AI switch off).
- [ ] AWS: the same checks on the PM2 host, only if the feature is enabled there.

**C. Privacy approval — required before real student CVs are sent to AI**
- [ ] DeepSeek answers (retention, training/opt-out, processing location, DPA, naming) received and accepted, or the owner decides to release on the current disclosure without them (requirement D9).
- [ ] India DPDP: legal basis and cross-border transfer confirmed with counsel.
- [ ] Final notice text approved (bump `CV_REVIEW_NOTICE_VERSION` if it changes).
- [ ] Separate owner approval to turn `RESUME_REVIEW_AI_ENABLED` on in production. Until then it stays **off**; `RESUME_REVIEW_ENABLED` alone gives students Check without AI, with nothing sent outside PlacementHub.

**D. Release steps (owner asks first)**
1. Commit and push only when asked (feature files, docs, Delta sheet; screenshots stay out via `.git/info/exclude`).
2. Vercel env names via `push-vercel-env.ps1` (`RESUME_REVIEW_ENABLED` as decided, `RESUME_REVIEW_AI_ENABLED` off), then `deploy.bat`.
3. After deploy: Check without AI on a genuine test account with a synthetic CV (B above).
4. AWS env + restart with the code pack, if enabled there.

## AI-assisted review in the running app — test plan (run 2026-12-15, all passed except optional step 9, not run)
Synthetic content only, genuine test accounts, local `next start` with `RESUME_REVIEW_ENABLED=true` and `RESUME_REVIEW_AI_ENABLED=true` in the shell only. About 2 live calls.
1. **Setup (DB write, needs approval):** upload one synthetic PDF with planted spelling errors to alias2, **after the CV list has loaded** (avoids PH-FN-05); snapshot with `::text` timestamps first; Option A restore of verification afterwards; archive the CV at the end.
2. **Review with AI (1 call):** notice shows and names the provider; request carries the current notice version; result shows AI findings with exact quotes from the CV, the AI-assisted line, counts, no score; planted errors found; no name/email/college in quotes.
3. **Reuse (0 calls):** second AI review within 30 min comes from the cache.
4. **Mode isolation (0 calls):** Check without AI after it gives the local result, not the AI one.
5. **Old notice version (0 calls):** request with a stale `noticeVersion` → local only, "privacy notice changed".
6. **Provider failure (0 calls):** restart with `DEEPSEEK_API_BASE_URL` pointing at an unreachable https host → local results and "AI checks are unavailable"; nothing sent to DeepSeek.
7. **Kill switch (0 calls):** restart with the AI switch off → only Check without AI; the cached AI result is not shown.
8. **375 px and keyboard on the AI result (0 calls, reuse).**
9. **Optional, alumni (1 call):** same as 2 on an alumni test account.
Request-body redaction stays covered by jest (`deepseekReviewClient.test.js`, route tests); the browser cannot see the server-to-provider request.
