# Database changes

Two databases, no migration table: the shared Supabase database (local **and** Vercel) and AWS RDS (shared server with InternSafar). Details: `../domains/database.md`, `db/migrations/README.md`.

## Steps

1. **Write** `db/migrations/NNN_name.sql` with the next free number. Header: what, why, order relative to the code deploy, and a read-only preview query if it changes data. Guard with `IF NOT EXISTS` / `DO $$` checks so a re-run is harmless.
2. **Make the code tolerant**: code that reads the new column/table must work while it is missing on the other database (probe with `hasColumn` / `to_regclass`, fall back).
3. **Classify:**
   - Additive (new table/column/index): apply before or with the code.
   - Destructive or constraining (drop, rename, NOT NULL, CHECK): apply **after** the new code is deployed and verified on every host that uses that database. Say "post-deploy" in the header.
   - New column blank on old rows: plan a one-time fill with values that keep today's behaviour (temporary script, removed afterwards). No new "legacy" flags.
4. **Apply to the shared database** only with the owner's yes: `node scripts/db_exec_sql_file.js db/migrations/NNN_name.sql`. This changes Vercel immediately.
5. **Verify** with a read-only query and the affected screens on Vercel.
6. **Record**: `db/migrations/README.md` table, `../domains/push-checklist.md` (AWS pending), `../STATUS.md`.
7. **AWS** with the next AWS pack, in the same order (additive → code → post-deploy). Compare AWS columns with the shared database first; log it in the `work/` folder for that push.

## Do not

- Restore a whole-database snapshot on AWS (rolls back InternSafar).
- Use `DROP TABLE … CASCADE` on the shared RDS server.
- Run demo seeds, password resets (`062`) or purge files on AWS without the owner asking.
- Change the 20 core demo accounts on AWS.
