# `scripts/` — developer and ops scripts

89 one-file scripts (Node, PowerShell, Python) plus `lib/demoBulkStudentNames.cjs`. Most read the database URL from the local env file, which points at the **shared Supabase database that Vercel also uses**. Treat every write script as a production change for Vercel.

## Used regularly

| Script | Purpose | npm shortcut |
|---|---|---|
| `db_exec_sql_file.js` | Run one SQL file in one transaction (migrations, seeds) | `db:exec-sql-file`, `db:migrate:NNN` |
| `generate_db_docs.js` | Write `docs/help/developer/database-schema.md` from the live database | `db:generate-docs` |
| `sync_routes_by_role.mjs` | Regenerate `qa/routes-by-role.js` from `src/config/dashboardMenu.js`; run after menu changes | none (run `node scripts/sync_routes_by_role.mjs`; the `qa:sync-routes` named in its header is not in `package.json`) |
| `seed_academic_taxonomy.js` | Load the academic taxonomy after migration 096 | `seed:academic-taxonomy` |
| `seed_college_*_demo.js`, `seed_iitm_drives.js` | Dynamic demo data per tenant (applications, offers, hiring assessments, interviews, drives) | `seed:college-*-demo` |
| `seed_westbridge_showcase_2026.js` | Idempotent Westbridge showcase rows on the shared Vercel database. alias2 unrestricted, plus4 locked/placed, alias6 not recreated. Approves existing QA Test Co for Westbridge and writes assessment CSVs under `docs/project-cortex/work/2026-12-26-westbridge-showcase/csv/`. Campus/alumni apply rules are preserved: alumni are not placed on internships or drives, and campus students are not placed on alumni jobs. plus4 is set to joining year 2022, batch year 2022 and graduation year 2026. Writes `rollback-manifest.json`. Does not send mail | none — `node scripts/seed_westbridge_showcase_2026.js` |
| `rollback_westbridge_showcase_2026.js` | Removes showcase IDs and restores recorded previous alias2/plus4 values, including plus4 joining academic year. Does not recreate alias6. Also removes the seed-created QA Test Co Westbridge approval and showcase assessment uploads, and restores the previous Data Analyst Intern assessment row | none — owner request only |
| `run-semester-rollover.mjs` | Call the deployed rollover API (May–June unless `--force`) | — |
| `run-with-log.mjs` | Run a command with output copied to `logs/run-<timestamp>.log` | — |
| `scan-validation-alignment.mjs` | Compare form validation with `src/content/formFieldRegistry.js` | — |
| `audit-platform-error-logging.mjs`, `wire-api-error-logging.mjs` | Check / add the `withApiHandlers` wrapper on API routes | — |
| `audit-table-filters.mjs`, `audit-theme-contrast.mjs` | UI audits (table filters per menu screen, colour contrast) | — |
| `sync-admincn-ui.mjs`, `compare-admincn-ui.mjs`, `strip-ui-tsx.mjs` | Re-sync `src/components/ui` from AdminCN by type-stripping | — |
| `md_to_docx.py`, `render_mermaid_png.py` | Product manual and diagram exports | — |
| `pull-app-only.ps1` / `.bat` | Pull app code without touching env files | — |

## Diagnostics (read-only)

`mail-reconciliation-report.js [--json]`: important emails missed before the retry queue existed. Sends nothing.

`check-*.mjs` / `check_*.js`, `diagnose_*.js`, `diag_drives.js`, `query_*.js` (mail logs), `lookup_error_log.js` (find a platform error by reference), `smoke-*.mjs` / `smoke_*.js`, `verify_071_migration.js`, `scan-use-before-init.mjs`, `compare-login-parity.mjs`.

## Destructive or sensitive: owner go-ahead first

| Script | Why |
|---|---|
| `clear_all_placement_data.js` (`db:clear-placement`) | Hard-deletes all jobs, programs, drives, applications, logs |
| `purge_all_program_listings.js`, `purge_internships_drives.mjs` | Soft-delete listings in bulk |
| `delete_test_employers.py`, `delete_test_college_tenants.py` | Delete accounts (use `--dry-run` first). `delete_test_employers.py` deletes every employer except five demo ones and leaves their logins behind (PH-FN-37) |
| `restore-from-backup.ps1`, `restore_arjun_demo.js`, `restore_demo_account_names.js` | Overwrite data; core demo accounts must not change on AWS |
| `add_password_reset.js` | Password changes. Migration `062` is retired (no-op); `db:reset-passwords` was removed |
| `fix_*.js`, `alias-college-gmail-internsafar.js` | One-off data rewrites |
| `generate_test_cases_xlsx.py`, `generate_delta_test_cases_xlsx.py` | **Do not run.** They rebuild the workbooks in `docs/test-cases/`, bring back the removed placeholder rows and drop recorded run results (see `docs/test-cases/README.md`) |
| `test-login-support-mail.mjs` (`test:login-support-mail`) | **Sends real mail** (to a YOPmail inbox). Never point it at a bounce address |
| `pull-aws-database-url-oneoff.ps1`, `rewrite-aws-db-host-public.js`, `show_db_hosts.js`, `verify-aws-credentials.mjs`, `upload-to-s3.mjs`, `nvidia-json-to-vercel-env.mjs` | Touch credentials, hosts or env files. Never paste their output into docs or chat; never let them overwrite an existing env file |

## Leftovers

`_patch_mb_mobile.js`, `_tmp_student_create_context.js`, `_write_quick_modal.js`, `_schema_dump.txt`, `run-migration-002.js`, `run_seed.js`, `execute_seed.js`, `append_seed.js`, `fix-college-jsx-tags.mjs`, `fix-missing-imports.mjs`, `normalize-route-config.mjs`, `gen-faq-sql.mjs`, `build_*.py` are one-time migration helpers from earlier work. Keep them unless the owner agrees to delete; do not build on them.

## Rules

- No script may send mail to a bounce address or change the 20 core demo accounts on AWS.
- Do not run `vercel` from a script; deploy only with `deploy.bat`.
- `qa:sync-help-knowledge` (`sync_help_knowledge.mjs`) indexes help into the database and leaves `docs/help` markdown unchanged. Add `--export-markdown` only if the markdown files should be regenerated.
