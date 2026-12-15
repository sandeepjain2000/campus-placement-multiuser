# Quality

Test workbooks: `docs/test-cases/`. Playbooks: `qa/docs/`.

Do not treat one script’s pass count as the whole suite. Say which runner ran.

This folder does not yet hold a generated case map. Add one only when a coverage script writes it.

## Core accounts are not for testing (2026-10-21)

Do not test the 20 core accounts. Testing uses a genuine account only.

Leave the core accounts in place. A demo may use them if one is required. A demo is expected on Vercel, not on AWS. No production process may sign in as them, change them, or send mail for them. QA reads `QA_STUDENT_EMAIL` and the other `QA_*_EMAIL` variables in `qa/genuineAccounts.js`, and it refuses a core address.

## No bounce-causing mail (2026-10-21)

Never run a test, script, or manual step that sends mail to an address that will bounce. PlacementHub and InternSafar share one ZeptoMail account.

Sign-in does not send mail. `src/lib/auth.js` blocks sign-in only when `email_verified_at` is empty. The 20 AWS core accounts already have that timestamp, so they can sign in without a message. Do not change those accounts for login.

A new registration does send a verification email, and sign-in stays blocked until that link is used. That is the same kind of send InternSafar needs for a new employer. It is not required for these 20 accounts.

Do not run forgot-password, student welcome, apply, offer, interview, bulk student email, data export, or super-admin college create when the delivery address is one of these:

| PlacementHub account | Delivery address | Result |
|---|---|---|
| arjun.verma@iitm.edu | arjun.verma@iitm.edu | Bounce if unguarded |
| sneha.rao@nitt.edu | test-notifications@nitt.edu | Bounce if unguarded |
| Any new fake inbox, including qa-create-check@placementhub.online and @campus-placement.work | That fake inbox | Bounce if unguarded |
| The other 18 core accounts | sandeepjain200019@gmail.com | Real inbox |

**Code guard (2026-11-17):** `src/lib/demoMailSafe.js` rewrites demo logins and known bounce domains to `sandeepjain200019@gmail.com` even when Test environment is No and `OUTBOUND_EMAIL_OVERRIDE` is unset. Still do not run bounce-causing mail tests on purpose.

One send can skip `communication_email` routing: student opportunity email (`skipCommunicationRouting`). The bounce/demo guard still applies to typed addresses that match the risk list. Do not type a bounce address there.

## Test data on Vercel: keep demo data, clean only what a run created (owner, 2026-12-14)

Vercel and local share one Supabase database, so anything a test leaves there shows on the Vercel site.

- **Keep (demo data, do not delete or change in tests):**
  - Brightpath Labs (Testing) (`alias1@placementhub.online`) internships published to Westbridge Institute (Testing) on 2026-12-14: React Frontend Developer Intern, Node JS Backend Developer Intern, Data Analyst Intern, Machine Learning Intern, Digital Marketing Intern, Software Testing Intern, UI UX Design Intern. Two duplicate copies (React, Node JS) were closed, not deleted.
  - alias2's placeholder CV row (label `ZZ-QA-TMP`, file `zz-qa-dummy-cv.pdf`). Keeps the browse lists open for alias2. Do not apply with it: the file does not exist.
  - The alias accounts themselves (alias1 employer, alias2 student, alias3 alumnus, alias4 Westbridge college admin). The owner sets and changes their passwords; tests do not.
- **A test run removes only records that run created**, and only after it records its result: its own applications, drafts, uploads, notifications from its own steps. Never remove keep-list data, other people's data, or anything created before the run.
- **If a test would change keep-list data** (apply to, close, edit or approve those postings; replace alias2's CV), ask the owner first.
- InternSafar has its own rule (alias accounts saved and restored, dated plus-addresses deleted after the case): `internship-portal/docs/ai-context/domains/testing.md`.
