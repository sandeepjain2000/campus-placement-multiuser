# Certifications Entry — technical design and implementation plan

| | |
|---|---|
| Feature | Certifications Entry (Priority P1) |
| App | `campus-placement-multiuser` (Placement Hub) |
| Status | **Implemented 2026-12-24.** Migration 125 applied to the shared database. Deployed to Vercel. Not on AWS. |
| Date | 2026-12-23 plan; implemented 2026-12-24 |
| Mode | Phased plan |

This is the single technical design and implementation plan for Certifications Entry. It records the approved direction and the concrete design.

## 1. Approved decisions

These decisions stay in force:

1. A dedicated **Certifications** tab inside My Profile, following the existing profile editing conventions.
2. Student entries live in a dedicated `student_certifications` table.
3. The certification description catalogue reuses the SuperAdmin Skill Dictionary management pattern.
4. The approved fields are Certification name, Issuing organisation, Issue month, Expiry month, Credential ID, Credential URL and Description. The description editor is plain text. Alumni have the same access as students. College and employer views are read-only.
5. Certificate file uploads stay under **Documents**. Linking an uploaded file to a certification entry is deferred.
6. Avoid duplicate menu navigation. **Completion Certificate (Future)** stays.
7. Certification data and catalogue information load only when needed.
8. Existing profile verification behaviour is preserved. A student-entered certification is not described as independently verified.
9. No runtime AI.
10. No new npm dependencies.

## 2. Confirmed current behaviour

- My Profile is `src/app/dashboard/student/profile/page.js`. `PROFILE_TABS` lists Academics, Contact, Skills, Projects, Internships, Other work, Activities, Preferences, Links and About.
- Each section is edited with **Edit Section**, **Save section** and **Cancel**.
- `handleSave` sends `pickStudentProfileSection(profilePutBody(profile), editingTab)` to `PUT /api/student/profile`.
- `pickStudentProfileSection` in `src/lib/studentProfileSaveSections.js` returns every save field when the section is unknown.
- `PUT /api/student/profile` calls `clearStudentCollegeProfileVerification`.
- Certificate files are `student_documents` rows with `document_type = 'certificate'`.
- The Skill Dictionary is stored in `platform_settings.settings.skillDictionary`.
- **Certificates (Future)** is a disabled student menu item.

## 3. Database

### 3.1 Student certifications table

**Decision.** Add `student_certifications`.

**Why not `aux_profile`.** Internships are stored in `aux_profile`. `POST /api/college/students` can replace `aux_profile` when an existing student is re-added. A separate table is not touched by that write.

**Why not extend `student_projects`.** Different fields and a different meaning.

**Why not a new catalogue table.** The approved pattern is the Skill Dictionary, which stores SuperAdmin edits in `platform_settings`.

### 3.2 Migration

File: `db/migrations/125_student_certifications.sql`.

```sql
-- Certifications Entry.
-- Additive table. Apply before the code that reads it.
-- Re-running is safe. No backfill.

CREATE TABLE IF NOT EXISTS student_certifications (
    id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id         UUID NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
    name               VARCHAR(200) NOT NULL,
    issuer             VARCHAR(200),
    issue_month        DATE,
    expiry_month       DATE,
    credential_id      VARCHAR(100),
    credential_url     VARCHAR(500),
    description        TEXT,
    catalogue_entry_id VARCHAR(80),
    sort_order         INTEGER NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT student_certifications_name_present
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
    CONSTRAINT student_certifications_description_len
        CHECK (description IS NULL OR char_length(description) <= 2000),
    CONSTRAINT student_certifications_issue_month_start
        CHECK (issue_month IS NULL OR issue_month = date_trunc('month', issue_month)::date),
    CONSTRAINT student_certifications_expiry_month_start
        CHECK (expiry_month IS NULL OR expiry_month = date_trunc('month', expiry_month)::date),
    CONSTRAINT student_certifications_expiry_after_issue
        CHECK (issue_month IS NULL OR expiry_month IS NULL OR expiry_month >= issue_month),
    CONSTRAINT student_certifications_url_scheme
        CHECK (credential_url IS NULL OR credential_url ~* '^https?://'),
    CONSTRAINT student_certifications_sort_order
        CHECK (sort_order >= 0)
);

CREATE INDEX IF NOT EXISTS idx_student_certifications_student_order
    ON student_certifications (student_id, sort_order);
```

