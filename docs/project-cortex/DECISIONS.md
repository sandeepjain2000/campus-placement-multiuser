# Decisions

Locked decisions. Details and commands stay in `domains/deployment.md` and the setup guide.

| Decision | Choice |
|----------|--------|
| Certifications Entry (approved 2026-12-23, implemented locally 2026-12-24) | Dedicated **Certifications** tab on My Profile. Student rows in `student_certifications` (migration 125). Catalogue follows the SuperAdmin Skill Dictionary pattern. Certificate uploads stay under Documents. **Completion Certificate (Future)** stays. Normal app rollback keeps the table and saved rows. See `work/2026-12-23-certifications-entry/`. |
| Job Search Preferences (approved 2026-12-24, on Vercel after migration 126) | Save and display only. College admin can edit; college, committee and employer can view. Suggestions are a starter list plus authorised live titles and locations, with custom entry. Work modes are multi-select; empty means no preference. Locations are arrays; a comma inside a value is kept. Caps are 10 / 10 / 80 and never silently drop stored values. A stored location `Remote` is kept as a location. Concurrent student and college preference edits use a baseline and 409, or keep the newer stored preferences when the other side did not change them. Migration 126 is additive. Rollback leaves the new columns and comma-containing location arrays. |
| Server, database, EC2 | The same server, the same database, and the same EC2. The only thing different is the domain |
| Public address | `https://app.placementhub.online/` |
| Homepage | `placementhub.online` and `www` stay on the current homepage |
| DNS | One A record for the subdomain, in Namecheap. Do not change `@` or `www` |
| Public IP | The server’s existing address. A second public IP is not required |
| Process | Placement Hub on port 3001. InternSafar stays on port 3000 |
| Memory | Add 4 GB swap for the build. Do not resize the server |
| Data | Scan Supabase first. Copy all rows only if the only accounts left are the owner’s core accounts and those accounts have no transactions. If the scan fails, stop |
| Undo | Placement Hub only. Do not restore the server backup or an RDS snapshot. Do not use `DROP TABLE ... CASCADE`. Also drop `sync_job_posting_is_visible` if nothing else uses it |
| Backup | A dump of the current database on the server, before any Placement Hub change. Not an RDS console snapshot. A Placement Hub-only dump comes only after those tables exist |
| Secrets in git | Placeholders in the guide and in Cortex. Filled-in values stay off GitHub |
| Mail during tests (2026-10-21) | Never run a test that sends mail to a bounce address. The 20 AWS core accounts already have `email_verified_at`, so sign-in does not send mail and those accounts stay as they are. A new registration still sends a verification email. Bounce deliveries: `arjun.verma@iitm.edu`, `test-notifications@nitt.edu`, `qa-create-check@placementhub.online`, `@campus-placement.work`. The other 18 deliver to a real personal inbox |
| Core accounts (2026-10-21) | Do not test them. Test only with a genuine account. Leave them for a demo if one is required. A demo is expected on Vercel, not on AWS. No production process may touch them |
| Vercel deploy (2026-10-22) | `deploy.bat` in this folder, token in `.env.vercel.local`, account `lawcarelegal20-6778`. No standing `.vercel` folder. A GitHub push is not this deploy. InternSafar is `placementhubsupport-7197` and its own `deploy.bat` |
| Vercel env values (2026-12-14) | Not by hand in the dashboard. Keys go in `.env.vercel.production.local` (gitignored) and are pushed with `push-vercel-env.ps1` (same token, account and project checks as `deploy.bat`), then `deploy.bat`. The script is the only approved way to change Vercel env values |
| Consent notice approval (2026-12-23) | SuperAdmin approves the current CV review or Suggest Skills consent notice on Platform Settings → CV review. The approval is stored in `platform_settings` and is added to the env approval, so a notice-version change does not need a redeploy. The existing AI on/off switch stays |
| Employer Decline and Withdraw (2026-12-23) | Decline stays application status `rejected` and is shown to the student as **Declined by the employer**. Reject stays **Not qualified**. Employer Withdraw leaves a marker and the student may apply again. A student withdrawal stays final |
| Closed offers (2026-12-23) | A declined, expired or revoked offer closes a linked selected application. Reopening that offer restores Selected only when this closure closed the application |
| Alumni scope (2026-12-23) | Alumni offers, interviews, calendar and reminders are limited to alumni jobs. Campus PPO, mentorship, internship feedback and clarifications are refused for alumni |
| Help Chat access (2026-12-23) | `/api/help/ask` stays public. Limits are per caller, not a platform daily cap. AI is called only on submit. DeepSeek answers first, then OpenAI, then the help excerpt. NVIDIA is not a Help Chat overflow |
| Cortex layout (2026-12-23) | Placement Hub Cortex follows the InternSafar pack layout: `PROJECT_INDEX.md`, `FOLDER_STRUCTURE.md`, `domains/`, `work/`. Update it in the same task as a code change |
| Home page (2026-10-22) | `/` opens sign-in on AWS, Vercel, and local. The Vercel demo landing, including the YOPmail Demo Emails line and Developer Notes, is saved at `saved-demo-landing/page.js` and is not a route |

File storage stays on the bucket Placement Hub already uses. Do not create or change a bucket for this setup. The database login stays the existing one on that server. A separate Placement Hub login is not a new server or a new database, and it is not part of this setup.

Still open: what happens to the Vercel site after AWS is up.
