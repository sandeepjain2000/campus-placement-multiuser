# `src/content/` — in-app copy and catalogs

Static data rendered by pages. No database access.

| File | What | Used by |
|---|---|---|
| `helpDocumentation.js` | `HELP_SECTIONS`: help documentation shown at `/dashboard/help` and public `/help` (icons added in the view) | `components/help/HelpDocumentationView.jsx`, `HelpDiagram.jsx`, `DocumentationHelpWidget.jsx`, `lib/helpKnowledgeBuild.js` (Help Chat corpus) |
| `developerNotes.js` | Developer page QA runbook (Guided Runner + demo tools). Keep in sync with `qa/docs/guided-runner-quickstart.md` | `/developer` (`components/developer/DeveloperPage.jsx`) |
| `formFieldRegistry.js` | Master index of screens, form fields, defaults and validation messages | `/developer/form-field-registry`, `scripts/scan-validation-alignment.mjs` |
| `useCaseCatalog.js` | Use-case catalog: roles, UC ids, runner slugs, playbooks | `/developer/use-cases-*` pages, QA runners |

Long-form help also lives as markdown in `docs/help/` (role folders), which feeds the Help Chat corpus.

## Rules

- **Help Chat corpus (PH-OPS-03):** `npm run qa:sync-help-knowledge` leaves `docs/help` markdown unchanged unless `--export-markdown` is passed. The corpus is `helpDocumentation.js` (`lib/helpKnowledgeBuild.js`) plus the `docs/help/` markdown (`lib/helpKnowledgeExport.js`, which skips the developer/QA and schema folders), stored in `documentation_help_chunks`. `developerNotes.js` is deliberately excluded (PH-SEC-03: Help Chat answers anyone, even on the login page, so developer-only text must not reach it).
- Adding or changing a form field or validation message ⇒ update `formFieldRegistry.js`.
- No vendor names (e.g. the email provider) in any text here; it is all screen text.
- `/developer` is behind the team password; still keep secrets and real credentials out of these files.
