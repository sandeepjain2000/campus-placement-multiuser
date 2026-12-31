# `src/lib/` — shared logic

About 325 files (flat, plus feature subfolders). Server-only modules import `db.js`, `s3.js`, `mailer.js` or Node APIs; **client-safe** modules say so in their header comment (e.g. `*Shared.js`, `*Messages.js`, `*Defaults.js`, `*Client.js`) and must not import server modules. Before writing a helper, search here: most rules already exist once.

Tests: `__tests__/` (about 100 Jest suites) plus `__tests__` inside feature subfolders. Run `npm run test:jest`.

## Feature subfolders

| Folder | What | README |
|---|---|---|
| `aiSearch/` | Student opportunity search: local keyword interpreter + optional DeepSeek interpretation, scorer, chips, rate limit | [`aiSearch/README.md`](aiSearch/README.md) |
| `resumeReview/` | AI Resume Strength Review (CV review): extraction in a child process, local checks, redaction, DeepSeek review, stored review | [`resumeReview/README.md`](resumeReview/README.md) |
| `skillSuggest/` | Suggest Skills on the student profile (keyword match + optional AI) | [`skillSuggest/README.md`](skillSuggest/README.md) |
| `skillDictionary/` | Super admin Skill Dictionary used by Suggest Skills | [`skillDictionary/README.md`](skillDictionary/README.md) |
| `skillInsights/` | Read-only skill demand analytics for Skill Insights and the college Skill Demand page (on Vercel 2026-12-29) | [`skillInsights/README.md`](skillInsights/README.md) |
| `bulkCollegeRegistration/` | Bulk college registration from CSV or Excel (on Vercel 2026-12-29) | [`bulkCollegeRegistration/README.md`](bulkCollegeRegistration/README.md) |
| `mailQueue/` | Priority-based retry queue for emails blocked by the daily limit (2026-12-30) | [`mailQueue/README.md`](mailQueue/README.md) |
| `certificationCatalogue/` | Certification catalogue for My Profile Certifications | [`certificationCatalogue/README.md`](certificationCatalogue/README.md) |
| `email/` | React Email templates and the send helpers | [`email/README.md`](email/README.md) |
| `jobAlerts/` | Instant Job Alerts (migration 134, off by default): approval entry point, activation and cutover rule, recipient selection, atomic email claim inside the mail capacity reservation, pilot-only email, Super Admin control | [`jobAlerts/README.md`](jobAlerts/README.md) |
| `academicTaxonomy/` | Degree / discipline / program taxonomy (migration 096), seed data, tenant settings | [`academicTaxonomy/README.md`](academicTaxonomy/README.md) |
| `userDataExport/` | `buildPayload.js`, `toCsv.js` for "My Data Export" (`/api/user/data-export`). Includes CVs, documents and CV reviews for students, with 7-day download links (PH-DATA-02, fixed locally) | — |
| `domain/offers/` | `service.js`: offer domain operations | — |

## Flat files by domain

