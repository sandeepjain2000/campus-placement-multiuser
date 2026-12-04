# AWS push — CSP + logo rehost security (plan only, 2026-12-04)

Status: **Plan only. Not executed on AWS.** GitHub + Vercel already shipped in this session.

Full plan: workspace `aws deploy/AWS-PUSH-PLAN-2026-12-04-ph-security.md`.

## Already shipped

- GitHub `main` **`a6bed5f`**
- Vercel production via `deploy.bat` (`dpl_5dJYi14uH8CPaNLBUddRhX93mPJK` → `campus-placement-omega.vercel.app`)
- Unit tests: 78/78 on logo rehost / remote image fetch
- PH-04 nginx `server_tokens off` was applied earlier the same day (not Path B)

## AWS next (Path B only)

- Pack **`a6bed5f`**, app-only rename-swap for PM2 `placementhub`
- **No schema / no backfill / no new env keys** (needs existing `S3_BUCKET_NAME` + `AWS_REGION`)
- InternSafar PID must not change
- Risk: external (non-S3) logo URLs stop rendering until re-saved

## Confirm before execute

See questions at the bottom of `aws deploy/AWS-PUSH-PLAN-2026-12-04-ph-security.md`.