| Column | Type | Constraint | API field |
|---|---|---|---|
| `id` | `UUID` | Primary key | `id` |
| `student_id` | `UUID` | `NOT NULL`, FK `student_profiles(id)` `ON DELETE CASCADE` | — |
| `name` | `VARCHAR(200)` | `NOT NULL`, non-blank | `name` |
| `issuer` | `VARCHAR(200)` | nullable | `issuer` |
| `issue_month` | `DATE` | nullable, first of month | `issueMonth` `YYYY-MM` |
| `expiry_month` | `DATE` | nullable, first of month, ≥ issue month | `expiryMonth` `YYYY-MM` |
| `credential_id` | `VARCHAR(100)` | nullable | `credentialId` |
| `credential_url` | `VARCHAR(500)` | nullable, http/https | `credentialUrl` |
| `description` | `TEXT` | nullable, ≤ 2000 characters | `description` |
| `catalogue_entry_id` | `VARCHAR(80)` | nullable | `catalogueEntryId` |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0`, ≥ 0 | position in the array |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | — |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | — |

**Index.** `idx_student_certifications_student_order (student_id, sort_order)`.

**No unique constraint on name.** A student may record the same certification more than once.

**No `tenant_id`.** Tenant is `student_profiles.tenant_id`.

**No certificate-file column.**

**Migration order.** Apply 125 before deploying the code. The code tolerates a missing table.

**`db/schema.sql`.** Leave it unchanged. `db/migrations/README.md` says later tables are defined by migrations.

**npm.** `"db:migrate:125": "node scripts/db_exec_sql_file.js db/migrations/125_student_certifications.sql"`.

**Rollback.** A normal application rollback removes the new code and **leaves `student_certifications` in place** so saved student certifications are preserved. Do not `DROP TABLE` during a normal application rollback. Dropping the table is a separate, owner-approved data removal, not part of rolling the app back.

### 3.3 Catalogue namespace

`platform_settings.settings.certificationCatalogue`:

```json
{
  "schema": 1,
  "version": 1,
  "updatedAt": "2026-12-23T00:00:00.000Z",
  "updatedBy": "<super admin user id>",
  "entries": [
    {
      "id": "aws-cloud-practitioner",
      "name": "AWS Certified Cloud Practitioner",
      "issuer": "Amazon Web Services",
      "category": "cloud",
      "aliases": ["AWS CCP"],
      "description": "Foundational certification on cloud concepts and AWS services.",
      "active": true
    }
  ]
}
```

If the namespace is absent or `reset: true`, use the built-in list.

## 4. APIs

### 4.1 Student certifications — `GET /api/student/certifications`

**File.** `src/app/api/student/certifications/route.js`

**Authentication and authorisation.**
- `getServerSession(authOptions)`.
- If there is no session or `session.user.role !== 'student'`: `401 { "error": "Unauthorized" }`.
- Resolve the profile with `getOrCreateStudentProfileId`.
- If the profile is archived (`isStudentProfileArchived`): `403 { "error": "Your student account has been archived. Contact your placement office if this is a mistake." }`.
- The student id is never taken from the request.

**Query.**

```sql
SELECT id,
       name,
       issuer,
       to_char(issue_month, 'YYYY-MM') AS issue_month,
       to_char(expiry_month, 'YYYY-MM') AS expiry_month,
       credential_id,
       credential_url,
       description,
       catalogue_entry_id,
       sort_order,
       updated_at
