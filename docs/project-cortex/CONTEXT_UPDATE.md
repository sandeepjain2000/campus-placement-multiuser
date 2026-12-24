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

Last zip rebuild: **2026-12-24** (after migration 126, Vercel deploy `dpl_HTHkSwYedrJLF4o43WC1fc9Lc1FF`, college onboarding still disabled).

## Skills

Update a skill only if the workflow itself changed. Do not copy skill text into domain docs.
