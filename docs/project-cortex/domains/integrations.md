# Domain: Integrations

## Responsibility

External services and environment variable **names**.

## Central sources

| Path | Role |
|------|------|
| `src/lib/db.js`, `mailer.js`, `s3.js`, `deepseekClient.js` | Integration clients |
| `domains/push-checklist.md` | Env names still needed on a host |

## Confirmed behaviour

**Names only.** Values live in `.env.local` (local), `.env.vercel.production.local` → `push-vercel-env.ps1` (Vercel), and the server env (AWS). Never copy a value into Cortex, code, tests or chat. Collected from `process.env.*` / `env.*` reads in `src/` on 2026-12-22.

| Service | What for | Code | Env names |
|---|---|---|---|
| PostgreSQL | All data | `src/lib/db.js`, `pgSsl.js` | `DATABASE_URL`, `DATABASE_SSL_CA`, `DATABASE_SSL_REJECT_UNAUTHORIZED`, `DB_SSL_REJECT_UNAUTHORIZED`; tests: `PH_ISOLATED_TEST_DATABASE_URL`, `PH_TEST_VERBOSE` |
| NextAuth | Sessions | `src/lib/auth.js`, `assertAuthEnv.js` | `NEXTAUTH_SECRET` (or `AUTH_SECRET`), `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL` |
| AWS S3 | Logos, avatars, CVs, documents, attachments (bucket shared with InternSafar; public access blocked) | `src/lib/s3.js` | `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET_NAME`, `S3_PRESIGN_EXPIRES_SECONDS`, `S3_PRESIGN_AVATAR_CONTENT_TYPE`, `S3_PRESIGN_DOCUMENT_CONTENT_TYPE` |
| Email (provider API first, SMTP fallback) | Verification, reset, welcome, notifications, bulk | `src/lib/mailer.js`, `zeptomail.js`, `email/` | `ZEPTOMAIL_API_KEY`, `ZEPTOMAIL_API_URL`, `ZEPTOMAIL_FROM_EMAIL`, `ZEPTOMAIL_FROM_NAME`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, `SMTP_DAILY_SEND_LIMIT`, `OUTBOUND_EMAIL_OVERRIDE`, `SUPERADMIN_NOTIFY_EMAILS` |
| Email retry queue | Holds emails blocked by the daily limit or a temporary failure | `src/lib/mailQueue/`, `src/app/api/cron/mail-queue/route.js` | `CRON_SECRET`, `NEXTAUTH_SECRET` (encrypts stored emails), optional `MAIL_QUEUE_WORKER` |
| DeepSeek | AI opportunity search, CV review, Suggest Skills, Help Chat | `src/lib/deepseekClient.js`, `aiSearch/`, `resumeReview/`, `skillSuggest/`, `helpChatDeepseek.js` | `DEEPSEEK_API_KEY`, `DEEPSEEK_API_BASE_URL`, `DEEPSEEK_SEARCH_MODEL`; `AI_SEARCH_*`; `RESUME_REVIEW_*`; `SKILL_SUGGEST_*`; `HELP_CHAT_AI_ENABLED`, `HELP_CHAT_MODEL`, `HELP_CHAT_TIMEOUT_MS`. Help Chat limits: `src/lib/helpChatLimits.js` |
| NVIDIA → OpenAI (older chain) | Header screen search (`/api/screens/ai-match`); OpenAI embeddings for help search. Help FAQ (`/api/help/faq`) is keyword-only since 2026-12-23 | `src/lib/llmChatConfig.js` (NVIDIA keys rotated, OpenAI fallback), `screenSearchOpenai.js`, `helpEmbeddings.js`, `helpChatLimits.js` | `NVIDIA_API_KEY`, `NVIDIA_API_KEY_2`, `NVIDIA_API_BASE_URL`, `NVIDIA_CHAT_MODEL`, `NVIDIA_KEY_FILE`, `NVIDIA_KEYS_DIR`, `OPENAI_API_KEY`, `OPENAI_HELP_MODEL`, `OPENAI_HELP_EMBED_MODEL` |
| Facebook Page | Share a posting to the platform page | `src/lib/facebookPageShare.js` | `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_ACCESS_TOKEN`, `FACEBOOK_GRAPH_API_VERSION` |
| Cron | Semester rollover | `src/app/api/cron/semester-rollover/route.js` | `CRON_SECRET`, `SEMESTER_ROLLOVER_CRON_SECRET` |
| College onboarding API and BIZATHON monitoring (removed) | Superseded and removed 2026-12-29; gone from Vercel with `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D` | — | `COLLEGE_ONBOARDING_API_TOKEN`, `COLLEGE_ONBOARDING_ALLOWED_EMAIL_PATTERN` and `BIZATHON_MONITORING_TOKEN` are no longer read. Leave them unset |
| Developer / data-entry pages | Team-password unlock | `developerNotesPassword.js`, `developerNotesAuth.js` | `DEVELOPER_NOTES_PASSWORD`, `DEVELOPER_NOTES_AUTH_SECRET` |
| Demo / sandbox / QA | Demo logins, banners, guided runner, captcha bypass in tests | `demo*.js`, `sandbox*.js`, `guidedRunner*.js`, `simpleCaptcha.js` | `DEMO_DATA_API_ENABLED`, `SANDBOX_DEFAULT_PASSWORD`, `DUMMY_CAPTCHA`, `GUIDED_TEST_SIGN_IN`, `GUIDED_TESTING_SQLITE_PATH`, `LOG_GUIDED_RUNNER`, `DEBUG_INGEST_ENABLED`, `NEXT_PUBLIC_DEMO_LOGIN_PASSWORD`, `NEXT_PUBLIC_SHOW_DEMO_LOGINS` / `HIDE_DEMO_LOGINS`, `NEXT_PUBLIC_SANDBOX_BANNER` / `HIDE_SANDBOX_BANNER`, `NEXT_PUBLIC_GUIDED_RUNNER` / `HIDE_GUIDED_RUNNER`, `NEXT_PUBLIC_SHOW_REGISTRATION_JOB_AID` / `HIDE_REGISTRATION_JOB_AID`, `NEXT_PUBLIC_SHOW_DEV_SCREEN_IDS` |
| Skill Insights (2026-12-29, on Vercel) | Test-data notice uses existing deployment values; test switches are set per process and belong in no env file | `src/lib/skillInsights/response.js`, `sqlShadow.pg.test.js`, `goldenFixtures.test.js`, `qa/tests/skill-insights.spec.js` | Reads `NODE_ENV`, `VERCEL`, `NEXT_PUBLIC_VERCEL` and the `appOrigin()` names. Test only: `PH_SKILL_INSIGHTS_SQL_CHECK`, `PH_WRITE_SKILL_FIXTURES`, `PH_SKILL_INSIGHTS_BROWSER`, `PH_SI_STUDENT_EMAIL`, `PH_SI_ALUMNI_EMAIL`, `PH_SI_COLLEGE_EMAIL`, `PH_SI_PASSWORD`, `PH_SI_{STUDENT,ALUMNI,COLLEGE}_PASSWORD` |
| Build info | Version shown in the app | `appVersion.js` | `NEXT_PUBLIC_APP_VERSION`, `NEXT_PUBLIC_APP_GIT_SHA`, `NEXT_PUBLIC_BUILD_TIME`, Vercel system vars (`VERCEL*`, `NEXT_PUBLIC_VERCEL*`) |

