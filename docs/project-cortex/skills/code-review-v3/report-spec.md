# Code review v3 report specification

> **Placement Hub copy, 2026-12-29.** Source: workspace `prompts/PROMPT (Code review final - build report system v3).docx`. Project rules in `AGENTS.md` and `docs/project-cortex/PROJECT_INDEX.md` win over anything below.
>
> Reference for the v3 procedure in [README.md](README.md). The project guards there apply here too.

Modify the existing code-review/report-generation system completely so that the generated code-review report follows the review structure specified below.

IMPORTANT:
* Preserve the existing review engine/scanning logic wherever possible; primarily change the classification, organization, aggregation, and report-generation layer.
* The final review output must be generated in BOTH:

  1. `.json` format
  2. `.html` format
* JSON must be the structured/source-of-truth representation of the review.
* HTML must be a human-readable presentation generated from the same structured review data.
* Both outputs must contain the same underlying findings and statistics.
* Do not make unrelated application changes.

OUT OF SCOPE — ACCESSIBILITY (BINDING):
* Do NOT review, extract, score, or report Accessibility / a11y findings (keyboard, ARIA, screen reader, contrast, focus, semantic-label barriers, FE-ACC-*).
* Do NOT include an Accessibility category, Accessibility section, accessibility sub-score, or Accessibility TOC entry in JSON or HTML.
* Do NOT fold a11y issues into Correctness, Best Practices, or any other category. Omit them entirely.
* Product remediation of accessibility is out of scope for reviews driven by this prompt.

==================================================

1. REQUIRED REVIEW STRUCTURE
   ==================================================

The review must be divided into exactly three primary layers:

1. FRONTEND
2. BACKEND
3. APIs

Each layer has its own fixed categories.

---

## FRONTEND — 11 CATEGORIES

1. Correctness
2. Best Practices
3. Component Design
4. State Management
5. Readability
6. Maintainability
7. Code Smells
8. Performance
9. Error/Loading Handling
10. Testing
11. Security

(Accessibility is intentionally omitted — see OUT OF SCOPE above.)

---

## BACKEND — 15 CATEGORIES

1. Correctness
2. Best Practices
3. Architecture & Design
4. Maintainability
5. Readability
6. Code Smells
7. Error Handling
8. Data & Database
9. Performance
10. Concurrency & Reliability
11. Testing
12. Configuration
13. Observability
14. Security
15. Scalability

---

## APIs — 15 CATEGORIES

1. API Correctness
2. API Design
3. Contract & Schema
4. Validation
5. Error Responses
6. Authentication & Authorization
7. Idempotency & Concurrency
8. Performance
9. Versioning & Compatibility
10. Documentation
11. Testing
12. Reliability
13. Observability
14. Security
15. Best Practices

==================================================
2. CATEGORY MEANINGS
====================

Use the following meanings when classifying findings.

FRONTEND:

Correctness:
Logic errors, incorrect conditions, incorrect props/state usage, and behavior that produces the wrong result.

Best Practices:
Recommended frontend development practices that are not primarily correctness, security, performance, or architecture issues.

Component Design:
Component decomposition, responsibilities, composition, coupling, prop drilling, component size, and reusability.

State Management:
Where state lives, state flow, unnecessary state, derived-state problems, synchronization, and state-related rerender issues.

Readability:
Naming, formatting, confusing expressions, unclear functions, and code that is difficult to understand.

Maintainability:
Duplication, excessive coupling, difficult-to-change structures, complexity, and structural problems that make future changes risky.

Code Smells:
Recognizable code smells and anti-patterns that should be addressed but do not necessarily represent an immediate functional or security defect.

Performance:
Frontend runtime cost, unnecessary rerenders, expensive computations, inefficient rendering, and bundle-related performance concerns.

Error/Loading Handling:
Loading states, empty states, frontend error states, failed requests being surfaced to users, and graceful UI behavior during failures.

Testing:
Missing tests, weak tests, incorrect tests, insufficient coverage, and testing gaps.

Security:
XSS, unsafe HTML injection, client-side secrets, unsafe third-party scripts, and other frontend security vulnerabilities.

BACKEND:

Correctness:
Incorrect business logic, algorithms, conditions, edge cases, and incorrect backend behavior.

Best Practices:
Recommended backend engineering practices that do not fit more specifically into another category.

Architecture & Design:
Module boundaries, layering, service separation, dependency direction, and overall backend structural design.

