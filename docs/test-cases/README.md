# PlacementHub test cases

Excel/CSV suites for manual and scripted QA.

| File | Purpose |
|------|---------|
| `PlacementHub-Test-Cases.xlsx` | Main suite (313 cases). On 2026-12-11 the 297 generic placeholder rows (`TC-NN-UNIV-01`…`TC-NN-STATE-01` in sheets 02, 03, 04, 07, 08, 09, 10, 12, 13, 20, 21) were removed. 42 concrete manual cases replace the parts that still apply, using on-screen wording; each one's Notes say which generic rows it replaces. They are listed in `qa/data/placementhub_manual_only_ids.json`, and the runners report them as Not Run (`qa/runners/manualOnlyGuard.mjs`), so a page load can no longer mark them Pass. Do not run `scripts/generate_test_cases_xlsx.py`: it rebuilds the workbook and brings the placeholders back |
| `PlacementHub-Test-Cases-Delta-Post-Gen.xlsx` (+ `.csv`) | Delta after last full generation |
| `PlacementHub-Test-Cases-Import-Export.xlsx` | Import / export flows |
| `PlacementHub-Test-Cases-Email-Templates.xlsx` | System / college email templates |
| `PlacementHub-Test-Cases-Workflow-Negative.xlsx` | Drives / internships / offers workflow + negatives |
| `PlacementHub-Test-Cases - Copy.xlsx` | Old backup of the main suite. Local only (gitignored, not on GitHub) |
| `PlacementHub-Manual-Test-Set.xlsx` | Copy of the main suite's manual cases (no own cases). Local only (gitignored, not on GitHub) |

## Regenerate

```bash
# Main / delta (scripts/)
# node/python generators under scripts/ and qa/

npm run qa:import-export-xlsx
npm run qa:email-templates-xlsx
npm run qa:workflow-negative-xlsx
```

Runners write results to `qa/data/`; sheet updaters write Status columns back into these workbooks.

Passwords are never written in a workbook. A case that needs one names a local, gitignored file under `.local/` (for example `.local/dev-notes-password.txt`).
