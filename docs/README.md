# Documentation index

Markdown in this repo is grouped by purpose. **Root-level** `PRODUCT.md`, `DESIGN.md`, and `AGENTS.md` stay at the repo root for tooling (Impeccable, Cursor agents).

**Start here for code context:** [`project-cortex/PROJECT_INDEX.md`](project-cortex/PROJECT_INDEX.md) (overall map, hard constraints, current deploy state), then the `README.md` in the folder you are working in (index below).

## Layout

| Path | Purpose |
|------|---------|
| [`PRODUCT.md`](../PRODUCT.md) | Product purpose, users, brand tone |
| [`DESIGN.md`](../DESIGN.md) | UI / design system principles |
| [`AGENTS.md`](../AGENTS.md) | Agent / contributor conventions |
| [`project-cortex/`](project-cortex/) | AI project map in the InternSafar layout: `PROJECT_INDEX.md`, `FOLDER_STRUCTURE.md`, `domains/`, `workflows/`, `work/`. No secret values. Handoff zip: `placementhub-project-cortex.zip` |
| [`product/`](product/) | Feature overview & flows (product manual) |
| [`test-cases/`](test-cases/) | PlacementHub Excel/CSV test case suites |
| [`help/`](help/) | Role-based help markdown (also part of the Help Chat corpus; `developer/` holds generated DB schema docs and is excluded). `npm run qa:sync-help-knowledge` leaves these files unchanged unless `--export-markdown` is passed |
| [`diagrams/`](diagrams/) | Mermaid sources + PNG exports used by `scripts/md_to_docx.py` |
| [`static-mockups/`](static-mockups/) | Static HTML mockups (reference only, not served) |
| [`CVs/`](CVs/) | Sample `.docx` CVs for QA upload / apply-picker tests (not seeded, not linked from the app) |
| [`archive/`](archive/) | Unrelated or legacy one-off documents (`.md`, `.txt`, `.docx`) |
| `unpacked_*`, `__MACOSX/`, loose `.txt` / `.pptx` / `.ics` / `.pdf` here | Leftovers from document conversions and one-off tasks. Not referenced by the app. `sandeepjain200019@gmail.com.ics` is a personal calendar export; do not share it |
| [`qa/docs/`](../qa/docs/) | Manual QA playbooks & guided runner docs |
| [`adhoc/`](../adhoc/) | Rarely used one-off scripts (debug, legacy seed, old DB runners) |
| [`scripts/`](../scripts/) | Maintenance scripts (`db:exec-sql-file`, seeds, audits) |
| [`qa2/reports/`](../qa2/reports/) | Batch Playwright / agent test result write-ups |

## Folder README index

Each folder README says what the folder owns, its main files, and the rules for changing it.

| Area | README |
|---|---|
| Repo root | [`README.md`](../README.md) |
| Source | [`src/`](../src/README.md) · [`src/app/`](../src/app/README.md) · [`src/app/api/`](../src/app/api/README.md) · [`src/app/dashboard/`](../src/app/dashboard/README.md) |
| Role screens | [`student`](../src/app/dashboard/student/README.md) · [`employer`](../src/app/dashboard/employer/README.md) · [`alumni`](../src/app/dashboard/alumni/README.md) · [`college`](../src/app/dashboard/college/README.md) · [`admin`](../src/app/dashboard/admin/README.md) |
| Components | [`src/components/`](../src/components/README.md) · [`src/components/ui/`](../src/components/ui/README.md) |
| Shared logic | [`src/lib/`](../src/lib/README.md) · [`aiSearch`](../src/lib/aiSearch/README.md) · [`resumeReview`](../src/lib/resumeReview/README.md) · [`skillSuggest`](../src/lib/skillSuggest/README.md) · [`skillDictionary`](../src/lib/skillDictionary/README.md) · [`email`](../src/lib/email/README.md) · [`academicTaxonomy`](../src/lib/academicTaxonomy/README.md) |
| Config & copy | [`src/config/`](../src/config/README.md) · [`src/content/`](../src/content/README.md) |
| Database | [`db/`](../db/README.md) · [`db/migrations/`](../db/migrations/README.md) · [`db/seeds/`](../db/seeds/README.md) · [`db/sqlite/`](../db/sqlite/README.md) · [`supabase/`](../supabase/README.md) · [`sql/`](../sql/README.md) |
| Scripts & QA | [`scripts/`](../scripts/README.md) · [`qa/`](../qa/README.md) · [`qa/docs/`](../qa/docs/README.md) · [`qa/data/`](../qa/data/README.md) · [`qa2/`](../qa2/README.md) · [`adhoc/`](../adhoc/README.md) |
| Docs | [`help/`](help/README.md) · [`test-cases/`](test-cases/README.md) · [`static-mockups/`](static-mockups/README.md) · [`CVs/`](CVs/README.md) |
| Other | [`public/`](../public/README.md) · [`prompts/`](../prompts/README.md) · [`scratch/`](../scratch/README.md) · [`cybersecurity/`](../cybersecurity/README.md) · [`saved-demo-landing/`](../saved-demo-landing/README.md) · [`backups/`](../backups/README.md) (local) · [`data/`](../data/README.md) (local, secrets) |

`internship-portal/` inside this repo is a **frozen** copy of InternSafar. Do not edit it; InternSafar work happens in the sibling folder outside this repo.

## Product & flows

- **[PlacementHub functionality](product/placementhub-functionality.md)** — roles, features, end-to-end journeys (Word: `product/placementhub-functionality.docx` via `python scripts/md_to_docx.py`)
- **[Campus placement user guide](product/campus-placement-system-user-document.docx)** — stakeholder user documentation (regenerate: `python generate_docs.py`)
- [`super-admin-proxy-login-ilead.md`](super-admin-proxy-login-ilead.md) — steps for uploading iLEAD students through super admin proxy login

## Archive (legacy / out of scope)

- [Attendance management SOP](archive/attendance-management-late-ptl-dsi-sop.md) · [Word copy](archive/attendance-management-late-ptl-dsi-sop.docx)

## Help library

See **[help/README.md](help/README.md)** for role-based help. In-app help sections come from `src/content/helpDocumentation.js`.

## QA testing

See **[qa/README.md](../qa/README.md)** and **[qa/docs/README.md](../qa/docs/README.md)** for runners and the manual test playbook.

Test case workbooks: **[test-cases/](test-cases/)** (main suite, delta, import/export, email templates, workflow/negative).