Maintainability:
Duplication, coupling, excessive complexity, dead code, and structures that make future backend changes difficult.

Readability:
Naming, formatting, function clarity, confusing implementation details, and code that is difficult to understand.

Code Smells:
Recognizable backend code smells and anti-patterns.

Error Handling:
Exceptions, failures, propagation, logging, recovery, and inappropriate error handling.

Data & Database:
Database queries, schema, migrations, transactions, data access, ORM usage, and database-related correctness/efficiency.

Performance:
Latency, throughput, CPU, memory, algorithmic complexity, and inefficient processing within backend requests/processes.

Concurrency & Reliability:
Concurrency problems, race conditions, locking, async behavior, deadlocks, fault tolerance, retries, timeouts, graceful degradation, and resilience concerns.

Testing:
Backend test coverage, test quality, integration tests, unit tests, and missing important test cases.

Configuration:
Environment variables, configuration management, secrets, hardcoded configuration, and deployment-specific settings.

Observability:
Logging, metrics, tracing, diagnostics, monitoring, and troubleshooting capability.

Security:
Authentication, authorization, injection, unsafe deserialization, secret handling, access control, and other backend security vulnerabilities.

Scalability:
Problems that may become significant as traffic, users, data, or workload increases.

APIs:

API Correctness:
Whether an endpoint produces the correct status, response, and business outcome.

API Design:
Resource design, HTTP methods, pagination, filtering, sorting, REST/GraphQL conventions, and API structure.

Contract & Schema:
Whether implementation matches the declared API contract, OpenAPI schema, GraphQL schema, TypeScript/API types, or documented response structure.

Validation:
Runtime input validation, malformed input, edge cases, type validation, and request validation.

Error Responses:
HTTP status codes, error format, safe error messages, and consistency of API error responses.

Authentication & Authorization:
Identity verification, permissions, roles, and endpoint access control.

Idempotency & Concurrency:
Duplicate requests, retries, idempotency, race conditions, and concurrent API operations.

Performance:
API latency, payload size, inefficient endpoint processing, N+1 behavior, and API-level performance concerns.

Versioning & Compatibility:
Breaking changes, backward compatibility, API versioning, and deprecation concerns.

Documentation:
API documentation accuracy, completeness, and consistency with implementation.

Testing:
API unit, integration, contract, edge-case, and endpoint testing.

Reliability:
Timeouts, retries, dependency failures, graceful degradation, and API resilience.

Observability:
Request logging, tracing, metrics, correlation IDs, and API diagnostics.

Security:
Injection, CORS, rate limiting, sensitive response exposure, authentication-related API vulnerabilities, and other API security concerns.

Best Practices:
Recommended API engineering practices that do not fit more specifically into another API category.

==================================================
3. SEVERITY MUST REMAIN SEPARATE FROM CATEGORY
==============================================

Do NOT use severity as a category.

Every finding must independently contain:

* Severity: Critical / High / Medium / Low
* Category
* Layer
* Confidence

For example:

Layer: BACKEND
Category: Security
Severity: High
Confidence: High

A Security finding can therefore be Low, Medium, High, or Critical.

Likewise, a Performance finding can have any appropriate severity.

Do not infer category from severity.

==================================================
4. FINDING FORMAT
=================

Every individual finding should contain:

Finding ID
Layer
Category
Severity
Confidence
File
Line / Location
Title
Description
Evidence
Impact
Recommendation

Example:

---

Finding ID: BE-SEC-001
Layer: BACKEND
Category: Security
Severity: High
Confidence: High
File: server/controllers/studentController.js
Line: 18
Title: SQL Injection in Student Search

Description:
User-controlled search input is directly interpolated into the SQL query.

Evidence:
The query is constructed using the request parameter without parameterization.

Impact:
An attacker may manipulate the SQL statement and access or modify unintended database data.

Recommendation:
Use parameterized SQL queries and pass user-controlled values as query parameters.
----

==================================================
5. DO NOT FORCE FINDINGS INTO CATEGORIES
========================================

A finding must only be reported if there is actual evidence in the codebase.

Do not create artificial findings simply to populate every category.

If a category has no findings, explicitly represent it as:

No findings identified.

Do not convert one finding into multiple duplicate findings merely to populate different categories.

Each issue should have one primary category.

If an issue genuinely affects multiple areas, select the most appropriate primary category and mention secondary impact in the description rather than duplicating the finding.

==================================================
6. CLASSIFICATION RULES
=======================

Use these distinctions carefully:

