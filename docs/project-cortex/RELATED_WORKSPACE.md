# Related workspace folders

These folders sit beside the app under the parent workspace.

**Source of truth for running code:** `campus-placement-multiuser/` only.
**Folder tree inside the app:** `FOLDER_STRUCTURE.md`.
Open the folders below only when the task needs them.

| Folder | Role | When to open |
|--------|------|----------------|
| `campus-placement-multiuser` | Live edit + Vercel deploy tree | Always for product work |
| `.kiro/specs/` | Feature specs | When a domain cites a spec |
| `aws deploy` | AWS guides, packs and push plans | AWS deploy planning. Do not copy secrets into Cortex. Namecheap A-record steps: `Namecheap_DNS_A_Record_General_Steps.md` in the app root and in this pack |
| `Aws deployment documents` | Formal runbooks | Human runbooks |
| `admincn-free` | AdminCN template | UI migration only when the user names it |
| `gemini-tsx-handoff` | Gemini HTML mocks | InternSafar redesigns |
| `Development prompts for cursor to use` | Plan / build / verify standing prompts | Plan / build / verify modes |
| `new prompt files`, `prompts` | Originals of the skills.sh list and the design, testing and code-review prompts | Only to compare or refresh the copies in [skills/README.md](skills/README.md) |
| `project-cortex-analysis` | Cortex analysis notes | Context-pack work |
| `_local-backups-placement-hub` | Dated Placement Hub backups | Restore or compare old UI only |
| `campus-placement-multiuser-local-redesign-backup-2026-10-10` | Older redesign backup | Compare only |
| `internship-portal` | InternSafar sibling app | InternSafar work only |
| `internship-portal-aws-handoff` | InternSafar AWS deploy pack | InternSafar ops |
| `internship-portal-aws-handoff-WITH-SECRETS`, `.local-secrets`, `nvidia keys` | May contain secrets | Do not open for Cortex. Never copy secrets into this pack |
| `_archive-root-clutter` | Archived clutter, including migration-compare snapshots | Parity compares |
| `_archive-root-clutter/bizathon-onboarding-automation/` | Superseded Google Apps Script college onboarding project, archived 2026-12-29. PlacementHub does not depend on it | History only. Do not run, install or enable it |

## Workspace root files

| Path | Role |
|------|------|
| `PLACEMENTHUB_UI_MIGRATION_MASTER_PLAN.md` | UI migration master plan |
| `campus_placement_inplace_migration_plan.md` | In-place migration plan |
| `UI-MIGRATION-SOURCES.md` | Migration source index |
| `Development prompts for cursor to use/` | Standing prompts. Filenames are swapped relative to contents; go by content |

## Explicitly out of product-edit scope

| Path | Rule |
|------|------|
| `campus-placement-multiuser/internship-portal` | Frozen nested copy — do not edit or deploy from here |
| `internship-portal/` | InternSafar — not Placement Hub unless the user says otherwise |