Detailed AI limits, defaults and release gates: `ai-opportunity-search.md`, `resume-strength-review.md`, `skill-suggest.md`, `help-chat.md`.

## Email retry queue (2026-12-30)

On Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` and GitHub `main`. Live on AWS as `20261230-mail-queue` (2026-12-30), with migration 133 and a crontab entry every 5 minutes. Full rules: `src/lib/mailQueue/README.md`.

- Every `sendMail` call reserves a daily slot under one database lock. At the limit the email is stored encrypted in `mail_queue` and `sendMail` returns `{ skipped: true, reason, queued: true, queueId, nextAttemptAt }`.
- Order: password reset, verification, approval / enrollment key / welcome, offers and interviews, default, notices. Up to 5 retries. Account, link, key and offer state are checked again before sending.
- Scheduling: `/api/cron/mail-queue` (Vercel daily at 00:05 UTC; AWS crontab every 5 minutes) plus a background run after API traffic, at most once a minute per instance.
- `MAIL_QUEUE_WORKER=off` stops automatic sending. It is unset on both hosts, so production sends automatically and local development does not. Each host sends only what it queued.
- Changing `NEXTAUTH_SECRET` makes waiting emails unreadable; they fail and are not sent.
- Without migration 133, `sendMail` behaves as before.

## Rules

- `NEXT_PUBLIC_*` values are shipped to the browser. Never put a secret in one. `NEXT_PUBLIC_DEMO_LOGIN_PASSWORD` (`demoLogins.js`) prefills the demo login form, so it is inlined into the browser bundle and public wherever it is set. It is meant for local and the Vercel demo; whether it is set on AWS has not been checked (recommendation: keep it out of the AWS env, since the core accounts are not used there).
- AI features stay off or local-only until their key **and** approved-notice env value are set; missing values fall back, they do not error.
- Adding an env name: read it on the server only, document it here (name only), add it to `.env.vercel.production.local` and the AWS env with the next push, and list it in `push-checklist.md` until both hosts have it.
- Never blank or rewrite an env file. `deploy.bat` rewrites `.env.local` through the Vercel CLI; check its keys after each deploy.
- The email provider's name must never appear on screen (see `src/lib/email/README.md`).

## Job alert email env name (2026-12-31)

`JOB_ALERT_EMAIL_ISOLATED_TEST` (value `1`) allows job-alert email only against a local provider URL and a `ph_isolated_*` database, for tests. Never set it on Vercel or AWS. Job-alert email otherwise sends only when `VERCEL_ENV=production`. It uses the provider API only (no SMTP fallback). See `job-alerts.md`.