Correctness:
The code behaves incorrectly.

Readability:
The code is difficult to understand.

Maintainability:
The code is difficult or risky to modify later.

Code Smells:
A recognizable implementation smell or anti-pattern.

Performance:
The code is unnecessarily slow or resource-intensive.

Concurrency:
The problem appears specifically when multiple operations execute simultaneously.

Reliability:
The system fails or behaves poorly when dependencies/errors/failures occur.

Security:
There is a security vulnerability or security-control weakness.

Configuration:
The problem concerns configuration, environment-specific settings, or hardcoded configuration.

For APIs:

Contract & Schema:
The implementation does not match the declared contract.

Validation:
The implementation does not properly validate runtime input.

API Design:
The API's structure or interface design itself is problematic.

Do not confuse these categories.

==================================================
7. REPORT STRUCTURE
===================

Generate BOTH:

1. A structured `.json` review report
2. A human-readable `.html` review report

The JSON must act as the canonical structured representation.

The HTML must be generated from the same review data and must not independently invent, modify, or omit findings.

Both formats must follow the same high-level structure:

==================================================
CODE REVIEW REPORT
==================

1. EXECUTIVE SUMMARY

Make the Executive Summary compact.

Include near the top:

* Project/application reviewed
* Review date
* Files reviewed
* High-level observations
* Overall review scope

Display severity statistics as compact cards immediately after the metadata:

* Total Findings
* Critical
* High
* Medium
* Low

Below the cards, include a Severity by Area table with these rows:

* Frontend
* Backend
* API
* Database
* Total

The severity counts and area distribution must be calculated from the actual findings and must match the detailed findings.

Do NOT generate an arbitrary "overall code quality score" unless the existing system already has a documented scoring methodology.

Do NOT create a separate Severity Summary section later in the report. Severity statistics belong only inside the Executive Summary as described above.

==================================================
2. FRONTEND REVIEW
==================

Include all 11 Frontend categories in the exact order specified above (no Accessibility category).

For each category, include:

* Category name
* Finding count
* Findings

If there are no findings:

No findings identified.

==================================================
3. BACKEND REVIEW
=================

Include all 15 categories in the exact order specified above.

For each category, include:

* Category name
* Finding count
* Findings

If there are no findings:

No findings identified.

==================================================
4. API REVIEW
=============

Include all 15 categories in the exact order specified above.

For each category, include:

* Category name
* Finding count
* Findings

If there are no findings:

No findings identified.

==================================================
5. CROSS-CUTTING FINDINGS
=========================

Use this section only for findings that genuinely span multiple layers and cannot reasonably belong to one primary layer/category.

Do not duplicate ordinary findings here.

If none:

No cross-cutting findings identified.

==================================================
6. FINDINGS SUMMARY
===================

Provide a compact summary containing:

ID | Layer | Category | Severity | Confidence | File | Line | Title

The JSON representation should contain these fields as structured properties.

The HTML representation must display them in both a compact readable summary table and complete detailed finding cards/blocks for every finding.

This section should allow a human reviewer to quickly scan all findings.

==================================================
7. VERIFICATION EVIDENCE
========================

Include:

* Commands executed
* Build results
* Test results
* Static-analysis results
* Any other verification performed
* Failed verification steps
* Important limitations

Do not claim verification that was not actually performed.

If a command was not run, explicitly represent it as:

Not executed.

The JSON should store verification information as structured data.

The HTML must display the same information in a readable format without omitting substantive fields.

==================================================
8. IMPORTANT REPORTING RULES
=============================

1. Do not invent findings.
2. Do not invent file names or line numbers.
3. Do not claim a vulnerability without evidence.
4. Do not duplicate findings across categories unnecessarily.
5. Keep severity separate from category.
6. Keep frontend, backend, and APIs clearly separated — including in Findings-by-File (logical UI vs server vs HTTP routes; never classify only by folders named FrontEnd/backend).
7. Preserve finding IDs across reviews when possible.
8. Include evidence for every finding.
9. Include verification evidence.
10. Never expose secrets, API keys, passwords, tokens, or environment values in the report.
11. Redact sensitive values if they appear in evidence.
12. Do not create an overall score unless the scoring methodology already exists and is explicitly documented.
13. Keep the JSON valid and machine-readable.
14. Keep the HTML readable and suitable for human review.
15. JSON and HTML must represent the same underlying review results.
16. Do not independently generate different findings or counts in the HTML.
17. Empty categories must still be represented.
18. Summary counts must be derived from the detailed findings rather than manually entered.
19. Do not create a separate Severity Summary section; severity statistics must appear only inside the Executive Summary (cards + Severity by Area table).
20. Findings-by-File must be grouped under Frontend, Backend, and APIs using logical file role (see LAYER CLASSIFICATION), not a single flat file list.

