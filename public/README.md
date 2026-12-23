# `public/` — static files served from `/`

| Path | What |
|---|---|
| `brand/placementhub-mark.png` | App logo mark (sidebar, login, emails) |
| `logos/` | Demo college and company logos used by seed data (IITM, NITT, BITS, Infosys, `corp_*`, `No-Selection-Icon.png`) |
| `help/` | Screenshots used in help documentation |
| `robots.txt` | Crawl rules |
| `*.svg` | create-next-app leftovers (`file`, `globe`, `next`, `vercel`, `window`); unused by the app as far as known |

Real user uploads (logos, avatars, CVs, documents) go to S3, never here. The CSP allows images from `self`, `data:`, `blob:` plus the storage (S3) host; a new external image host needs a CSP change in the root `securityHeaders.mjs`.