| Domain | Files (prefix or name) |
|---|---|
| **Platform core** | `db.js` (pg pool, `query`, `transaction`), `pgSsl.js`, `auth.js` (NextAuth options), `assertAuthEnv.js`, `sessionPolicy.js` (session-only cookie), `sessionUser.js`, `sessionTenant.js`, `tenantContext.js`, `loginThrottle.js`, `simpleCaptcha.js`, `captcha*.js`, `securityHeaders.js` (re-exports the CSP builder from the root `securityHeaders.mjs`), `utils.js` (`cn`, formatters, status colours), `appVersion.js`, `migrationReady.js`, `softDeleteSql.js`, `sqlPlaceholders.js` |
| **Access & roles** | `collegeAccess.js`, `placementCommittee.js`, `adminAuth.js`, `dataEntryAccess.js`, `developerNotesAuth.js`, `developerNotesPassword.js`, `impersonation.js`, `adminImpersonationClient.js`, `auditScope.js` |
| **Registration & accounts** | `emailVerification.js`, `registrationLocks.js`, `registrationNotify.js`, `postRegistrationRedirect.js`, `studentRegistrationGuards.js`, `userEmail.js`, `loginClient.js`, `loginSupportDelivery.js`, `supportContact.js`, `clientSignOut.js`, `shardBinding.js` (enrollment keys), `collegeOnboarding.js` (internal college setup service; no route creates accounts through it since 2026-12-29) |
| **Students** | `student*.js` (profile sections and completion, apply context/eligibility/messages, CVs and CV handlers, documents, avatar upload, batch year, gender, alumni, Job Tracker, mentorship, offers, semester rollover, system id), `jobPreferenceVocabulary.js`, `studentJobPreferences.js` (titles/locations/modes/job types, salary D3 labels, relocation default Yes, travel tri-state helpers and omitted-baseline restore), `studentPreferenceSuggestions.js`, `studentOpportunityExclusions.js`, `getApplyBlockReason.js`, `cgpaEligibility.js`, `admissionBatchYear.js`, `degreeTimeline.js`, `applicationWithdrawal.js`, `applicationOutcome.js`, `applicationOutcomeSync.js`, `completeStudentDocument.js`, `suggestSkillsFromResume.js` |
| **College** | `college*.js` (students CSV/mapper/form/profile write/archive, CV verification, drives API/client/status tabs, offers CSV and list query, interview slots, bulk notify, platform status, job listing approval), `collegeAcademicYearContext.js`, `academicYear.js`, `academicYearTenant.js`, `resolveAcademicYearFromRequest.js`, `calendar*.js`, `icsExport.js`, `icsParse.js`, `campusGuestConfirmation.js`, `tenantInstitutionClassifications.js` |
| **Employers** | `employer*.js` (tie-ups, active campus, academic year, applications list/counts/status update/resume, assessments audit and targets, interviews and calendar sync and email, posting campus constraints, job display and validation, company type labels, alumni routes), `companyWebsite.js`, `organizationNames.js` |
| **Postings & visibility** | `jobPosting*.js` (college approval, publish state, visibility), `postingEligibilityCriteria.js`, `buildPostingEligibilityChecks.js`, `internshipPostingMeta.js`, `placementDriveJobFields.js`, `placementReadRoute.js`, `publicJobPosting.js`, `opportunityPublicLinks.js`, `alumniJobPosting.js`, `alumniRoutes.js`, `driveVenueWarning.js` |
| **Assessments & hiring results** | `assessment*.js` (upload validate → process → stage → commit, round map, update online, hiring view, export, `assessmentUploadEligibility.js` account-type and graduation-batch checks), `hiringResult.js`, `syncApplicationFromHiringResult.js`, `demoHiringAssessment.js` |
| **Offers** | `offer*.js` (deadline, event type, placement rules, status normalise, status timestamps, template render, reported column), `offersLatestFlag.js`, `offersAssessmentStarterCsv.js`, `bulkOfferGenerate.js`, `generatePpoJobOffer.js`, `studentOfferLetter.js`, `amountInWords.js`, `csvImportUtils.js` |
| **Internship outcomes** | `internship*.js` (feedback, guides, supervisors, PPO + notify, placement rules/messages, email policy), `campusFcfsSelection.js` |
| **Mail & notifications** | `mailer.js` (ZeptoMail first, SMTP fallback, delivery logs), `zeptomail.js`, `smtpErrors.js`, `mailDailyLimit.js`, `demoMailSafe.js` (bounce / demo guard), `emailTemplate*.js`, `systemEmailTemplates.js`, `messageTemplateUtils.js`, `notificationService.js`, `feedbackNotify.js`, `placementDriveEmail.js`, `sponsorshipAutoEmails.js`, `student*Notify.js` |
| **Files** | `s3.js` (presign, download URLs, exists, delete), `fileMagicBytes.js`, `inferImageContentType.js`, `remoteImageFetch.js`, `logoRehost.js`, `clientAssetUrl.js`, `resolveBrandLogoUrl.js` |
| **AI / help** | `deepseekClient.js`, `deepseekJsonChat.js`, `helpChatDeepseek.js`, `helpRag.js`, `helpEmbeddings.js`, `helpChatLimits.js`, `helpKnowledgeBuild.js`, `helpKnowledgeExport.js`, `llmChatConfig.js` (NVIDIA → OpenAI fallback chain), `screenSearchOpenai.js` |
| **Platform settings & ops** | `platformSettings*.js`, `menuHighlight*.js`, `featureIdeas.js`, `marketplace*.js`, `marketingWebsiteUrl.js`, `redirectMarketingSite.js`, `facebookPageShare.js`, `sandboxBanner.js`, `sandboxCredentials.js`, `admin*.js` (super admin forms and listings) |
| **Errors, audit, logging** | `platformError*.js` (`withApiHandlers` in `platformErrorRoute.js`), `errorReference.js`, `publicApiError*.js`, `apiFetchError.js`, `auditLog.js`, `auditLogEntriesGet.js`, `auditReportsFetcher.js`, `auditSystemErrorCodes.js`, `cvSystemErrorCodes.js`, `client*Report.js`, `clientDebugLog.js`, `serverDebugTracer.js`, `debugIngestEnabled.js` |
| **Validation & input** | `validators.js`, `apiInputValidation.js`, `inputConstraints.js`, `validationErrorCode.js`, `phoneDialCodes.js`, `dateOnly.js`, `timezoneUi.js`, `filterBadgeLabel.js` |
| **Tables & CSV** | `dataTableQuery.js`, `tableQueryPresets.js`, `adminListPaging.js` (shared server-paging helpers), `adminCollegesList.js` (server-paged colleges list), `csvExport.js`, `csvParse.js`, `downloadCsvFromApi.js`, `fetchJson.js` |
| **Demo / sandbox / QA** | `demo*.js` (logins, data access/factory, purge, screen allowlist, tester config, account display), `seedDemoStudentIds.js`, `defaultTestCampus.js`, `iitmConstants.js`, `employerIitmTieUp.js`, `registrationJobAid.js`, `guidedRunner*.js`, `guidedTestSignIn.js`, `renderDeveloperMarkdown.js` |

## Rules

- **One rule, one place.** Apply eligibility, offer status, FCFS, visibility and tenant resolution each have a single owner above. Call it; do not re-implement it in a route or page.
- **Client-safe split.** If a module is imported by a `'use client'` file it must not import `db.js`, `s3.js`, `mailer.js`, `fs` or `child_process`. Shared copy goes in a `*Messages.js` / `*Shared.js` file.
- **Mail** goes through `mailer.js` / `email/emailService.js` so `demoMailSafe.js`, daily limits and `mail_delivery_logs` apply.
- **Secrets** come from `process.env` on the server only. Never return a key, URL with credentials, or raw provider error to the browser.
- **Schema probes.** Several helpers fall back when a column or table from a newer migration is missing (e.g. `storedReviewTable.js`, `sessionTenant.js` `member_tenant_id`). Keep the fallback until every database (Supabase and AWS) has the migration.
