# `db/sqlite/` — local SQLite (laptop only)

| File | What |
|---|---|
| `guided_testing.schema.sql` | Schema for the Guided Runner's manual-testing log (tracked) |
| `guided_testing.sqlite` (+ `-shm`, `-wal`) | Created on first use by `src/lib/guidedRunnerDb.js` (Node `node:sqlite`). Path override: `GUIDED_TESTING_SQLITE_PATH`. Gitignored |

Used by the Guided Runner (`src/lib/guidedRunner*.js`, `qa/runners/guided/run-guided.mjs`, the `/developer` page). Not used by the deployed app on Vercel or AWS.

`npm run seed:email-marketing-sqlite` (`scripts/seed_email_marketing_sqlite.py`) creates a separate `email_marketing.sqlite` for an old email-marketing source list; it is not part of the product and the file is not present now.

`.sqlite` files are gitignored. Do not commit them.