FROM student_certifications
WHERE student_id = $1::uuid
ORDER BY sort_order ASC, created_at ASC
```

**200**

```json
{
  "available": true,
  "revision": "2:2026-12-23T10:00:00.000Z",
  "certifications": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "AWS Certified Cloud Practitioner",
      "issuer": "Amazon Web Services",
      "issueMonth": "2025-04",
      "expiryMonth": "2028-04",
      "credentialId": "AWS-123",
      "credentialUrl": "https://aws.amazon.com/verification/example",
      "description": "Foundational cloud certification covering AWS services, pricing and shared responsibility.",
      "catalogueEntryId": "aws-cloud-practitioner"
    }
  ]
}
```

**Missing table.** `200 { "available": false, "revision": "empty", "certifications": [] }`.

### 4.2 Student certifications — `PUT /api/student/certifications`

**Request**

```json
{
  "revision": "2:2026-12-23T10:00:00.000Z",
  "certifications": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "AWS Certified Cloud Practitioner",
      "issuer": "Amazon Web Services",
      "issueMonth": "2025-04",
      "expiryMonth": "",
      "credentialId": "",
      "credentialUrl": "",
      "description": "",
      "catalogueEntryId": "aws-cloud-practitioner"
    }
  ]
}
```

**Validation**

| Input | Rule |
|---|---|
| body | JSON object |
| `revision` | string, required |
| `certifications` | array of at most 20 objects |
| `id` | optional UUID belonging to this student |
| `name` | required, trimmed, 1–200 |
| `issuer` | optional, trimmed, ≤ 200 |
| `issueMonth` | empty or `YYYY-MM` |
| `expiryMonth` | empty or `YYYY-MM` |
| `credentialId` | optional ≤ 100 |
| `credentialUrl` | optional http(s) ≤ 500 |
| `description` | optional plain text ≤ 2000 |
| `catalogueEntryId` | optional slug |

**Transaction**
1. Lock the student profile row.
2. Compare revision.
3. Delete removed rows.
4. Update existing rows.
5. Insert new rows.
6. Clear college profile verification.

### 4.3 `GET /api/student/certification-catalogue`

Student session. Returns active catalogue entries.

```json
{
  "version": 0,
  "source": "built-in",
  "categories": [{ "id": "cloud", "label": "Cloud", "group": "technical" }],
  "entries": [
    {
      "id": "aws-cloud-practitioner",
      "name": "AWS Certified Cloud Practitioner",
      "issuer": "Amazon Web Services",
      "category": "cloud",
      "aliases": ["AWS CCP"],
      "description": "Foundational certification on cloud concepts and AWS services."
    }
  ]
}
```

### 4.4 College read — `GET /api/college/students/[id]/certifications`

`assertCollegeStaff` + `resolveCollegeStaffTenantFromSession` + tenant-scoped student lookup.

### 4.5 Employer read — `GET /api/employer/applications/student-certifications?studentId=`

Employer session + `canEmployerAccessStudent`.

### 4.6 SuperAdmin catalogue — `/api/admin/settings/certification-catalogue`

`requireSuperAdmin`. Refuse impersonation.

**POST** `{ op: "add" | "edit" | "set-active" | "delete" | "reset" | "restore-missing-starters", baseVersion, id?, entry? }`

**Admin GET 200**

```json
{
  "source": "built-in",
  "version": 0,
  "updatedAt": null,
  "updatedBy": null,
  "categories": [{ "id": "cloud", "label": "Cloud", "group": "technical" }],
  "entries": [],
  "counts": { "entries": 29, "active": 29, "inactive": 0 },
  "limits": { "entries": 300 }
}
```

**Admin POST 200** returns the same view plus `success` and `summary`.

**College GET 200** and **Employer GET 200** return `{ available, certifications }` with the same certification object as the student GET. They do not accept writes.

## 5. Student interface

### 5.1 Where it lives

Add a **Certifications** tab to `PROFILE_TABS` after Internships.

Render `StudentCertificationsSection` only when `activeTab === 'certifications'`.

### 5.2 Editing

Reuse **Edit Section**, **Save section** and **Cancel**.

`handleSave` must call the certifications save when `editingTab === 'certifications'`, because an unknown section currently sends every profile save field.

### 5.3 Fields

| Field | Control | Required |
|---|---|---|
| Certification name | Input | yes |
| Issuing organisation | Input | no |
| Issue month | Input type="month" | no |
| Expiry month | Input type="month" | no |
| Credential ID | Input | no |
| Credential URL | Input type="url" | no |
| Description | Textarea | no |

### 5.4 Interactions

- Open tab → load own certifications.
- Edit Section → enable editing and load catalogue.
- Add certification → blank row.
- Search catalogue → select an entry.
- Remove certification → drop from draft.
- Save section → PUT.
- Cancel → restore saved list.

### 5.5 Visibility

College and employer: read-only.
Alumni: same as student.

**Student copy.** "Certifications you add here are entered by you. They are not independently verified."

**Documents note.** "Certificate files stay under Documents."

**Empty state.** "No certifications added yet."

**Loading.** Skeleton while the tab's request is in flight.

**Unavailable.** If `available` is false, show an Alert and hide Edit Section for this tab.

**Catalogue search.** An input labelled **Search certifications**. Results appear under the input. Choosing a result fills the current draft row.

**Custom entry.** The student may type a name that is not in the catalogue.

**Plain text.** Description is a textarea. Stored text is rendered as text.

## 6. SuperAdmin interface

New **Certification catalogue** tab on Platform Settings.

| Action | Control |
|---|---|
| Create | **Add certification** opens a Dialog |
| Edit | Row **Edit** opens the same Dialog |
| Categorise | Category select on the Dialog |
| Hide | **Deactivate** |
| Show | **Activate** |
| Delete | **Delete** with confirmation |
| Reset | **Reset to built-in catalogue** |
| Restore | **Restore missing starter entries** |

**UI.** Card shell, Table of catalogue entries, Dialog for create and edit. AdminCN components.

**Fields.** Name, issuing organisation, category, aliases, description, active.

**Categories.** Fixed list. SuperAdmin chooses a category; they do not create categories.

**Audit.** Each successful catalogue change writes one audit row with `writeAuditLog`.

**Concurrency.** `baseVersion` must match the stored version.

## 7. Catalogue

### 7.1 Storage and sourcing

The built-in list is a JavaScript module. SuperAdmin changes are stored in `platform_settings.settings.certificationCatalogue`.

Descriptions are original PlacementHub text. Certification names are public credential names.

### 7.2 Initial catalogue

| Id | Name | Issuer | Category | Description |
|---|---|---|---|---|
| `aws-cloud-practitioner` | AWS Certified Cloud Practitioner | Amazon Web Services | Cloud | Foundational certification on cloud concepts, AWS services, billing and shared responsibility. |
| `aws-solutions-architect-associate` | AWS Certified Solutions Architect – Associate | Amazon Web Services | Cloud | Associate-level certification for designing secure, resilient and cost-aware solutions on AWS. |
| `aws-developer-associate` | AWS Certified Developer – Associate | Amazon Web Services | Cloud | Associate-level certification for developing, deploying and debugging AWS applications. |
| `aws-ai-practitioner` | AWS Certified AI Practitioner | Amazon Web Services | Cloud | Foundational certification on AI and machine learning concepts and AWS AI services. |
| `azure-fundamentals` | Microsoft Certified: Azure Fundamentals | Microsoft | Cloud | Foundational certification on cloud concepts, Azure services and governance. |
| `azure-administrator` | Microsoft Certified: Azure Administrator Associate | Microsoft | Cloud | Associate-level certification for administering Azure subscriptions and resources. |
| `azure-ai-fundamentals` | Microsoft Certified: Azure AI Fundamentals | Microsoft | Cloud | Foundational certification on AI concepts and Azure AI services. |
| `google-cloud-digital-leader` | Google Cloud Digital Leader | Google Cloud | Cloud | Foundational certification on Google Cloud products and digital transformation. |
| `google-associate-cloud-engineer` | Associate Cloud Engineer | Google Cloud | Cloud | Associate-level certification for deploying and operating Google Cloud workloads. |
| `cka` | Certified Kubernetes Administrator (CKA) | The Linux Foundation | Cloud | Hands-on certification for administering Kubernetes clusters. |
| `google-data-analytics` | Google Data Analytics Professional Certificate | Google | Data and analytics | Entry-level certificate on preparing, analysing and presenting data. |
| `power-bi` | Microsoft Certified: Power BI Data Analyst Associate | Microsoft | Data and analytics | Associate-level certification for modelling data and building Power BI reports. |
| `tableau` | Tableau Desktop Specialist | Salesforce | Data and analytics | Entry-level certification for building and sharing Tableau workbooks. |
| `ibm-data-science` | IBM Data Science Professional Certificate | IBM | Data and analytics | Certificate on data science methods and Python. |
| `comptia-data-plus` | CompTIA Data+ | CompTIA | Data and analytics | Vendor-neutral certification for data analysis and reporting. |
| `oracle-sql` | Oracle Database SQL Certified Associate | Oracle | Data and analytics | Certification for writing SQL queries. |
| `azure-data-fundamentals` | Microsoft Certified: Azure Data Fundamentals | Microsoft | Data and analytics | Foundational certification on core data concepts and Azure data services. |
| `oracle-java` | Oracle Certified Professional: Java SE | Oracle | Software development | Professional certification for Java programming. |
| `meta-frontend` | Meta Front-End Developer Professional Certificate | Meta | Software development | Certificate on front-end web development. |
| `meta-backend` | Meta Back-End Developer Professional Certificate | Meta | Software development | Certificate on back-end web development. |
| `pcap` | PCAP – Certified Associate in Python Programming | Python Institute | Software development | Associate-level Python programming certification. |
| `power-platform` | Microsoft Certified: Power Platform Fundamentals | Microsoft | Software development | Foundational certification on Power Platform. |
| `security-plus` | CompTIA Security+ | CompTIA | Cybersecurity | Vendor-neutral cybersecurity certification. |
| `isc2-cc` | Certified in Cybersecurity (CC) | ISC2 | Cybersecurity | Entry-level cybersecurity certification. |
| `cissp` | Certified Information Systems Security Professional (CISSP) | ISC2 | Cybersecurity | Professional cybersecurity certification. |
| `ceh` | Certified Ethical Hacker (CEH) | EC-Council | Cybersecurity | Certification on ethical hacking. |
| `cysa` | CompTIA CySA+ | CompTIA | Cybersecurity | Vendor-neutral cybersecurity analyst certification. |
| `ccna` | Cisco Certified Network Associate (CCNA) | Cisco | Networking and infrastructure | Associate-level networking certification. |
| `network-plus` | CompTIA Network+ | CompTIA | Networking and infrastructure | Vendor-neutral networking certification. |
| `a-plus` | CompTIA A+ | CompTIA | Networking and infrastructure | Vendor-neutral IT support certification. |
| `rhcsa` | Red Hat Certified System Administrator (RHCSA) | Red Hat | Networking and infrastructure | Linux administration certification. |
| `google-it-support` | Google IT Support Professional Certificate | Google | Networking and infrastructure | Certificate on IT support. |
| `autocad` | Autodesk Certified User: AutoCAD | Autodesk | Core engineering | Credential for AutoCAD drafting. |
| `cswa` | Certified SOLIDWORKS Associate (CSWA) | Dassault Systèmes | Core engineering | Associate-level SOLIDWORKS credential. |
| `nptel` | NPTEL Certification | NPTEL | Core engineering | Certificate for completing an NPTEL course. |
| `tally` | TallyPrime Certified Professional | Tally Solutions | Finance and accounting | Credential for TallyPrime accounting. |
| `ca` | Chartered Accountant | Institute of Chartered Accountants of India | Finance and accounting | Chartered accountancy qualification. |
| `cma` | Cost and Management Accountant | Institute of Cost Accountants of India | Finance and accounting | Cost and management accounting qualification. |
| `cs` | Company Secretary | Institute of Company Secretaries of India | Finance and accounting | Company secretarial qualification. |
| `acca` | ACCA | ACCA | Finance and accounting | Professional accountancy qualification. |
| `cfa` | CFA Program | CFA Institute | Finance and accounting | Investment qualification. |
| `pmp` | Project Management Professional (PMP) | Project Management Institute | Management and project management | Project management credential. |
| `capm` | Certified Associate in Project Management (CAPM) | Project Management Institute | Management and project management | Entry-level project management credential. |
| `csm` | Certified ScrumMaster (CSM) | Scrum Alliance | Management and project management | ScrumMaster credential. |
| `google-pm` | Google Project Management Professional Certificate | Google | Management and project management | Project management certificate. |
| `six-sigma` | Lean Six Sigma Green Belt | American Society for Quality | Operations and quality | Process improvement credential. |
| `itil` | ITIL 4 Foundation | PeopleCert | Operations and quality | IT service management credential. |
| `google-digital-marketing` | Google Digital Marketing & E-commerce Certificate | Google | Marketing and sales | Digital marketing certificate. |
| `hubspot-marketing` | Inbound Marketing Certification | HubSpot Academy | Marketing and sales | Inbound marketing credential. |
| `google-analytics` | Google Analytics Certification | Google | Marketing and sales | Analytics credential. |
| `shrm-cp` | SHRM Certified Professional (SHRM-CP) | SHRM | Human resources | Human resources credential. |
| `ielts` | IELTS | British Council, IDP IELTS and Cambridge | Communication and languages | English language test. |
| `toefl` | TOEFL iBT | ETS | Communication and languages | English language test. |
| `delf` | DELF | France Éducation international | Communication and languages | French language diploma. |
| `goethe` | Goethe-Zertifikat | Goethe-Institut | Communication and languages | German language certificate. |
| `jlpt` | Japanese-Language Proficiency Test (JLPT) | Japan Educational Exchanges and Services | Communication and languages | Japanese language proficiency test. |
| `google-ux` | Google UX Design Professional Certificate | Google | Design | User experience design certificate. |
| `adobe-photoshop` | Adobe Certified Professional in Visual Design Using Adobe Photoshop | Adobe | Design | Photoshop credential. |
| `salesforce-admin` | Salesforce Certified Administrator | Salesforce | Business and entrepreneurship | Salesforce administration credential. |
| `excel` | Microsoft Office Specialist: Excel Associate | Microsoft | Business and entrepreneurship | Excel credential. |
| `google-business-intelligence` | Google Business Intelligence Professional Certificate | Google | Business and entrepreneurship | Business intelligence certificate. |

### 7.3 Future maintenance

SuperAdmin maintains the catalogue. Later code releases can add built-in starter entries. If a stored catalogue exists, SuperAdmin can restore missing starter entries.

## 8. Existing functionality

| File | What exists | Change |
|---|---|---|
| `src/app/dashboard/student/profile/page.js` | Profile tabs | Add Certifications tab |
| `src/lib/studentProfileSaveSections.js` | Section save keys | Do not route certifications through profile PUT |
| `src/config/dashboardMenu.js` | Student menu | Remove Certificates (Future) |
| `src/app/dashboard/admin/settings/page.js` | Settings tabs | Add Certification catalogue tab |
| `src/app/api/admin/settings/route.js` | General settings | Omit `certificationCatalogue` |
| `src/app/dashboard/college/students/StudentProfileView.jsx` | College student profile | Read-only section |
| `src/components/employer/EmployerStudentProfileModal.jsx` | Employer student profile | Read-only tab |
| `src/lib/userDataExport/buildPayload.js` | Data export | Include certifications |

## 9. Navigation

**Certificates (Future)** (`id: 'future-certificates'`) is a disabled placeholder in Profile & Documents. It has no page. Remove it.

**Completion Certificate (Future)** (`id: 'future-completion-certificate'`) stays.

## 10. Performance

| Surface | When data loads |
|---|---|
| Student My Profile | Certifications load when the Certifications tab is opened. Catalogue loads when editing starts. |
| College student profile | Certifications load when the Certifications section is shown. |
| Employer student profile | Certifications load when the Certifications tab is opened. |
| SuperAdmin settings | Catalogue loads when the Certification catalogue tab is opened. |

**Server cache.** Catalogue uses `getPlatformSettings` 30-second cache.

**Expected impact.** No extra query on the existing profile GET.

## 11. Compatibility

Additive migration. Existing students have no certifications.

**Tenant isolation.** Student APIs use the session student. College APIs use the college tenant. Employer APIs use `canEmployerAccessStudent`.

**Existing student data.** Unchanged.

**Deployment order.**
1. Apply migration 125.
2. Deploy the application.
3. Confirm the Certifications tab.

**Old code after migration.** Old code ignores the new table.

**New code before migration.** New code treats a missing table as unavailable.

## 12. Implementation tasks

### Task 1 — Migration 125

**Files.** `db/migrations/125_student_certifications.sql`, `package.json`, `db/migrations/README.md`.

**Changes.** Create `student_certifications`.

**Dependencies.** None.

**Acceptance.** Re-running the migration does not fail. Existing tables are unchanged.

**Tests.** Apply the SQL. Insert and reject invalid rows.

### Task 2 — Shared libraries

**Files.**
- `src/lib/studentCertifications.js`
- `src/lib/certificationCatalogue/builtIn.js`
- `src/lib/certificationCatalogue/rules.js`
- `src/lib/certificationCatalogue/store.js`

**Changes.**
- `studentCertifications.js`: normalise and validate student certification rows; map DB rows to API rows.
- `certificationCatalogue/builtIn.js`: starter catalogue.
- `certificationCatalogue/rules.js`: validate catalogue entries and apply catalogue operations.
- `certificationCatalogue/store.js`: load and version-checked write.

**Dependencies.** None for unit tests. Task 1 before the API uses the table.

**Acceptance criteria.** Unit tests cover validation and catalogue resolution.

**Tests.** Jest.

### Task 3 — Student APIs

**Files.**
- `src/app/api/student/certifications/route.js`
- `src/app/api/student/certification-catalogue/route.js`

**Changes.** Implement GET and PUT for the signed-in student's certifications, and GET for the active catalogue.

**Dependencies.** Tasks 1 and 2.

**Acceptance criteria.**
- Student GET returns only that student's rows.
- Student PUT saves that student's rows.
- Other roles receive 401.
- Missing table does not break the profile page.

**Tests.** Jest route tests.

### Task 4 — Student profile tab

**Files.**
- `src/app/dashboard/student/profile/page.js`
- `src/components/student/StudentCertificationsSection.jsx`

**Changes.**
- Add the Certifications tab.
- Save the Certifications section through its own API.

**Dependencies.** Task 3.

**Acceptance criteria.**
- Opening My Profile does not request certifications.
- Opening the Certifications tab loads them.
- Save section on Certifications does not call `PUT /api/student/profile`.

**Tests.**
- Jest component test.
- Playwright `qa/tests/certifications-entry.spec.js`.

### Task 5 — SuperAdmin catalogue

**Files.**
- `src/app/dashboard/admin/settings/page.js`
- `src/components/admin/CertificationCatalogueSettingsTab.jsx`
- `src/app/api/admin/settings/certification-catalogue/route.js`
- `src/app/api/admin/settings/route.js`

**Changes.**
- Add the **Certification catalogue** tab.
- Load it only when opened.
- Save through its own API.
- Keep `certificationCatalogue` out of the general settings GET.

**Dependencies.** Task 2.

**Acceptance criteria.**
- SuperAdmin can add, edit, deactivate, activate and delete entries.
- A stale version is rejected with 409.
- General settings save leaves the catalogue namespace intact.

**Tests.**
- Jest route and component tests.
- Browser on Platform Settings.

### Task 6 — College and employer views

**Files.**
- `src/app/api/college/students/[id]/certifications/route.js`
- `src/app/api/employer/applications/student-certifications/route.js`
- `src/app/dashboard/college/students/StudentProfileView.jsx`
- `src/components/employer/EmployerStudentProfileModal.jsx`

**Changes.** Read-only views.

**Dependencies.** Task 3.

**Acceptance criteria.** College staff of the student's college and an employer with access can view certifications. They cannot edit them.

**Tests.** Jest and browser.

### Task 7 — Export and navigation

**Files.**
- `src/lib/userDataExport/buildPayload.js`
- `src/config/dashboardMenu.js`
- `docs/help/students/student-profile.md`

**Changes.**
- Include certifications in the student data export.
- Remove **Certificates (Future)**.
- Document the Certifications tab in student help.

**Dependencies.** Task 3.

**Acceptance criteria.** Export includes certifications. The menu no longer shows Certificates (Future). Completion Certificate (Future) remains.

**Tests.** Jest export test. Browser menu check.

### Task 8 — Regression

**Files.** Existing Jest suites and Playwright specs.

**Changes.** No further product behaviour. Run the checks below.

**Dependencies.** Tasks 1–7.

**Acceptance criteria.**
- Existing student profile sections still save.
- New certification paths work for student, alumni, college, employer and SuperAdmin.

**Tests.**
- `npm run test:jest`
- `npm run lint`
- `npm run build`
- Playwright `qa/tests/c10_profile_editability.spec.js`
- New Playwright spec `qa/tests/certifications-entry.spec.js`
- Genuine accounts only. No mail.

## 13. Existing defects

1. **College re-add of an existing student replaces `aux_profile`.** `POST /api/college/students` calls `upsertCollegeStudentProfileRow` without `existingAux`, and `upsertCollegeStudentProfileRow` sets `aux_profile = EXCLUDED.aux_profile`.
2. **College student profile does not read `aux_profile.internships`.** `mapCollegeStudentRow` in `src/lib/collegeStudentMapper.js` reads `aux.workExperience`.

These are outside this feature.

## 14. Unresolved decisions

No unresolved business decision blocks implementation. Defaults:

- The starter catalogue in section 7.2 is the initial content.
- **Certificates (Future)** is removed.
- College and employer viewers see every approved field, including Credential ID.
- Certifications do not count toward profile completion.

## 15. Implementation approval

The owner approved this plan. Implementation is recorded in `Implementation Log.md`.
