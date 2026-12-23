# Domain: Placement workflow core

## Responsibility

The shared lifecycle from partnership to offer: tie-up, posting visibility, application, hiring result, offer, and the student-facing outcome.

## Central sources

| Path | Role |
|------|------|
| `src/lib/jobPostingVisibility.js`, `jobPostingCollegeApproval.js` | Per-campus visibility |
| `src/lib/getApplyBlockReason.js` | Apply gate |
| `src/lib/hiringResult.js`, `syncApplicationFromHiringResult.js` | Hiring results |
| `src/lib/applicationOutcome.js`, `applicationOutcomeSync.js` | Outcome markers |
| `src/lib/studentApplicationListTabs.js` | Student list labels |
| `src/lib/offerStatusNormalize.js`, `offersLatestFlag.js` | Offer status |

## Lifecycle

```mermaid
flowchart TD
  P[Employer requests campus tie-up] --> A[College approves tie-up]
  A --> D[Employer creates drive or posting]
  D --> V[College approves visibility for that campus]
  V --> B[Student browses]
  B --> G[Apply gate]
  G --> AP[Application applied]
  AP --> H[Hiring result]
  H --> S[Shortlist / Select / Reject / Decline / Withdraw]
  S --> O[Offer pending]
  O --> OC[Accepted / rejected / expired / revoked]
```

## Application status

Stored application status: `applied`, `shortlisted`, `in_progress`, `on_hold`, `selected`, `rejected`, `withdrawn`.

Since 2026-12-23, outcomes the status column cannot store are markers appended to `applications.notes` or `program_applications.notes`.

| Marker | Meaning |
|--------|---------|
| `Employer withdrew this candidate.` | Employer withdrew the candidate |
| `Employer declined this candidate.` | Employer declined the candidate |
| `Offer declined by the student.` | Student declined the offer |
| `This offer expired.` | Offer expired |
| `This offer was revoked.` | Offer was revoked |

`studentVisibleApplicationNotes` hides the markers from the notes shown to the student. `studentApplicationOutcome` turns them into labels.

### Employer Decline and Withdraw (PH-FN-06)

```mermaid
stateDiagram-v2
  [*] --> applied
  applied --> shortlisted: Shortlist
  applied --> rejected: Reject
  applied --> declined: Decline
  applied --> empWithdrawn: Employer Withdraw
  shortlisted --> selected: Select
  shortlisted --> declined: Decline
  shortlisted --> empWithdrawn: Employer Withdraw
  empWithdrawn --> applied: student reapplies while opening is open
  selected --> offerClosed: offer declined, expired or revoked
```

| Stored | Student label |
|--------|---------------|
| `rejected` without decline marker | Not qualified |
| `rejected` with decline marker | Declined by the employer |
| Employer withdraw marker | Withdrawn by the employer. The student may apply again while the opening is open |
| Student withdraw | Withdrawn by you. Final |

Hiring-result options: Applied, Not Applied, Shortlist, Reject, Select, Decline, Withdraw.

### Closed offers (PH-FN-07)

Declining, expiring or revoking an offer closes a linked selected application and alerts the student. Application lists show that outcome instead of a plain Withdrawn.

`applicationOutcomeSync.js`:

- `notifyHiringResultOutcome`
- `reconcileApplicationsWithOffersForStudent`
- `reconcileStaleOfferApplications`
- `reconcileApplicationsWithOffersForOffer`
- `hiringResultNotesSql`

### Program withdrawal notes (PH-FN-10)

Program withdrawal notes used to store a literal backslash-n. They now store a real line break.

## Offers

Normalised offer status: `pending`, `accepted`, `rejected`, `expired`, `revoked`.

`offers.is_latest` marks the current offer per student and company.

## FCFS

When a college enables first-come-first-served, a student selected by one employer becomes unavailable to others (`campusFcfsSelection.js`).

## Constraints

- Keep the marker text stable. Existing rows already contain it.
- Student list, Job Tracker and employer views should use the same outcome helpers.
- Do not add a new application status column for these outcomes; the markers are the chosen representation.

## Related domains

student, employer, college, database.

## Inspect before modifying

`applicationOutcome.js` and every caller of `applicationOutcomeSync.js`.
