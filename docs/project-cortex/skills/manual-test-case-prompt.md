# Manual test cases and user documentation prompt

> **Placement Hub copy, 2026-12-29.** Source: workspace `prompts/Use the manual-test-case-generator.docx`. Project rules in `AGENTS.md` and `docs/project-cortex/PROJECT_INDEX.md` win over anything below.
>
> **Project email rule.** Test only with a genuine QA account read through `qa/genuineAccounts.js` (`QA_STUDENT_EMAIL` and the other `QA_*_EMAIL` variables). Never sign in as, change, or send mail for the 20 core accounts. Never create an account with, or send mail to, an invented address, a generated address, a `.example` or `@example.*` address, or `@campus-placement.work`. Those addresses bounce. Where a new account is unavoidable, ask the owner for an alias of a real mailbox. Full rules: `domains/testing.md`.

Use the manual-test-case-generator skill: `docs/project-cortex/skills/manual-test-case-generator.md`.
Original: https://qaskills.sh/skills/user_3HPCBVoYLahO4cjKVFw0uGNQxef/manual-test-case-generator

I want complete user documentation and manual QA test cases for this project.

Project path:
campus-placement-multiuser/

Branch:
current working tree

Target:
<PROJECT_OR_MODULE_NAME>

Reference style:
If this repo already has documentation, test-case sheets, CSVs, Excel files, or a previous module's QA artifacts, inspect them first and match their structure/style where sensible.

Work instructions:
1. Read repo instructions first, including AGENTS.md or equivalent.
2. Inspect the actual project code before writing anything.
3. Identify all user-facing modules, routes, pages, forms, actions, APIs, role restrictions, validation rules, state changes, exports, and destructive/admin flows.
4. Use the manual-test-case-generator rules strictly:
   - every test case must trace to behavior visible in the code;
   - include happy path, negative, edge/boundary, permission/security, and regression cases;
   - do not invent behavior;
   - mark unclear behavior as "Assumption" in Notes;
   - never include secrets, real passwords, API keys, tokens, or PII;
   - follow the project email rule at the top of this file;
   - keep Actual Result and Status blank.
5. Create/update a full user/admin guide for the target project/module.
6. Create/update manual QA test cases in both:
   - CSV format under `docs/test-cases/`
   - Excel workbook format if the project already uses one, or if useful for QA handoff.
7. Add a repeatable generator script if the test-case artifact is large or structured.
8. Verify generated files can be opened/read, and verify case counts by module.
9. Preserve unrelated working-tree changes.

Expected deliverables:
- User/admin documentation
- Manual QA test-case CSV
- Manual QA Excel workbook when applicable
- Optional generator script
- Final summary with changed files, total test cases, modules covered, verification done, and assumptions/gaps
