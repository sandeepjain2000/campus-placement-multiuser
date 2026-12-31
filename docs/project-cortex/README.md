# Placement Hub — Project Cortex

This folder is the **AI project-context pack** for **Placement Hub** (`campus-placement-multiuser`). It follows the InternSafar context-pack layout: one index, one folder map, and one domain file per area. It is plain markdown in the repo.

It is **not** the application source. It is a map so an AI or a person can orient quickly, then open the real files.

| Property | Value |
|----------|--------|
| Lives at | `campus-placement-multiuser/docs/project-cortex/` |
| Handoff zip | `campus-placement-multiuser/docs/placementhub-project-cortex.zip` (rebuild after pack edits — see `CONTEXT_UPDATE.md`) |
| Git | Tracked with this app. Safe to push only while it contains no secret values |
| App to edit | `campus-placement-multiuser/` |
| Do not edit | `campus-placement-multiuser/internship-portal/` (frozen nested InternSafar copy) |
| Built | 2026-10-19 |
| Last pack refresh | 2026-12-31 (Namecheap A-record step added to the AWS runbook and current AWS plans). Previous same day: (AWS folder check: live plus latest rollback only; leftover UI tar removed). Previous: 2026-12-30 (local only: Manage Employers pagination; AWS unchanged). Previous same day: (Manage Colleges pagination and the list standard; AWS `20261230-colleges-paging`). Previous same day: (email retry queue on Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` and GitHub `main`, migration 133 applied to the shared database; AWS `20261230-mail-queue`). Previous same day: (partial AWS release `20261230-bulk-registration`: Bulk College Registration, simpler student import, Help Chat fix; migrations 119 + 130–132). Previous same day: final review of the bulk-only AWS plan; waiting on D11; AWS unchanged). Previous same day: simpler student import added to the bulk-only AWS plan; no extra schema or backfill; AWS unchanged). Previous same day: owner answers recorded in the bulk-only AWS plan; only the go-ahead is open; AWS unchanged). Previous same day: Vercel `dpl_H1QuQTVHBdDs4qtmMSprbbonUYU5`: Bulk College Registration allows shared passwords; the 2026-12-30 follow-up pushed to GitHub `main`; bulk-only AWS plan re-checked against AWS; AWS unchanged). Previous same day: local only: Bulk College Registration allows shared passwords). Previous same day: bulk-only AWS deployment plan stored in `work/2026-12-30-aws-bulk-registration-only/`; older EC2 rollback folder removed; no deploy. Previous same day: read-only AWS migration assessment stored in `work/2026-12-30-aws-migration-assessment/`; AWS unchanged. Previous same day: Vercel `dpl_E5ghjcwAQdy2yRNHqLkPz3YqqyD2`: Bulk College Registration follow-up; migrations 131 and 132 applied to the shared database; GitHub and AWS unchanged. Previous same day: local Bulk College Registration history paging, email-slot reservation, Already Registered verification, replacement-file preview and blank-expiry tracking; migrations 131 and 132 not applied to the shared database; Vercel, GitHub and AWS unchanged. Previous same day: local Bulk College Registration duplicate preview reasons; migration 131 not applied to the shared database; Vercel, GitHub and AWS unchanged. Previous same day: local Bulk College Registration functional audit. Previous same day: local Bulk College Registration follow-up. Previous: 2026-12-29 (Vercel `dpl_FFA5Am3V68uuBzqBNzEPNLrpMcAL`: History reason for skipped bulk rows; earlier the same day Bulk College Registration on Vercel `dpl_4D4mNj5kJxAw2t6J2MqgtnPzBoSz`, migration 130 applied, pushed to GitHub `main`; earlier the same day external BIZATHON automation superseded and removed; Vercel `dpl_5gRbbsj6fkpicGps9ed5XGVsJv8D` and GitHub `main` carried the tree before that; earlier the same day Vercel `dpl_J2273FNhVWa749tsRptXcf4xsQjg`: dedicated college Skill Demand page; alias2 branch filled on the shared database, PH-FN-25; earlier the same day Vercel `dpl_5T4Puhqd8FSYrc6NVQNNoKQxFqcB`: Skill Insights gate wording, Reports paging, notice hidden; skills library added in `skills/`; AWS push runbook added to `domains/deployment.md`). Previous: 2026-12-26 (migrations 128 and 129 applied; GitHub `7b209d6`; Vercel `dpl_BSM4BZSxsXd5boyXG5qW54xmt29k`; AWS unchanged) |

## Read order (every non-trivial task)

```text
README.md  (you are here)
  → PROJECT_INDEX.md          # what the product is + hard rules
  → SKILLS_MAP.md             # read the skills that match the task
  → FOLDER_STRUCTURE.md       # where files live
  → domains/<one domain>.md   # only the active area
  → open live source under src/, db/, qa/, scripts/
```

Do **not** load every domain file or every skill up front.

```mermaid
flowchart TD
  R[README.md] --> I[PROJECT_INDEX.md]
  I --> F[FOLDER_STRUCTURE.md]
  F --> D[domains/ one domain]
  D --> S[Live source]
  I --> ST[STATUS.md]
  I --> DEC[DECISIONS.md]
  I --> W[work/]
  D --> FR[Folder README.md]
  FR --> S
```

## File map

| File | Purpose |
|------|---------|
| `PROJECT_INDEX.md` | Product map, stack, domains, hard constraints |
| `STATUS.md` | Current deploy and migration state |
| `CHANGELOG.md` | Changes to this pack |
| `FOLDER_STRUCTURE.md` | Important folder/route tree |
| `RELATED_WORKSPACE.md` | Sibling folders outside the app |
| `SKILLS_MAP.md` | Which skill to open for each kind of task |
| `skills/` | Skills catalogue and adapted design, testing and code-review material |
| `DECISIONS.md` | Stable confirmed decisions |
| `CONTEXT_UPDATE.md` | When to refresh this pack |
| `AGENTS.md` | Cortex rules and deny-list |
| `domains/*.md` | Auth, DB, roles, UI, workflow, deploy, testing, AI |
| `workflows/*.md` | Development and database-change procedures |
| `work/` | Dated work plans and Known Gaps |
| `templates/` | Shape of a new work folder |

### Domains

| Domain | File |
|--------|------|
| Product | `domains/product.md` |
| Authentication and access | `domains/auth.md` |
| Database | `domains/database.md` |
| Student and alumni | `domains/student.md` |
| Employer | `domains/employer.md` |
| College | `domains/college.md` |
| Super admin | `domains/superadmin.md` |
| Placement workflow | `domains/workflow-core.md` |
| UI / UX | `domains/ui-ux.md` |
| Integrations | `domains/integrations.md` |
| AI opportunity search | `domains/ai-opportunity-search.md` |
| Resume Strength Review | `domains/resume-strength-review.md` |
| Suggest Skills | `domains/skill-suggest.md` |
| Help Chat | `domains/help-chat.md` |
| API contracts | `domains/api-contracts.md` |
| Stack and environments | `domains/stack-and-environments.md` |
| Deployment | `domains/deployment.md` |
| Push checklist | `domains/push-checklist.md` |
| Testing | `domains/testing.md`, `domains/testing-case-map.md` |

The old numbered folders (`01-product/` … `09-work/`) are redirect stubs.

## Source-of-truth order

1. Live source / config / migrations under `campus-placement-multiuser/`
2. Approved repo docs (`AGENTS.md`, `README.md`)
3. Matching skill listed in `SKILLS_MAP.md`
4. This pack
5. Inference (last; never invent tables, roles, or status enums)

## Secrets

Cortex never stores real passwords, keys, database URLs, server addresses, or SSH key paths. The AWS guide in the repo root keeps Ctrl+H placeholders. A copy with those placeholders filled in stays off GitHub.
