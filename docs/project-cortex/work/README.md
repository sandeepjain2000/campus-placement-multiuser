# Work hub

Each piece of work gets a folder here once it starts. Project health is the catch-all for small UI notes.

| Folder | What it is |
|--------|------------|
| `2026-12-30-email-retry-queue/` | Priority-based email retry queue and migration 133. On Vercel `dpl_G8koCTb1LQWMGMbDo3UQWakpNU17` and GitHub `main`. AWS: authorised by the owner on 2026-12-30, not deployed when this was committed. Includes the missed-email reconciliation report. |
| `2026-12-26-westbridge-showcase/` | Permanent Westbridge showcase data on the shared Vercel/local database. Corrective layout 2026-12-26: alias2 unrestricted, `placementhubsupport+4` locked/placed, alias6 removed. QA Test Co approved as the second Westbridge employer and is the cross-employer FCFS viewer; assessment CSVs in `csv/`. Campus/alumni FCFS examples corrected the same day. plus4 joining year aligned to 2022 so profile Batch matches the 2026 cohort. Manual guide: `README.md`. Rollback IDs: `rollback-manifest.json`. AWS unchanged. |
| `2026-12-23-certifications-entry/` | Certifications Entry. Migration 125 applied to the shared database and deployed to Vercel 2026-12-24. AWS not deployed. See `Implementation Plan.md` and `Implementation Log.md`. |
| `2026-12-30-aws-bulk-registration-only/` | Plan for deploying only Bulk College Registration to AWS (migrations 130–132, no backfill) plus the Help Chat fix. **Plan only, awaiting approval.** Re-checked against AWS the same day. The log records the 2026-12-30 EC2 folder cleanup. |
| `2026-12-30-aws-migration-assessment/` | Read-only AWS catch-up assessment. Plan only. AWS unchanged. Start at `README.md`. |
| `project-health/` | `Known Gaps.md` and `Implementation Log.md` (UI audit from 2026-10-10, updated as items are fixed) |
| `2026-11-02-env-sync-push/` | AWS executed 2026-11-02 (`4ed6263…` + migration `117`, no account backfill). Vercel still pending. See `Implementation Plan.md` + `Implementation Log.md` |
| `2026-11-06-published-desc-push/` | AWS executed 2026-11-06 — `657ea3e` published description-save fix. **No schema / no backfill.** Vercel not in this pass. |
| `2026-11-13-aws-catchup/` | AWS executed 2026-11-13 — catch-up app pack from Vercel working tree. **No schema / no backfill.** See `Implementation Plan.md` + `Implementation Log.md`. |
| `2026-11-14-active-status-push/` | AWS executed 2026-11-14 — `c988cf2` Active-vs-pending college/employer status + import template. **No schema / no blank-fill** (runtime heal only). |
| `2026-11-18-csv-sections-push/` | AWS + Vercel executed 2026-11-18 — `02055bf` CSV Sections ignore + Verified Yes sample. **No schema.** |
| `2026-11-18-titles-attachments-push/` | AWS executed 2026-11-18 evening — `9b4d38d` truncation titles + create attachments. Older PH rollback pruned first. **No schema.** |
| `2026-11-24-proxy-login-push/` | GitHub + AWS executed 2026-11-24 — `0189596` Super Admin proxy login + additive migration **118** (no account blank-fill). |
| `2026-12-02-students-register-push/` | AWS executed 2026-12-02 — `b11d1dc` (Register in login card, SA Students, sort fixes). **No schema / no backfill**, checked read-only on the live AWS DB before the swap. |
| `2026-12-04-security-csp-logo/` | Executed 2026-12-04 on GitHub, Vercel and AWS — `a6bed5f` tight CSP (self + S3), HSTS on static, SSRF-safe logo rehost, inline styles moved to `component-styles.css`. **No schema / no backfill.** |
| `2026-12-08-login-throttle/` | Executed 2026-12-08 on GitHub, Vercel and AWS — `398670d` sign-in throttle (10 failed per email / 50 per IP in 15 min). **No schema / no backfill.** |
| `2026-12-02-approval-status/` | Executed 2026-12-02/03 — `bfc8c0e` + migration **119** (`registration_approved_at` + trigger), blank-fill 39 local / 8 AWS. Fixes "Reactivate" on new registrations. |
| `2026-11-11-security-findings-remediation/` | Candidate security test verification (PH-01…PH-04 + zip screenshots). **Plan only — no fixes yet.** See `Implementation Plan.md`. |
| AWS first-time setup | Standing ops plan in `domains/deployment.md` (server/tables done 2026-10-21; app URL answers) |

Work done on Vercel only since 2026-12-14 (Job Tracker, AI opportunity search, CV review, fixes) has no folder here yet; its record is in `domains/deployment.md`, the two AI ops notes and Known Gaps. Feature specs (requirements, design, tasks) for that work live outside the repo in the workspace `.kiro/specs/`: `ai-nl-job-search`, `ai-resume-strength-review`, `batch-year-fix`, `dev-notes-password`, `job-tracker`, `skill-dictionary-management`.

## What a work folder contains

Minimum: a short plan, plus a log once code changes. Source notes go in `source/` inside that folder. Templates: `../templates/Feature Folder.md`.
