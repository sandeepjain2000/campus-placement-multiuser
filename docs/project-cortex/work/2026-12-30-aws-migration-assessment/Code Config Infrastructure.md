# Application code, configuration and infrastructure

## Significant code changes since AWS

| Area | Change | Safe with current AWS data? | Needs migration | Needs config | Break risk |
|------|--------|-----------------------------|-----------------|--------------|------------|
| Auth / registration | Registration locks, verify-email setup-pending guard, `/register/complete` | Yes. AWS has 0 setup-pending hashes | No | No | Medium if a future setup-pending row appeared without the new guards |
| Sign-in | Captcha, throttle, verified + active gates | Yes for current active AWS users | No | Existing `NEXTAUTH_*` | High if hashes or verification timestamps were rewritten |
| Job Tracker / drafts | New pages and APIs | Yes if 120 applied; tracker treats missing drafts table as empty | 120 | No | High if code ships without 120 and a path does not tolerate missing table |
| CV review | Stored reviews, no expiry | Empty store is valid | 121 → 122 → code → 123 | `DEEPSEEK_API_KEY`, `RESUME_REVIEW_AI_APPROVED_NOTICE` for AI | High if 123 runs before code swap |
| Certifications | New profile tab | Empty table is valid | 125 | No | Medium without table |
| Job preferences / travel / types | New profile fields | NULL is valid | 126, 128, 129 | No | Medium: non-empty save returns 503 without columns |
| Not interested | Hide/restore | Empty table is valid | 127 | No | Medium without table |
| Skill Insights | Read-only analytics | Existing AWS posting/student counts are small; page should show “not enough data” | No | No | Low |
| Application outcomes / alumni scope | Labels and route guards | AWS has almost no applications | No | No | Low for current AWS history |
| College CSV / add student | Starting password from env | Existing students unchanged | No | **`SANDBOX_DEFAULT_PASSWORD`** | High for new student create if unset |
| Help Chat | Limits; developer rows excluded from AI sources | After BF-HELP | Data update only | Optional AI keys | High if developer rows stay active |
| Semester rollover cron | Fails closed without secret | AWS crontab already calls the job | No | **`CRON_SECRET` is already SET on AWS** | Medium if the new GET handler and crontab disagree |
| Bulk College Registration | Super Admin spreadsheet onboarding | Empty tables valid | 130–132 | Build must reach `cdn.sheetjs.com` | High if code ships without tables; mail risk if used on bounce addresses |
| AI search / Suggest Skills | Optional DeepSeek | Keyword fallback if key missing | No | `DEEPSEEK_API_KEY` and notice versions | Low for login; feature stays limited |
| Packages | `xlsx`, `pdf-parse`, `mammoth`, canvas | Existing CVs remain | No | Disk and network for native/build deps | Build fail leaves live app untouched if Path B staging is used |

## Authentication behaviour that must stay

Current target `src/lib/auth.js` still:

1. looks up by email
2. compares bcrypt
3. requires `email_verified_at`
4. requires `is_active`

AWS active users already meet 3 and 4. Do not add a second “legacy login” path.

## Environment names

**Verified AWS `.env` names only:** `AWS_ACCESS_KEY_ID`, `AWS_REGION`, `AWS_SECRET_ACCESS_KEY`, `CRON_SECRET`, `DATABASE_SSL_CA`, `DATABASE_URL`, `DEMO_DATA_API_ENABLED`, `DUMMY_CAPTCHA`, `EMAIL_FROM`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_HIDE_DEMO_LOGINS`, `NEXT_PUBLIC_HIDE_GUIDED_RUNNER`, `NEXT_PUBLIC_HIDE_SANDBOX_BANNER`, `NEXT_PUBLIC_SHOW_DEV_SCREEN_IDS`, `S3_BUCKET_NAME`, `SMTP_HOST`, `SMTP_PASS`, `SMTP_PORT`, `SMTP_USER`, `ZEPTOMAIL_API_KEY`, `ZEPTOMAIL_FROM_EMAIL`, `ZEPTOMAIL_FROM_NAME`.

| Name | AWS 2026-12-30 | Needed for target |
|------|----------------|-------------------|
| `CRON_SECRET` | **SET** | Already present. Cortex backlog that said AWS still needs it is stale |
| `SANDBOX_DEFAULT_PASSWORD` | UNSET | Required before college add-student / bulk upload on the new code |
| `DEVELOPER_NOTES_PASSWORD` | UNSET | Required for `/developer` and `/data-entry` unlock |
| `DEEPSEEK_API_KEY` | UNSET | Required for AI search, CV review AI, Suggest Skills AI, Help Chat AI |
| `RESUME_REVIEW_AI_APPROVED_NOTICE` | UNSET | Required before CV review AI |
| `SKILL_SUGGEST_AI_APPROVED_NOTICE` | UNSET | Required before Suggest Skills AI |
| `SMTP_DAILY_SEND_LIMIT` | UNSET | Optional; code default applies |
| `OUTBOUND_EMAIL_OVERRIDE` | UNSET | Keep unset on AWS |
| `DEMO_DATA_API_ENABLED` | SET, value false | Keep false |
| `NEXTAUTH_URL` / `NEXT_PUBLIC_APP_URL` | SET to the AWS app URL | Keep |
| `COLLEGE_ONBOARDING_API_TOKEN` / `BIZATHON_MONITORING_TOKEN` | UNSET | Leave unset |
| `NEXT_PUBLIC_DEMO_LOGIN_PASSWORD` | UNSET | Keep unset on AWS |

Vercel env values were not re-read in this assessment.

## Infrastructure

**Verified:**

- Same EC2 as InternSafar. PM2 processes `internsafar` and `placementhub` both online. This assessment did not restart either.
- Disk 29G, 65% used, about 10G free. Swap 4G present. Memory about 1.9 GiB.
- Live folder `~/placementhub`. Rollback folders from 2026-12-08 and 2026-12-23 still present. Empty `~/placementhub-new` leftover.
- Nginx sites include the app host. Homepage and InternSafar were not changed.
- Crontab still has the Placement Hub semester-rollover line and InternSafar jobs. Placement Hub cron log file was absent.
- Node 22. AWS package.json has no `xlsx`.
- `platform_settings.testEnvironment` is false. Timezone `Asia/Kolkata`.

**Unverified:** RDS storage, backup retention, PITR, security groups, S3 object inventory, certificate expiry.

## Vercel-specific assumptions that must not be copied blindly

- `vercel.json` cron does not run on AWS. Keep the existing crontab and `CRON_SECRET`.
- Vercel pool max 1 is irrelevant on EC2; AWS uses the non-serverless pool.
- `deploy.bat` is Vercel-only.
- Demo login chrome belongs on Vercel, not AWS.
- Shared Supabase and AWS RDS must stay separate.

## Configuration changes required later (not done now)

1. Add approved env names to the live AWS `.env` without removing existing keys.
2. Confirm crontab still reaches `/api/cron/semester-rollover` with the secret.
3. Ensure the staged build can install `xlsx` and native CV packages.
4. Keep `OUTBOUND_EMAIL_OVERRIDE` unset and demo flags hidden.
