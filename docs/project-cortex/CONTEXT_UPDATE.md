# Context update policy

The pack is tracked in git and pushed to GitHub with the app.
The always-loaded entry point `AGENTS.md` (app root) and the workspace rule `.cursor/rules/update-project-cortex.mdc` make updating it **mandatory in the same task** as the code change.

Two layers of context, both kept current in the same task as the code change:

| Layer | Where | Holds |
|---|---|---|
| Overall | `docs/project-cortex/` (`PROJECT_INDEX.md` first) | Product, domains, hosts and deploy state, decisions, workflows, open gaps |
| Per folder | `README.md` in each main code folder (index: `FOLDER_STRUCTURE.md`) | What the folder owns, key files, change rules |

## Update `docs/project-cortex/**` when a change adds, removes, or changes

- A feature or role behaviour → the matching `domains/<role>.md` and the role's `src/app/dashboard/<role>/README.md`
- A page route or API endpoint → `FOLDER_STRUCTURE.md`, `domains/api-contracts.md`, `src/app/api/README.md`
- DB schema: migration, table, column, status value, apply order → `domains/database.md`, `db/migrations/README.md`, and `domains/push-checklist.md` if AWS still needs it
- Auth / session / registration / verification / login rules → `domains/auth.md`
- Env var **names** (never values) → `domains/integrations.md` and `domains/push-checklist.md`
- npm scripts or QA commands → `scripts/README.md` or `qa/README.md`, and `domains/testing.md`
- A deploy, migration run or rollback → `domains/deployment.md`, `STATUS.md`, `PROJECT_INDEX.md`
- A stable product decision → `DECISIONS.md`
- A bug found and not fixed → `work/project-health/Known Gaps.md`
- Folder / route map when new areas or role pages land → `FOLDER_STRUCTURE.md`
- Related-folder map if workspace folders move or rename → `RELATED_WORKSPACE.md`

## Do not update for

- Pure CSS / copy tweaks
- Bug fixes that do not change behaviour or contracts
- Temporary debugging
- Speculative ideas

## Before any `git push` or Vercel deploy (user must have asked for it)

1. Review the diff being shipped against the list above.
2. If anything applies and the pack is not yet updated: update the affected file(s), bump dates, rebuild the zip.
3. Scan the pack for secret values before it ships.
4. Ship pack + zip in the **same commit / push** as the code they describe.
5. Report `Cortex: updated <files>` or `Cortex: no update needed (<reason>)`.

## How to update

1. Change only the affected file.
2. Prefer path references over pasted code.
3. Write concrete facts (paths, route names, script names).
4. Mark uncertain items as **needs project-owner confirmation**.
5. If context contradicts current source: investigate, report, then fix the stale side.
6. Never add a secret value (`AGENTS.md` in this folder).
7. Add a `CHANGELOG.md` line for any Cortex change.
8. New code folder of real size → add a README and a row in `FOLDER_STRUCTURE.md`.

## Zip handoff

| Artifact | Path |
|----------|------|
| Live pack | `campus-placement-multiuser/docs/project-cortex/` |
| Zip (must match pack) | `campus-placement-multiuser/docs/placementhub-project-cortex.zip` |

After any change to files under `docs/project-cortex/`, **rebuild the zip** in the same session:

```powershell
$src = "docs\project-cortex"
$dest = "docs\placementhub-project-cortex.zip"
if (Test-Path $dest) { Remove-Item $dest -Force }
Compress-Archive -Path $src -DestinationPath $dest -CompressionLevel Optimal
```

Last zip rebuild: **2026-12-31** (Namecheap A-record step added to the AWS runbook and current AWS plans; earlier same day: Instant Job Alerts recorded, local only, migration 134 not applied; AWS folder check: live plus latest rollback only; leftover UI tar removed). Previous: **2026-12-30** (local only: Manage Employers pagination; AWS unchanged). Previous same day: (Manage Colleges pagination and the list standard; AWS `20261230-colleges-paging`). Previous same day: (email retry queue on Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` and GitHub `main`, migration 133 applied to the shared database; AWS `20261230-mail-queue`). Previous same day: (initial draft plan for the remaining AWS catch-up; AWS unchanged). Previous same day: (partial AWS release `20261230-bulk-registration`: Bulk College Registration, simpler student import, Help Chat fix; migrations 119 + 130–132). Previous same day: final review of the bulk-only AWS plan; waiting on D11; AWS unchanged). Previous same day: simpler student import added to the bulk-only AWS plan; no extra schema or backfill; AWS unchanged). Previous same day: owner answers recorded in the bulk-only AWS plan; only the go-ahead is open; AWS unchanged). Previous same day: Vercel `dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5`: Bulk College Registration allows shared passwords; the 2026-12-30 follow-up pushed to GitHub `main`; bulk-only AWS plan re-checked against AWS; AWS unchanged). Previous same day: local only: Bulk College Registration allows shared passwords). Previous same day: bulk-only AWS deployment plan stored, with the Help Chat fix added; older EC2 rollback folder removed; no deploy. Previous same day: read-only AWS migration assessment stored; AWS unchanged. Previous same day: isolated test Super Admin `admin@example.test` must stay off Vercel and AWS; shared database Bulk College Registration showcase uploads and the 16 created Demo college accounts removed; Vercel `dpl_E5ghjcwAQdy2yRNHqLkPz3YqqyD2` after migrations 131 and 132; GitHub and AWS unchanged. Previous same day: local Bulk College Registration history paging, email-slot reservation, Already Registered verification, replacement-file preview and blank-expiry tracking; migrations 131 and 132 not applied; Vercel, GitHub and AWS unchanged. Previous same day: local Bulk College Registration duplicate preview reasons; migration 131 not applied; Vercel, GitHub and AWS unchanged. Previous same day: local Bulk College Registration functional audit. Previous same day: local Bulk College Registration follow-up. Previous: **2026-12-29** (Vercel `dpl_FFA5Am3V68uuBzqBNzEPNLrpMcAL`: History reason for skipped bulk rows; earlier the same day Bulk College Registration on Vercel `dpl_4D4mNj5kJxAw2t6J2MqgtnPzBoSz`, migration 130 applied, pushed to GitHub `main`; earlier the same day Vercel `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D` and the GitHub push of the 2026-12-29 tree recorded; external BIZATHON automation superseded and removed; earlier the same day Vercel `dpl_J2273FNhVWa749tsRptXcf4xsQjg` recorded for the Skill Demand page; alias2 branch filled on the shared database, PH-FN-25; earlier the same day Vercel `dpl_5T4Puhqd8FSYrc6NVQNNoKQxFqcB` recorded after Skill Insights gate wording, Reports paging and notice hide, the sample-data notice hide, BIZATHON Already completed notes, BIZATHON monitoring, the skills library in `skills/` and the Skill Insights Vercel deploy).

## Skills

Update a skill only if the workflow itself changed. Do not copy skill text into domain docs.

Exception (owner, 2026-12-29): `skills/` holds the catalogue and adapted copies described in `skills/README.md`. When an original in workspace `new prompt files/` or `prompts/` changes, refresh the copy and keep its project rules block.
