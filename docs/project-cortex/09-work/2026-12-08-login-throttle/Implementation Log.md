# Implementation Log — sign-in throttle (2026-12-08)

Commit `398670d` "Add sign-in throttle for failed logins". GitHub + Vercel shipped. **AWS not shipped yet.**

## What it does

`src/lib/loginThrottle.js` + hook in `src/lib/auth.js` (`authorize`). Counts failed sign-ins only (unknown account, wrong password) in a 15 minute window: 10 per email, 50 per IP. While paused, every attempt is refused, even with the right password. A correct password before the limit clears that email's count. Captcha mistakes, unverified email and pending-approval accounts are not counted. Counts are kept in memory: no table, **no schema change, no backfill**.

## Verification

- 20 unit tests pass (`loginThrottle.test.js`, `authLoginThrottle.test.js`); lint clean; local `next build` passed (`BUILD_EXIT=0`).
- Real sign-in test on a local production server (port 3000, real random captcha), calling the NextAuth credentials API the way the login page does. Test account: `alias1@placementhub.online` (testing employer "Brightpath Labs (Testing)", not a core account). 12 of 12 checks passed:
  correct password signs in and the session is an employer; 10 wrong passwords answered normally; the 11th attempt is refused even with the correct password and creates no session; the same email from another IP is also refused; an unknown email from that IP still gets "Account not found"; 50 failures from one IP are answered normally and the 51st is refused while another IP is fine; 60 wrong captcha answers never trigger the pause.
  Script: workspace `aws deploy/throttle-signin-test.ps1` (password from an env var, never stored).
- Vercel `deploy.bat` exit 0, aliased to `campus-placement-omega.vercel.app`; `/login` 200, admin API 401 signed out. One correct sign-in on Vercel as alias1 passed (employer session), `aws deploy/vercel-signin-check.ps1`.
- AWS nginx for `app.placementhub.online` (read from `nginx -T`): proxies to port 3001 and sets `X-Real-IP $remote_addr`, so a client cannot fake the address the IP limit uses.

## Known limits

- Anyone can pause a given email for 15 minutes with 10 wrong guesses, including the Super Admin and demo accounts (confirmed in the test).
- Vercel: each warm instance keeps its own counts, so the limit is weaker there. Not tested on Vercel (only the single correct sign-in).
- AWS: one PM2 process, so counts are complete there. Not yet deployed.
- Not tested with real accounts: pending-approval and unverified accounts are not counted (code order + unit tests only).
- The browser page was not driven. Its failure path also posts to `/api/debug/login-log`, which the API-level test does not exercise.

## Process notes

- `deploy.bat` makes the Vercel CLI rewrite `.env.local` on every run (the file holds `VERCEL_OIDC_TOKEN`, which only the CLI writes). Checked after this deploy: file present, 20 keys, `NEXTAUTH_URL` still localhost, and it still reaches the same database that Vercel uses (the Vercel sign-in's `last_login` showed up through local). Key names match an August copy except one (`ISM_TEST_ENVIRONMENT`). No earlier copy exists to prove nothing else changed.
- `users.last_login` is `timestamp without time zone` holding UTC; the Node driver shows it shifted by +5:30. Read it with `::text`.
- The unrelated `.gitignore` edit (`/backups/`, `/internship-portal/`) is still uncommitted on purpose.
