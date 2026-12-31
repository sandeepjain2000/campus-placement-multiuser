# `src/components/` — shared React components

All client components (`.jsx` / `.js`). Page-specific pieces often live next to the page instead (e.g. `app/dashboard/college/students/DesktopCollegeStudents.jsx`, `dt_*.jsx` / `mb_*.jsx` desktop/mobile pairs).

## Primitives

| Folder | What | README |
|---|---|---|
| `ui/` | shadcn / AdminCN primitives (`Button`, `Card`, `Table`, `Dialog`, `Field`, `Input`, `Select`, `Tabs`, `Badge`, `StatusBadge`, …) | [`ui/README.md`](ui/README.md) |
| `form/` | Validated inputs: `ValidatedTextInput`, `ValidatedEmailInput`, `ValidatedNumberInput`, `ValidatedDateInput`, `SegmentedDateInput`, `CurrencyAmountInput` | — |
| `layout/` | Page chrome: `AppPageHeader`, `AppContentCard`, `AppStatCard` | — |
| `table/` | `TableBulkActionBar` (with `hooks/useTableRowSelection`), `TablePagination` (standard pager for paged tables) | — |
| `filters/` | `MultiSelectDropdown` | — |
| `export/`, `import/` | `ExportCsvSplitButton`, `ImportCsvSplitButton` (CSV download/upload split buttons) | — |
| `mobile/` | `ResponsiveWrapper` (desktop vs mobile render), `MobileHeader`, `MobileHamburgerMenu` | — |

## Feature folders

| Folder | Used by | Key components |
|---|---|---|
| `student/` | Student portal | Apply flow (`StudentCvApply`, `StudentOpportunityApplyButton`, `StudentApplyEligibilityControls`, `PostingEligibilitySection`), browse (`OpportunitySearchBox`, `StudentOpportunityDetailModal`, `StudentOpportunityRowActions`, `StudentBrowsePrerequisitePanel`), CVs (`StudentMyCvsPage`, `ReplaceCvButton`, `CvViewDownloadButtons`, `cvReview/CvReviewDialog`, `cvReview/CvReviewResults`), Job Tracker (`tracker/JobTrackerTable`), offers (`StudentOfferRespondActions`, `StudentSelectionOfferPanel`), skills (`SuggestSkillsDialog`, `SkillSuggestionsPanel`), profile (`StudentProfileAvatar`, `ProfilePhoneRow`, `ProfilePhotoLightbox`, `StudentCertificationsSection`, `CertificationNameCombobox`, `StudentCertificationsReadOnly`). Tests in `student/__tests__`, `student/tracker/__tests__` |
| `skillInsights/` | Student Skill Insights and college Skill Demand pages | `StudentSkillInsightsView` (gated copy talks about Skill Insights), `CollegeSkillDemandSection` (whole college page with its own CSV export; summary counts share one card with coverage and branch notes), shared `SkillInsightsFilters`, `SkillInsightsStates`, `useSkillInsights`. Tests in `skillInsights/__tests__` |
| `college/` | College admin | Students (`AddStudentForm`, `AddStudentDrawer`, `CollegeStudentCvsPanel`, `CollegeStudentCertificationsPanel`, `StudentCvVerificationBadge`, `AdmissionBatchYearPicker`, `AcademicProgramPicker`), calendar (`ImportCollegeCalendarModal`, `ExportCollegeCalendarButton`, `DeleteImportedCalendarModal`, `CollegeCalendarClashBanner`, `CollegeCalendarCategoryFilter`, `AddCollegeProgramEventModal`), settings (`CollegeSettingsEditor`, `CollegeRulesEditor`, `CollegeSystemEmailTemplates`, `AcademicTaxonomySettingsPanel`, `SemesterRolloverPanel`, `InfrastructureResourceManager`), views (`CollegeOverviewView`, `CollegeReportsView`, `CollegeDriveStatusTabs`), `MessageTemplateSamplePreviewModal` |
| `employer/` | Employer | Assessments (`AssessmentSpreadsheetUploadPanel`, `AssessmentWorkflowStepper`), offers (`BulkOfferGeneratePanel`, `OfferEventTypeTabs`), postings (`DriveFormSection`, `PlacementDriveJobFormSections`, `EligibilityGroupPicker`, `EmployerCampusTargetPicker`, `EmployerListFormLayout`), pipeline (`EmployerApplicationRowActions`, `EmployerStudentProfileModal`), `EmployerCalendarGrid`, `EmployerCampusSyncDialog`, `EmployerClarificationsDiscussionsClient`, `EmployerCompanyCell` |
| `admin/` | Super admin | `AdminCollegeProfileScreen`, `AdminRecordModal`, `MailQueuePanel`, `JobAlertsSettingsTab` (Settings, Job alerts tab), `AdminPlacementListingEmailComposeModal`, `ResumeReviewSettingsTab`, `SkillDictionarySettingsTab`, `CertificationCatalogueSettingsTab`, `bulkCollegeRegistration/` |
| `assessment/` | Employer + college hiring views | `HiringResultBreakdown`, `HiringAssessmentRoundBreakdown` |
| `internship/` | Internship outcomes | `InternshipFeedbackForm`, `InternshipGuideForm`, `InternshipSupervisorForm` |
| `interviews/` | Interview scheduling | `InterviewSlotActions` |
| `calendar/` | Student / college calendars | `CampusCalendarGrid` |
| `alerts/` | Pilot students and alumni | `JobAlertEmailPreference` (the email switch card on the Alerts page; renders nothing for anyone outside the pilot) |
| `marketplace/` | College + employer buyers, super admin | `MarketplaceBuyerPage`, `AdminMarketplacePage` |
| `audit/` | College + super admin | `AuditReportsPage` |
| `auth/` | Login / register | `LoginCaptchaField`, `LoginSupportContact`, `RegisterJobAidPanel`, `DemoAccountLoginLink` |
| `help/` | Help pages and widget | `HelpDocumentationView`, `HelpDiagram`, `HelpFlowDiagram`, `HelpUseCaseDiagram` |
| `messaging/` | Discussions | `ConvBubble` |
| `guided/` | QA guided runner overlay | `GuidedRunnerShell`, `GuidedRunnerBar` (mounted in the root layout; inert unless enabled) |
| `demo/` | Sandbox data tester | `DemoDataTester` (+ CSS) |
| `developer/` | `/developer` pages | `DeveloperPage`, `FormFieldRegistryPage`, `UseCasesTable` |
| `marketing/` | Public pages | `MarketingPageShell` |

