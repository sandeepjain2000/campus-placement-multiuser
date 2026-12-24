# `src/lib/certificationCatalogue/` — certification catalogue

Starter certification names students can search on My Profile → Certifications. SuperAdmin edits live in `platform_settings.settings.certificationCatalogue`, following the Skill Dictionary pattern.

| File | Role |
|---|---|
| `builtIn.js` | 61 starter entries. Names and issuers checked against provider pages. Descriptions are PlacementHub wording. |
| `rules.js` | Validate entries and apply add / edit / set-active / delete / reset / restore-missing-starters |
| `store.js` | Load through the 30-second platform settings cache; version-checked write |
| `search.js` | Rank active catalogue entries for the student name combobox |

Student search uses only active entries from the live SuperAdmin catalogue. A missing or reset namespace uses the built-in list. Ranking prefers exact, prefix and word-prefix matches over incidental substrings. Saves send `baseVersion` and return 409 if someone else saved first.
