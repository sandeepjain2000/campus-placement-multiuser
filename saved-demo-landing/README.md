# `saved-demo-landing/` — archived demo home page

`page.js` is the old Vercel demo landing page (with the "Demo Emails" line and "Developer Notes"). It is **not a route**: it sits outside `src/app`, so Next.js never serves it.

`/` opens the sign-in page (or the role home when signed in) on local, Vercel and AWS. Do not move this file back to `src/app/page.js`.