## Root-level components

| Group | Components |
|---|---|
| Providers (root layout) | `AuthProvider`, `ThemeProvider`, `ToastProvider`, `MenuHighlightProvider` |
| Dashboard shell | `DashboardFullScreenHub` (role home hub), `NotificationDropdown`, `ScreenSearchBar`, `DocumentationHelpWidget`, `ImpersonationBanner`, `SessionLifetimeGuard`, `SessionAdBanner`, `SandboxEnvironmentBanner`, `DevScreenTag`, `BrandMark`, `ThemeToggleButton`, `GettingStartedPage`, `OnboardingChecklist` |
| Errors / loading | `DashboardErrorBoundary`, `ClientErrorGuard`, `PageError`, `PageLoading`, `AlertsInboxSkeleton` |
| Data UI | `DataTableToolbar`, `AdminFilterSelect`, `TagPicker`, `MonthYearPicker`, `StatsCardOnelineTrack`, `ConfirmDialog` |
| Display | `EntityLogo`, `CompanyNameLink`, `SocialIcons`, `ProfileLinkKindIcon`, `StudentApplyResumeBanner` |
| Global behaviour | `PreventWheelOnNumberInputs` (stops scroll changing number inputs), `TruncationTitleEnhancer` (adds `title` to truncated text) |

`DashboardFullScreenHub.jsx.bak-ruined` is a local broken backup (gitignored pattern `*.bak-ruined`). Do not import it.

## Rules

- Compose screens from `ui/` primitives by surface type: list = `Card` + `Table`; form = `Field` + `Input`; modal = `Dialog`; errors = `Alert`. Do not reintroduce `.modal-overlay` or raw `.card` overlays. See the workspace UI migration rules and `AGENTS.md`.
- Before UI work read the local skills listed in `AGENTS.md` (`shadcn`, `frontend-design`, `web-design-guidelines`, `tailwind-design-system`).
- Status needs colour **and** text/icon. Badge columns need a minimum width and a non-empty fallback label.
- Keep visible labels and test IDs stable; Known Gaps and the workbooks refer to them.
