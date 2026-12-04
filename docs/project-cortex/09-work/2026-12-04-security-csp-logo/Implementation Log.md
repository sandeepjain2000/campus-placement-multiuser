# Implementation Log — CSP + logo rehost security (executed 2026-12-04)

Plan: workspace `aws deploy/AWS-PUSH-PLAN-2026-12-04-ph-security.md`. Scripts: `aws deploy/push-2026-12-04-ph-security/`.

## Change (git `a6bed5f` + docs tip `f0490e8`)

- CSP `img-src` / `connect-src` / `media-src`: `'self'` + configured S3 hosts only (no bare `https:`).
- HSTS on Next static responses when origin is real https.
- `remoteImageFetch` + `logoRehost` + S3 helpers; college/employer settings and logo-complete routes re-host pasted logo links.
- Inline styles moved to `component-styles.css` + Base UI `CSPProvider`.

## Shipped

| Target | Result |
|--------|--------|
| GitHub | `main` `a6bed5f` (code) + `f0490e8` (plan stub) |
| Vercel | `deploy.ps1` production READY (`dpl_5dJYi14uH8CPaNLBUddRhX93mPJK` → `campus-placement-omega.vercel.app`) |
| AWS Path B | Pack `placementhub-20261204-1723.tar.gz` sha256 `6B764FA0…6750`, git `f0490e8`; swap stamp `20261204-1202`; rollback `~/placementhub-old-20261204-1202` (kept prior `20261203-1230`) |

## Schema / env

- **No schema. No backfill.**
- Live `.env` already had `S3_BUCKET_NAME`, `AWS_REGION`, AWS keys (**SET**).

## AWS verify (after swap)

- `/login` 200; InternSafar 200; InternSafar PID **206368 unchanged**; placementhub pid `386720`.
- CSP live: `img-src` / `connect-src` include only self + the prod S3 bucket hosts (no bare `https:`). HSTS present. `Server: nginx` (no version).
- CSS chunks under `/_next/static/css/…` 200; brand mark 200; `/api/auth/session` 200; employer profile / college settings **401** signed out (expected).
- PM2 error log: **no** hits for logoRehost / remoteImage / CSP. Remaining noise is pre-existing (stale Server Action IDs from old tabs, expired JWT session, SQLite experimental warning on start).

## Unit tests (pre-ship)

78/78 on `logoRehost`, `logoRehostRoutes`, `remoteImageFetch`.

## Not verified in browser (signed-in)

- Paste-logo save / upload-logo UI on a genuine account.
- Visual check that any leftover **external** logo URLs are blank until re-saved (expected CSP behaviour).

## Process

- Disk went 55% → 64% after staging build; prune skipped (one old folder, under 85%). Tar removed after verify.