==================================================
8A. LAYER CLASSIFICATION (LOGICAL — NOT FOLDER NAMES)
=====================================================

Classify every file into exactly one of: frontend | backend | api.

Do NOT decide the bucket by searching for directories literally named FrontEnd, frontend, backend, or Backend. Many apps (including Next.js under src/) mix UI, server libs, and routes in one tree.

Rules:
* api — HTTP route handlers / transport (e.g. src/app/api/**, Route Handlers exporting GET/POST/…).
* frontend — UI: pages, layouts, React components, UI hooks, product CSS, client-only menu/theme config.
* backend — server domain logic that is not an HTTP route: DB, mail, auth helpers, jobs, storage, most src/lib/** services.

Tie-breakers: app/api or Route Handler → api; primarily renders UI → frontend; server I/O / persistence / jobs → backend; if still unclear, open the file and classify by dominant responsibility.

Findings use that file's layer. Category sections AND Findings-by-File sections must follow the same buckets.

==================================================
9. IMPLEMENTATION REQUIREMENTS
===============================

Before modifying code:

1. Inspect the existing review-generation implementation.

2. Identify where:

   * findings are generated
   * categories are assigned
   * severity is assigned
   * findings are aggregated
   * layer/bucket is assigned (must use logical classification above, not FrontEnd/backend folder names)
   * the final report is generated

3. Identify how the existing report is currently generated.

4. Identify whether JSON output already exists and can be reused.

5. Reuse existing functionality where possible.

6. Modify the classification/reporting layer rather than rewriting the entire review engine unnecessarily.

Then implement the new structure.

JSON should be treated as the canonical review data model.

The HTML report should consume the structured review data and render it rather than maintaining a separate review-data implementation.

==================================================
10. JSON DATA MODEL REQUIREMENTS
================================

The JSON should have a stable top-level structure similar to:

{
"report_metadata": {},
"executive_summary": {
"total_findings": 0,
"critical": 0,
"high": 0,
"medium": 0,
"low": 0,
"severity_by_area": {
"frontend": {},
"backend": {},
"api": {},
"database": {},
"total": {}
}
},
"frontend": {
"categories": []
},
"backend": {
"categories": []
},
"apis": {
"categories": []
},
"cross_cutting_findings": [],
"findings_by_file": {
  "frontend": [{ "file": "", "finding_ids": [], "findings": [] }],
  "backend": [{ "file": "", "finding_ids": [], "findings": [] }],
  "apis": [{ "file": "", "finding_ids": [], "findings": [] }]
},
"findings_summary": [],
"verification_evidence": {}
}

Do not blindly copy this example if the existing implementation has a better compatible structure.

The important requirement is that:

* all three layers exist
* categories are represented explicitly
* findings are structured objects
* severity is separate from category
* summary data is derived from findings
* severity statistics live inside executive_summary (cards + severity_by_area), not as a separate top-level section
* findings_by_file groups every finding under frontend | backend | apis by the file's logical layer (UI vs server vs HTTP routes), with one entry per file that has findings; do not emit a flat-only by-file list
* verification is structured

Every finding must contain the required fields defined in Section 4.


==================================================
14D. COMPLETE HTML RENDERING REQUIREMENT
==========================================

The HTML report must be a COMPLETE visual rendering of the canonical JSON
review data. It must not be a summary-only version of the JSON.

The JSON may contain detailed finding information. None of that information
may be silently omitted from the HTML.

For EVERY finding, the HTML must render a complete detailed finding card or
equivalent detailed block containing ALL of these fields:

1. Finding ID
2. Layer
3. Category
4. Severity
5. Confidence
6. File
7. Line / Location
8. Title
9. Description
10. Evidence
11. Impact
12. Recommendation

The detailed finding presentation must be visually similar to the reference
report and must use a consistent structure for every repository.

Each detailed finding block must visibly separate the following information:

- Finding identity and title
- Severity badge only (do not show status or tracking badges at the top of the card)
- Category and layer
- File and line/location
- Description
- Evidence
- Impact
- Recommendation

Evidence must be displayed in a readable, clearly separated evidence area.
Code or multiline evidence must preserve line breaks and use safe HTML escaping.
Do NOT use a dark theme for code / line-of-code evidence blocks; use a light, readable background for code snippets.
Do not truncate, hide, collapse, or omit evidence, impact, recommendation, or
description unless the user explicitly requested a compact report.

The HTML must contain BOTH:

A. FINDINGS SUMMARY TABLE
--------------------------------
A compact table for quick scanning with these columns:

ID | Layer | Category | Severity | Confidence | File | Line/Location | Title

B. DETAILED FINDING SECTIONS
--------------------------------
Complete finding cards/blocks for every finding, containing all required fields
listed above.

The summary table does not replace the detailed finding sections.

The HTML must also fully render all report-level JSON sections, including:

- Report metadata
- Executive summary (including severity cards: Total Findings, Critical, High, Medium, Low, and the Severity by Area table: Frontend, Backend, API, Database, Total)
- Overall review score and score calculation inputs, if present
- Frontend layer and all 11 categories (do NOT include Accessibility)
- Backend layer and all 15 categories
- APIs layer and all 15 categories
- Cross-cutting findings
- Findings by File, subdivided into Frontend files, Backend files, and API files (logical classification; not folder-name matching)
- Findings summary
- Verification evidence
- Limitations and assumptions, if present

Do NOT render a separate Severity Summary section. Severity statistics appear only inside the Executive Summary.
Do NOT render a dedicated Accessibility section, accessibility sub-score, or Accessibility TOC entry.

For every category, display:
- Category name
- Category number/order
- Finding count
- All findings assigned to that category
- "No findings identified." when the category has no findings

The HTML must not display only categories that contain findings.
All required categories must remain visible in the exact required order.

The HTML must not omit findings merely because they are:
- Low severity
- Low confidence
- Global findings
- Testing findings
- Configuration findings
- Reliability findings
- Empty-category metadata

Accessibility / a11y findings must not appear at all (out of scope), not merely be demoted or renamed.

If a JSON field is intentionally machine-readable and is not suitable for direct
visual display, show an equivalent human-readable representation or explicitly
document why it is excluded. Do not silently omit substantive review information.

==================================================
14E. REFERENCE REPORT PRESENTATION MUST BE REUSED
==================================================

Use the first/reference report as the fixed presentation model.

The reference presentation includes:

- A clear CODE REVIEW REPORT header
- Report metadata near the header
- Compact Executive Summary with severity statistics cards (Total Findings, Critical, High, Medium, Low)
- Severity by Area table (Frontend, Backend, API, Database, Total) directly below the cards
- Fixed Frontend, Backend, and APIs sections
- Category blocks in the exact prescribed order (Frontend has 11 categories; no Accessibility)
- A visible finding count for every category
- Detailed finding cards inside category blocks
- Severity badge only at the top of each finding card (do not show status or tracking badges)
- A location row
- Separate Description, Evidence, Impact, and Recommendation areas
- Light, readable background for code / line-of-code evidence (do not use a dark theme for code blocks)
- A compact Findings Summary table
- Verification 
- A consistent professional visual theme and spacing system

The exact finding data may differ between repositories, but the presentation model
must not change.

Do not replace the reference-style detailed category/finding-card layout with only:
- a flat findings table
- a short list of titles
- a dashboard of counts
- a repository-specific report format
- a different dark theme for code evidence
- a different section order
- a separate Severity Summary section outside the Executive Summary

If an existing repository report generator produces a different format, modify it
or bypass its presentation layer so that the required reference presentation is
used. Reuse the existing scanning/review engine where possible, but the final
HTML presentation must follow this contract.

==================================================
14F. JSON-TO-HTML COMPLETENESS VALIDATION
=========================================

Before declaring the task complete, programmatically or systematically verify:

1. Every finding ID in JSON appears in HTML.
2. Every finding appears exactly once in the detailed finding sections.
3. Every finding's layer, category, severity, confidence, file, location, title,
   description, evidence, impact, and recommendation appear in HTML.
4. The compact summary table contains the same finding IDs as JSON.
5. Every required category appears in HTML in the prescribed order (Frontend 11 categories; no Accessibility section or category).
6. Category counts match the findings rendered beneath each category.
7. Executive-summary totals match JSON.
8. Severity cards (Total Findings, Critical, High, Medium, Low) and Severity by Area table match JSON.
9. Layer totals match JSON.
10. The overall score shown in HTML matches JSON exactly, if a score is defined.
11. Verification evidence in HTML matches JSON.
12. No JSON finding or substantive report section is silently omitted.
13. No HTML-only finding, count, score, or claim was invented.
14. HTML rendering does not downgrade detailed findings into summary-only rows.
15. There is no separate Severity Summary section outside the Executive Summary.
16. Finding cards show only the severity badge (no status or tracking badges at the top).
17. Code evidence uses a light readable background (not a dark theme).

If any check fails, the implementation is incomplete and must be corrected before
the final report is delivered.

==================================================

==================================================
13. HTML REPORT REQUIREMENTS
============================

The HTML report must be generated from the structured JSON review data.

It should be a professional, readable code-review report.

Include:

* Executive summary (with compact severity cards: Total Findings, Critical, High, Medium, Low, and Severity by Area table: Frontend, Backend, API, Database, Total)
* Frontend section (all 11 categories; no Accessibility)
* Backend section
* API section
* Cross-cutting findings
* Findings by File (Frontend files / Backend files / API files — logical UI vs server vs routes)
* Findings summary
* Verification evidence

Do NOT include a separate Severity Summary section.

For each finding, clearly display:

* Finding ID
* Layer
* Category
* Severity
* Confidence
* File
* Line / Location
* Title
* Description
* Evidence
* Impact
* Recommendation

At the top of each finding card, show only the severity badge. Do not show status or tracking badges.

Use clear visual distinction for severity levels, but do not change the underlying severity values.

Code / line-of-code evidence must use a light, readable background. Do not use a dark theme for code blocks.

The HTML must remain usable without JavaScript if practical.

Do not introduce unnecessary frontend frameworks or unrelated dependencies merely to render the report.

==================================================
14. VALIDATION REQUIREMENTS
===========================

After implementation:

1. Run the project's available tests/builds/validation.

2. Generate a real sample review from the existing test project/data.

3. Generate both:

   * JSON report
   * HTML report

4. Validate that the JSON is syntactically valid.

5. Validate that the HTML is structurally valid/readable.

6. Verify that:

   * all three layers appear
   * all required frontend categories appear (11 categories; Accessibility absent by design)
   * no Accessibility category, section, sub-score, or FE-ACC-* findings appear
   * all required backend categories appear
   * all required API categories appear
   * categories are in the correct order
   * findings have layer/category/severity/confidence
   * every finding contains all required fields
   * empty categories are represented correctly
   * summary counts match the detailed findings
   * severity cards and Severity by Area table match the actual findings
   * layer totals match the actual findings
   * there is no separate Severity Summary section
   * finding cards show only the severity badge
   * code evidence does not use a dark theme
   * no secrets are exposed
   * JSON and HTML contain the same underlying findings
   * HTML is generated from the structured review data
   * no duplicate findings were introduced by report generation

7. Automatically perform the code review workflow defined in AGENTS.md.

8. Review the implementation changes themselves after completing the task.

9. Do not make unrelated fixes unless required for the implementation or explicitly requested.

==================================================
15. IMPORTANT GOAL
==================

The goal is NOT merely to rename category labels in the existing output.

The system must actually classify findings according to the new:

FRONTEND
11 categories (Accessibility excluded)

BACKEND
15 categories

APIs
15 categories

taxonomy and generate a structured JSON representation plus a human-readable HTML representation.

The classification must be evidence-based.

The JSON must be the canonical source of review data.

The HTML must be a presentation of that same data.

==================================================
16. FINAL OUTPUT FROM THE AGENT
===============================

At the end, show:

* files changed
* what was changed
* generated JSON report path
* generated HTML report path
* verification commands/results
* validation results
* review findings for the implementation
* any limitations or assumptions

IMPORTANT:
- Provide BOTH generated files as downloadable artifacts/output so they can be opened and downloaded directly after the task completes.
- Do not provide only the file paths; ensure the actual generated files are available as downloadable outputs.

Do not claim that something was verified unless it was actually executed and verified.


==================================================
FINAL NON-NEGOTIABLE REQUIREMENT
================================

The final HTML must preserve the detail of the JSON.

A detailed JSON plus a shortened HTML is an invalid result.
The HTML must be a complete, human-readable rendering of the same review data,
using the fixed reference-report presentation with detailed category sections
and detailed finding cards.

The report is complete only when:
- the JSON is valid,
- the HTML is valid,
- both contain the same findings,
- every finding's substantive fields are visible in HTML,
- all required categories and sections are present,
- the score and all statistics match,
- and both files physically exist as final downloadable artifacts.
