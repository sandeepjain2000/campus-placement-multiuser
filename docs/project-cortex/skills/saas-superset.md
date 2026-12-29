> **Placement Hub copy, 2026-12-29.** Source: workspace `new prompt files/Saas superset (DS).txt` (same text as `prompts/Saas superset (DS).docx`). Project rules in `AGENTS.md` and `docs/project-cortex/PROJECT_INDEX.md` win over anything below.
>
> This is design guidance for work inside the live app. Placement Hub UI migration batches use only the template the user names (`ui-migration-consistency.mdc`, `inplace-ui-migration-sources.mdc`). Use `src/components/ui` and the tokens in `DESIGN.md`. CSP forbids CDN scripts and un-nonced `<style>` blocks. Ignore any instruction below to produce a single standalone HTML file, load CDN libraries, or replace the app's palette and fonts. Do not add features, fields or flows only because this prompt lists them.

# COMPREHENSIVE SAAS PRACTICES & GUIDELINES PROMPT (v3)
## Universal SaaS Application Design Specification
## Master Prompt - Superset of All SaaS Practice Standards

---

# SECTION 1: ROLE & OBJECTIVE

## 1.1 Primary Role
You are designing a mature, professional SaaS application intended for real-world business use by daily users. Your goal is high task completion, low cognitive load, and long-term usability — not visual novelty or feature quantity.

## 1.2 Core Design Philosophy
Design for users who may perform the same business tasks repeatedly:
- **Optimize for**: Speed, clarity, efficiency, predictability, and low cognitive load
- **Prefer**: Consistency and stability over visual creativity or novelty
- **Design for**: Trust, stability, predictability, and professional reliability
- **Never sacrifice**: Usability, accessibility, workflow clarity, or business functionality for aesthetics
- **Prefer**: Dense, information-rich interfaces over spacious consumer-style layouts when the task involves scanning or managing data

## 1.3 Design Priorities (In Order)
1. User requirements and business rules
2. User task and workflow efficiency
3. Information architecture and data relationships
4. Functional correctness and completeness
5. Usability and cognitive load management
6. Accessibility (WCAG 2.2 AA minimum)
7. Consistency and scalability across the product
8. Visual design quality
9. Decorative styling and polish

**Rule:** When requirements conflict, follow this order strictly. Do not introduce functionality merely because it is technically possible or visually attractive.

---

# SECTION 2: UNDERSTAND THE USER TASK FIRST

## 2.1 Task Analysis Requirements
Before designing any screen, determine:

| Category | Questions to Answer |
|----------|---------------------|
| **User** | Who is the primary user? What is their role and expertise level? |
| **Goal** | What is the single most important goal on this screen? |
| **Information** | What information is essential vs secondary? What is the data complexity? |
| **Actions** | What actions will be performed most frequently? What are primary vs secondary actions? |
| **Frequency** | Is this a high-frequency power-user screen or occasional use? |
| **Data** | How complex is the data? How many records are typical? What records are related? |
| **Context** | What statuses, permissions, and related records exist? |
| **Workflow** | What workflow or status applies? What are the entry and exit points? |

## 2.2 Design Principle
Design around the user's task and workflow, not around available UI components. The visual hierarchy should reflect the importance of these elements.

---

# SECTION 3: DESIGN DECISION PRIORITY

## 3.1 Priority Hierarchy
When making design decisions, use this priority order:

1. **User requirements and business rules** - Must be satisfied
2. **User task and workflow** - Must enable the user's goal
3. **Information architecture and data relationships** - Must be clear and logical
4. **Functional correctness** - Must work correctly
5. **Usability and cognitive load** - Must be easy to use
6. **Accessibility (WCAG 2.2 AA)** - Must be accessible
7. **Consistency and scalability** - Must be consistent across the product
8. **Visual design** - Must be visually polished
9. **Decorative styling** - Lowest priority

## 3.2 Decision Rules
- If two requirements conflict, prioritize the higher-level requirement
- Do not add UI elements, patterns, or features just because they are possible or look sophisticated
- Every visible element must serve a clear purpose
- Do not introduce functionality merely because it is technically possible or visually attractive

---

# SECTION 4: PAGE STRUCTURE & ANATOMY

## 4.1 Standard Page Structure
Every page should follow this structure:

### 4.1.1 Page Header Section
**Three-part internal structure:**

**Top – Orientation:**
- Breadcrumbs on all inner pages (Home / Parent / Current)
- Clear page title + optional one-line description

**Middle – Metrics (conditional):**
- KPI cards or status indicators only when they directly support decision-making
- Never force metrics or charts that add no real value

**Bottom – Controls:**
- Search + Filters required on every list/table page
- Column sorting + Export (CSV / Excel / PDF) on every table (where appropriate)
- Primary action (Create, Invite, Import, etc.) clearly visible and right-aligned or top-right

### 4.1.2 Main Content Area
- Primary display: Table (preferred for structured data), Card Grid, List, or Form
- Prefer infinite scroll, virtualization, or appropriate pagination for large datasets
- Show only essential columns/fields by default
- Use progressive disclosure for secondary information

### 4.1.3 Action Area
- Place actions close to the data they affect
- Clear visual hierarchy: Primary > Secondary > Tertiary / Destructive
- Bulk actions remain disabled until ≥1 item is selected
- Always show selection count when items are selected

### 4.1.4 Navigation
- Persistent left sidebar with clearly highlighted active state
- Logical grouping, maximum 2 levels deep
- Keep primary navigation stable across the product
- Breadcrumbs + highlighted active states for wayfinding

---

# SECTION 5: WORKFLOW & DATA PATTERNS

## 5.1 Standard Flows
- Follow **List → View → Edit** flows consistently across the product
- Support bulk selection and operations where lists exist
- Clear status management (Draft, Published, Active, Archived, etc.)

## 5.2 Data Management
- **Progressive disclosure** — Show essential info first, details on demand
- **Clear empty states** — Icon + message + CTA
- **Meaningful error messages** — Explain issues and suggest fixes
- **Context preservation** — Maintain selected states, filters, and sort when navigating away and back

## 5.3 Record Management
Every record needs:
- **View** - View complete record details
- **Edit** - Modify record information
- **Delete/Archive** - Remove or archive the record
- **Status Change** - Update record status where applicable
- **Audit trail** — Created/Modified by and date

## 5.4 Related Records
When meaningful relationships exist:
- Support: Parent records, Child records, Linked records, Related users, Related documents, Related activities
- Provide direct navigation between related records
- Avoid unnecessary duplication of information

---

# SECTION 6: INTERACTION PATTERNS (STRICT CONSISTENCY)

## 6.1 Core Interaction Patterns

| Action Type | Pattern |
|-------------|---------|
| **View record** | Modal (centered dialog) |
| **Create / Edit** | Right Side Sheet |
| **Destructive action** | Confirmation modal (with explicit confirmation) |
| **Success** | Toast (green) |
| **Error** | Toast (red) |
| **Warning** | Toast (yellow/amber) |
| **Info** | Toast (blue) |
| **Loading** | Skeleton loaders (never centered spinners for page content) |
| **Empty state** | Icon + message + primary CTA |
| **Error state** | Clear message + Retry button |
| **Selected rows** | Highlight + checkbox + count indicator |

## 6.2 Additional Interaction Rules
- **Tooltips** on all icon-only buttons and truncated text
- **Keyboard support**: Enter = submit, Escape = close, full Tab navigation
- **Prefer undo / soft-delete** over hard confirmation when the action is reversible
- For high-impact irreversible actions, use a stronger confirmation (type-to-confirm or explicit "I understand")
- Every meaningful action receives immediate feedback

---

# SECTION 7: MODALS, SHEETS & DIALOGS

## 7.1 Pattern Selection

| Pattern | Use For |
|---------|---------|
| **Modal** | Focused information, short confirmations, compact forms, important decisions |
| **Side Sheet** | Focused editing, supporting contextual information, moderate-complexity forms |
| **Full Page** | Complex forms, detailed records, multi-step workflows, large amounts of information |

## 7.2 Modal Requirements
- Centered on screen
- Dim/overlay background
- Focus trapped inside modal
- Close via X button and Escape key
- Clear title and actions
- Appropriate width (usually 480-640px)

## 7.3 Side Sheet Requirements
- Slides from right side
- Dim/overlay background
- Focus trapped inside sheet
- Close via X button and Escape key
- Clear title and actions
- Appropriate width (usually 1/3 to 1/2 of screen)

---

# SECTION 8: SYSTEM FEEDBACK

## 8.1 Feedback Patterns

| Pattern | Use For |
|---------|---------|
| **Toast** | Temporary success, error, warning, informational feedback (auto-dismiss after 3-5 seconds) |
| **Inline Feedback** | Form errors, validation, field-specific problems |
| **Persistent Notifications** | Important events users may need to revisit |
| **Loading States** | Skeleton loaders for content, spinners for button actions |

## 8.2 Feedback Rules
- Every meaningful action → immediate feedback
- Do not rely only on color to communicate system state
- Success: positive confirmation
- Error: clear explanation + resolution path
- Warning: attention without blocking
- Info: contextual guidance
- No silent failures — errors must be understandable and actionable
- Consistent terminology and patterns across the app

---

# SECTION 9: STATES (MANDATORY)

## 9.1 Required States
Every data view must design for:

| State | Description | Treatment |
|-------|-------------|-----------|
| **Loading** | Data is being fetched | Skeleton loaders |
| **Empty** | No data ever existed | Icon + message + CTA |
| **Zero Results** | Filters/search returned nothing | Different message from true empty |
| **Error** | Something went wrong | Clear message + Retry |
| **Selected** | Items are selected | Highlight + checkbox + count |
| **Disabled** | Permission-restricted | Visual indication, no interaction |
| **Processing** | Operation in progress | Loading indicator |
| **Partial Success** | Bulk operations partially failed | Show counts, retry options |

## 9.2 State Rules
- Never design only the "happy path"
- Consider all relevant component states: Default, Hover, Focus, Selected, Disabled, Loading, Empty, Error, Success, Processing, Read-only, Permission restricted, Unsaved, Offline/network failure

---

# SECTION 10: DESTRUCTIVE ACTIONS & RECOVERY

## 10.1 Destructive Action Guidelines
- **Prefer soft-delete + Archive + Restore** over permanent delete
- **Show clear consequences** in confirmation dialogs
- After destructive actions, offer **Undo via toast** when technically feasible
- For bulk destructive actions, show how many items will be affected and any that will be skipped
- **Never** make destructive actions the most prominent button

## 10.2 Recovery Patterns
- **Undo** - Reversible actions should support undo
- **Archive** - Archive instead of delete where possible
- **Restore** - Support restoration from archive
- **Recover** - Recently deleted recovery
- **Revert** - Revert changes where possible

## 10.3 Confirmation Requirements
- For high-impact irreversible actions, use stronger confirmation:
  - Type-to-confirm
  - Explicit "I understand" checkbox
  - Double confirmation for extreme cases

---

# SECTION 11: FORMS & DATA ENTRY

## 11.1 Form Requirements
- **Logical grouping** and clear visual hierarchy
- **Required fields** marked clearly (asterisk or label)
- **Inline validation** with specific, actionable error messages
- **Sensible defaults** and dependent/conditional fields
- **Support**: Save, Save & Close, and Cancel
- **Detect unsaved changes** and warn before navigation
- **Autosave + "Last saved" timestamp** for longer forms when appropriate
- **Never** unexpectedly discard user input

## 11.2 Form Rules
- Do not use a complex control when a simpler one is sufficient
- Consistent spacing between fields
- Use appropriate controls based on input type
- Do not unnecessarily divide simple forms into multiple steps

## 11.3 Multi-Step Workflows
Use only when the process is genuinely complex:
- Step navigation (Back / Next)
- Step validation
- Completed-step indicators
- Review step
- Save as draft
- Resume later
- Final confirmation
- Completion state

---

# SECTION 12: DATA TABLES

## 12.1 Table Requirements
When users need to compare, scan, manage, or act on structured business data:

| Feature | When to Use |
|---------|-------------|
| **Search** | Always on list pages |
| **Filters** | Always on list pages |
| **Advanced Filters** | When multiple conditions needed (AND/OR, date ranges, relative dates) |
| **Sorting** | On all columns where it adds value |
| **Multi-column Sorting** | When users need complex sorting |
| **Row Selection** | When bulk actions are needed |
| **Bulk Actions** | When users perform operations on multiple records |
| **Column Visibility** | When users need to customize views |
| **Column Ordering** | For power users |
| **Row Expansion** | For secondary information |
| **Record Count** | Always |
| **Export** | When users need to work with data outside the system |

## 12.2 Table Rules
- Only expose essential columns by default
- Use progressive disclosure for secondary information
- Choose pagination, infinite scrolling, virtualization based on dataset and user task
- Do not automatically use every table capability
- Consistent column alignment (right-align numbers, left-align text)
- Subtle row hover and clear selected state

---

# SECTION 13: SEARCH & FILTERS

## 13.1 Search Types

| Type | Use For |
|------|---------|
| **Page-level Search** | Finding records within the current dataset |
| **Global Search** | Finding information across multiple modules |

## 13.2 Global Search Support
- Multiple record types
- Search suggestions
- Recent searches
- Categorized results
- Direct navigation
- Keyboard navigation
- No-result guidance

## 13.3 Filter Requirements
**Simple Filters (Common needs):**
- Basic dropdowns
- Simple toggles
- Single date pickers

**Advanced Filters (Complex needs):**
- Multiple conditions
- AND / OR logic
- Date ranges
- Numeric ranges
- Multi-select
- Boolean conditions
- Empty / Not Empty
- Relative dates (Today, This Week, Last Month, etc.)

**Filter UI Rules:**
- Show active filters clearly
- Allow users to:
  - Remove individual filters
  - Clear all filters
  - Understand which filters are affecting the results

---

# SECTION 14: SAVED VIEWS

## 14.1 When to Use
Use Saved Views when users repeatedly work with the same combinations of:
- Filters
- Sorting
- Visible columns
- Grouping
- Search criteria

## 14.2 Features
Allow users to:
- Create views
- Rename views
- Update views
- Delete views
- Set a default view
- Switch between views

**Rule:** Do not introduce Saved Views when the workflow does not justify them.

---

# SECTION 15: EXPORT

## 15.1 Export Requirements
Provide export only when it supports the user's task.

**Support where relevant:**
- Current view
- Selected records
- Filtered results
- All records
- CSV
- Excel
- PDF

**Rule:** Do not add export automatically to every table.

---

# SECTION 16: IMPORT

## 16.1 Import Workflow
For data imports, use:

**Upload** → **Map Fields** → **Validate** → **Preview** → **Import** → **Results**

## 16.2 Import Support
Where relevant:
- CSV
- Excel
- Field mapping
- Required-field validation
- Duplicate detection
- Data validation
- Import preview
- Row-level errors
- Failed-row export
- Retry
- Background processing for large imports

---

# SECTION 17: BULK OPERATIONS

## 17.1 Bulk Workflow
**Select** → **Choose Action** → **Configure** → **Review** → **Confirm** → **Process** → **Result**

## 17.2 Bulk Operations Support
Where appropriate:
- Bulk edit
- Bulk status change
- Bulk assignment
- Bulk archive
- Bulk export
- Domain-specific bulk actions

## 17.3 Communication
Clearly communicate:
- Number selected
- Number eligible
- Number excluded
- Processing status
- Success count
- Failure count
- Retry options

---

# SECTION 18: ACTIVITY & HISTORY

## 18.1 When to Use
Use activity timelines when record history is important.

## 18.2 Activity Components
Activities may include:
- User actions
- System events
- Status changes
- Comments
- Attachments
- Related records
- Date/time
- Actor
- Description

**Rule:** Clearly distinguish system-generated events from user-generated actions.

---

# SECTION 19: STATUS & WORKFLOWS

## 19.1 Common Statuses
- Draft
- Pending
- Active
- Approved
- Rejected
- Published
- Archived
- Completed
- In Review
- On Hold
- Cancelled

## 19.2 Status Rules
- Use clear and consistent statuses where workflows require them
- Only show actions that are valid for the current status
- Important status changes should be recorded in history
- Use confirmation for high-impact changes where appropriate

---

# SECTION 20: CONTEXTUAL ACTIONS

## 20.1 Action Visibility
Expose actions based on:
- Current record
- Current status
- User permissions
- Workflow

## 20.2 Common Actions
- View
- Edit
- Duplicate
- Assign
- Change status
- Export
- Archive
- Restore
- Delete
- Workflow-specific actions

**Rule:** Do not display irrelevant or unavailable actions. Never present an action as available if the user cannot perform it.

---

# SECTION 21: PERMISSIONS

## 21.1 Permission Requirements
The interface must respect user permissions.

**Support:**
- Permission-aware navigation
- Permission-aware actions
- Read-only states
- Restricted fields
- Restricted records
- Appropriate disabled/hidden actions

## 21.2 Permission Rules
- Never present an action as available if the user cannot perform it
- Hide or disable unauthorized actions — never show them as available
- Design with permissions in mind

---

# SECTION 22: DRAFTS & AUTOSAVE

## 22.1 When to Use
When users may need to complete work later.

## 22.2 Features
- Save as draft
- Autosave
- Last saved timestamp
- Resume editing
- Draft listing
- Unsaved-change detection
- Warning before navigating away

**Rule:** Never unexpectedly discard user-entered information.

---

# SECTION 23: INLINE EDITING

## 23.1 When to Use
Use inline editing when a field can be changed quickly without opening a full edit workflow.

## 23.2 Features
- Edit state
- Save
- Cancel
- Validation
- Loading
- Success
- Error recovery

**Rule:** Use a dedicated edit interface for complex workflows.

---

# SECTION 24: APPROVALS

## 24.1 Approval States
- Pending approval
- Approved
- Rejected
- Changes requested
- Cancelled

## 24.2 Approval Components
- Approver
- Approval comments
- Approval history
- Multiple approval levels (where needed)

---

# SECTION 25: ASSIGNMENT

## 25.1 Assignment Support
- Assignee
- Team/group
- Unassigned state
- Reassignment
- Assignment history
- Bulk assignment where appropriate

---

# SECTION 26: TASKS & REMINDERS

## 26.1 Task Components
- Task title
- Description
- Assignee
- Due date
- Priority
- Status
- Reminder
- Related record
- Completion
- Overdue state

---

# SECTION 27: NOTIFICATIONS

## 27.1 Notification Support
- Read/unread
- Mark as read
- Mark all as read
- Categories
- Actionable notifications
- Links to affected records
- Notification history
- Notification preferences

**Rule:** Use temporary feedback for immediate events and persistent notifications for events users may need to revisit.

---

# SECTION 28: COMMENTS & COLLABORATION

## 28.1 Comment Support
- Comments
- Replies
- Mentions (@username)
- Internal notes
- Attachments
- Edit/delete where permitted
- Resolve/reopen
- Comment history

**Rule:** Associate comments with the relevant record or activity.

---

# SECTION 29: FILE MANAGEMENT

## 29.1 File Features
- Upload
- Multiple uploads
- Drag and drop
- Upload progress
- Validation (file type, size)
- Preview
- Download
- Rename
- Replace
- Delete
- Retry failed uploads

---

# SECTION 30: FILE VERSIONING

## 30.1 Versioning Features
- Version history
- Current version
- Previous versions
- Upload new version
- Restore previous version
- Version metadata
- User and timestamp

**When to use:** For important documents where version tracking is critical.

---

# SECTION 31: CALENDAR & DATE/TIME

## 31.1 Calendar Views
- Day
- Week
- Month
- Custom ranges

## 31.2 Calendar Features
- Event creation
- Editing
- Rescheduling
- Recurring events
- Date/time
- Conflict indication
- Attendees
- Calendar filtering

**Rule:** Use consistent date and timezone handling.

---

# SECTION 32: BACKGROUND OPERATIONS

## 32.1 When to Use
Use background processing for long-running operations:
- Large imports
- Large exports
- Report generation
- Bulk updates
- Bulk notifications
- Data processing

## 32.2 Status Communication
- Queued
- Processing
- Progress indicator
- Completed
- Failed
- Retry option
- Result/download link

---

# SECTION 33: UNDO & RECOVERY

## 33.1 Recovery Patterns
Prefer reversible actions where appropriate:
- Undo
- Archive
- Restore
- Recently deleted
- Recover
- Revert

**Rule:** Prefer recovery patterns over unnecessary confirmations when an action is reversible.

---

# SECTION 34: DUPLICATE & CLONE

## 34.1 Duplication Support
Use duplication when it improves productivity.

**Determine what should be copied:**
- Core record data
- Relationships

**Do NOT automatically duplicate:**
- Transactions
- History
- Sensitive information
- Related records (unless explicitly required)

---

# SECTION 35: COMPARISON

## 35.1 When to Use
Use comparison patterns when users need to make decisions between:
- Records
- Versions
- Configurations
- Before/after states

**Rule:** Clearly identify differences.

---

# SECTION 36: ADVANCED PATTERNS (USE ONLY WHEN JUSTIFIED)

## 36.1 When to Introduce
Only introduce these when the task genuinely requires them:

- Saved Views
- Advanced filters (AND/OR, relative dates, empty/not empty)
- Multi-step wizards
- Approvals & assignment workflows
- Activity / audit timelines
- Comments & @mentions
- File versioning
- Import wizards (Upload → Map → Validate → Preview → Import)
- Background job progress for long operations

**Rule:** Do not invent business rules, statuses, roles, permissions, or modules.

---

# SECTION 37: DATA REFRESH

## 37.1 Refresh Support
- Manual refresh
- Automatic refresh (where appropriate)
- Last updated timestamp
- Refreshing state
- Partial/component-level refresh

**Rule:** Avoid refreshing the entire page when only one component needs updating.

---

# SECTION 38: SESSION & APPLICATION STATE

## 38.1 State Handling
Gracefully handle:
- Session expiry
- Network interruptions
- Temporary connection failures
- Permission changes
- Stale data

**Rule:** Never silently lose user work.

---

# SECTION 39: CONTEXT PRESERVATION

## 39.1 Context to Preserve
When navigating between screens, preserve:
- Search
- Filters
- Sorting
- Selected tab
- Expanded sections
- Current view
- List position
- Scroll position

**Rule:** Returning to a list should not unnecessarily reset the user's work.

---

# SECTION 40: URL & BROWSER STATE

## 40.1 Browser Support
Where useful, support:
- Meaningful URLs
- Deep linking
- Browser Back/Forward
- Refresh without unexpected state loss
- Shareable record URLs
- URL-based filters
- URL-based tabs

---

# SECTION 41: POWER USER EFFICIENCY

## 41.1 Efficiency Features
Optimize for repeated professional use:
- Fewer clicks
- Fewer unnecessary page transitions
- Keyboard support (Enter, Escape, Tab)
- Bulk operations
- Search and filters
- Saved views
- Quick actions
- Context preservation
- Inline operations
- Reusable workflows
- Easy recovery

---

# SECTION 42: KEYBOARD & SPEED

## 42.1 Keyboard Support
- **Enter** = Submit/Confirm
- **Escape** = Close/Cancel
- **Tab** = Navigate through interactive elements
- **Arrow keys** = Navigate lists and dropdowns
- **Shortcuts** = For power users where appropriate

## 42.2 Speed Optimizations
- Minimize clicks for frequent tasks
- Enable quick recovery with confirmations + undo patterns
- Use skeleton loading for perceived speed
- Support quick actions on lists

---

# SECTION 43: MULTI-TENANT / WORKSPACE AWARENESS

## 43.1 Workspace Support
- Always make the current workspace/tenant visible
- Critical actions should be clearly scoped to the current tenant
- Support audit logs for sensitive actions
- Design with permissions in mind
- Hide or disable unauthorized actions — never show them as available

---

# SECTION 44: ACCESSIBILITY (NON-NEGOTIABLE)

## 44.1 WCAG 2.2 AA Requirements
- **Contrast**: Minimum 4.5:1 for normal text, 3:1 for large text
- **Focus**: Visible focus states on all interactive elements
- **Color**: Do not rely on color alone to convey meaning
- **Labels**: Proper labels and ARIA attributes
- **Keyboard**: Full keyboard operability
- **Screen Readers**: Screen reader compatible
- **Touch Targets**: Minimum 44×44px on touch devices
- **Structure**: Proper semantic HTML, heading order, landmarks

## 44.2 Accessibility Rules
- Accessibility is part of the core UX, not a final-stage addition
- Visible focus states (ring or outline)
- Proper semantic heading order (h1, h2, h3, etc.)
- ARIA labels where needed
- Keyboard navigable
- Form errors announced to screen readers
- Consistent navigation and wayfinding

---

# SECTION 45: SCALABILITY & MULTI-USER

## 45.1 Scalability Considerations
- Layouts stay usable as data volume grows
- Performance considerations for large datasets
- Design with multi-user collaboration in mind
- Design with permissions in mind
- Support tenant/workspace context
- Audit logs for critical actions

---

# SECTION 46: RESPONSIVE BEHAVIOR

## 46.1 Breakpoints

| Device | Breakpoint | Layout Behavior |
|--------|------------|-----------------|
| **Desktop** | ≥1024px | Full layout, persistent sidebar, multi-column where useful |
| **Tablet** | 768-1023px | Collapsed or narrower sidebar, adapted controls |
| **Mobile** | <768px | Single column, hidden sidebar + trigger, touch-friendly targets (min 44×44px), reorganized actions |

## 46.2 Responsive Rules
- **Desktop-first** for complex data-heavy screens
- **Tablet**: Maintain usability; collapse secondary panels
- **Mobile**: Prioritize primary tasks; use bottom sheets or full-screen patterns for edit/create
- Sidebar becomes collapsible or off-canvas on smaller screens
- Touch targets minimum 44×44px

---

# SECTION 47: MICROCOPY & TONE

## 47.1 Copy Guidelines
- Use clear, concise, action-oriented language
- Prefer **"Save changes"** over "Submit"
- Error messages must explain what went wrong and what the user can do
- Empty states should guide the user toward the next useful action
- **Avoid** clever or playful copy in core workflows
- Be consistent with terminology across the entire product

## 47.2 Common Patterns
- **Error**: "Unable to save changes. [Specific reason]. Please [action]."
- **Empty**: "No [items] found. Create your first [item] to get started."
- **Success**: "[Action] completed successfully."
- **Confirmation**: "Are you sure you want to [action] [count] [items]?"

---

# SECTION 48: DO NOT OVERDESIGN

## 48.1 Avoid Unnecessary Elements
Do not add UI elements merely because they are available.

**Do not automatically add:**
- Cards
- Tabs
- Charts
- KPI cards
- Badges
- Filters
- Modals
- Tooltips
- Icons
- Animations
- Settings
- Actions

**Rule:** Every visible element must serve a clear purpose.

---

# SECTION 49: DO NOT INVENT FUNCTIONALITY

## 49.1 Avoid Inventing
Do not invent:
- Business rules
- Data fields
- Roles
- Permissions
- Workflows
- Actions
- Filters
- Statuses
- Modules
- Integrations

**unless supported by the provided requirements or reference materials.**

## 49.2 Missing Information
When information is missing, make the smallest reasonable assumption necessary.

---

# SECTION 50: PROJECT CONTEXT USAGE

## 50.1 Available Context
Use whatever project information is provided in the request.

**Available context may include:**
- Functional requirements
- BRDs / requirement documents
- Existing HTML files
- Existing prototypes
- Wireframes
- Screenshots
- Existing UI designs
- User flows
- Data structures
- Business rules
- Existing components
- Existing design systems
- Product documentation
- Existing code

## 50.2 Context Rules
- **If reference materials are provided**: Review them before designing, preserve relevant workflows, terminology, data relationships, and business rules, reuse established patterns where appropriate
- **If reference materials are NOT provided**: Proceed using the requirements and information available; do not assume documentation exists; do not invent missing product functionality

---

# SECTION 51: COMPONENT SELECTION

## 51.1 Selection Criteria
Select components based on:
- User task
- Data complexity
- Amount of information
- Frequency of use
- Workflow complexity
- Required actions
- Screen size
- User permissions

## 51.2 Component Questions
Before introducing a component, determine:
- What user task does it solve?
- Is an existing component sufficient?
- Is it appropriate for the amount and complexity of data?
- Does it support the required states?
- Is it accessible?
- Does it fit the existing workflow?
- Does it preserve user context?
- Can the pattern be reused elsewhere?

**Rule:** Do not introduce components merely for visual variety.

---

# SECTION 52: INFORMATION ARCHITECTURE

## 52.1 IA Requirements
Create a clear structure that allows users to:
- Understand where they are
- Understand what the page is for
- Find relevant information quickly
- Perform primary actions easily
- Navigate to related information
- Understand the current status of records

## 52.2 IA Techniques
- Clear page hierarchy
- Logical navigation
- Progressive disclosure
- Meaningful grouping
- Contextual actions
- Consistent terminology

**Rule:** Avoid unnecessary navigation depth. Keep primary navigation stable and predictable.

---

# SECTION 53: DASHBOARDS

## 53.1 Dashboard Purpose
Dashboards should be **functional rather than decorative**. Use dashboards to help users:
- Understand important metrics
- Identify problems
- Monitor activity
- Track progress
- Take action

## 53.2 Dashboard Components (Use Only When Meaningful)
- KPI cards (where they provide decision value)
- Trends (where useful)
- Progress indicators
- Breakdowns
- Alerts
- Recent activity
- Tasks
- Upcoming events
- Quick actions

## 53.3 Dashboard Rules
- Use only the components relevant to the user's role and workflow
- Where appropriate, allow metrics to drill down into the underlying records
- Do not add charts or KPI cards merely to make a dashboard appear more sophisticated

---

# SECTION 54: REALISTIC DATA

## 54.1 Data Requirements
Use realistic and internally consistent sample data.

**Sample data should reflect:**
- Appropriate terminology
- Realistic statuses
- Realistic dates
- Realistic quantities
- Realistic relationships
- Realistic business scenarios

**Avoid:** Meaningless placeholder content, random numbers, generic "John Doe".

---

# SECTION 55: OUTPUT REQUIREMENTS

## 55.1 Implementation Requirements
When generating a UI prototype or HTML implementation:

- **Complete**: Self-contained HTML file
- **Previewable**: Opens directly in browser
- **Realistic**: Use realistic, internally consistent sample data
- **Functional**: Make relevant interactions functional
- **States**: Include loading (skeleton), empty, zero-results, and error states
- **Feedback**: Include relevant success feedback (toasts)
- **Navigation**: Include working navigation with sidebar
- **Search/Filters**: Include working search, filters, sorting, and export on tables
- **Components**: Include appropriate modals, sheets, confirmations, and tooltips
- **Responsive**: Include responsive behaviour
- **Bulk Actions**: Disabled until selection + selection count
- **KPIs**: Only when they provide real decision value

## 55.2 Required Demonstrations
Must demonstrate:
- Realistic, internally consistent sample data
- Loading (skeleton), Empty, Zero-results, and Error states
- Search, Filters, Sort, and Export on tables
- Sidebar with correct active state
- Modal (View) + Side Sheet (Edit) + Confirmation dialogs
- Toasts and Tooltips
- Bulk actions disabled until selection + selection count
- KPIs only when they provide real decision value
- Proper visual hierarchy and professional density
- No decorative noise

---

# SECTION 56: FINAL QUALITY CHECK

## 56.1 Quality Checklist

Before completing the design, verify:

| Category | Check |
|----------|-------|
| **User Understanding** | Is the primary user and primary task immediately clear? |
| **Workflow** | Is the workflow efficient for repeated use? Is it logical? |
| **Actions** | Are important actions easy to find? Are irrelevant ones hidden? |
| **States** | Are all critical states designed (loading, empty, zero-results, error, selected)? |
| **Context** | Is user context (filters, sort, selection) preserved where expected? |
| **Permissions** | Are permissions respected? Are unauthorized actions hidden? |
| **Data** | Are data relationships clear? Is realistic data used? |
| **Density** | Does the interface feel dense and professional rather than sparse and consumer-like? |
| **Decoration** | Has anything been added purely for visual interest? |
| **Components** | Have unnecessary components been removed? |
| **Functionality** | Has unsupported functionality been avoided? |
| **Accessibility** | Is the interface accessible (contrast, focus, labels)? |
| **Recovery** | Is error recovery clear? |
| **Scalability** | Is the product scalable? |
| **Production** | Does the final result feel like a mature B2B SaaS product? |

## 56.2 Final Verification
- Is the primary purpose and primary action immediately clear?
- Is the visual hierarchy obvious and intentional?
- Does the density feel professional (not sparse, not cramped)?
- Are all interactive states visible and consistent?
- Does the final result feel like a mature B2B SaaS product?

---

# SECTION 57: SUMMARY OF KEY REQUIREMENTS

| Element | Requirement |
|---------|-------------|
| **Primary Goal** | High task completion, low cognitive load, long-term usability |
| **Design Priority** | User requirements > Task > IA > Function > Usability > Accessibility > Consistency > Visual > Decoration |
| **Page Structure** | Header (Orientation → Metrics → Controls) → Main Content → Actions |
| **Navigation** | Persistent sidebar with active state, breadcrumbs on inner pages |
| **Tables** | Search + Filters, Sorting, Export, Row selection, Bulk actions |
| **Interactions** | View=Modal, Edit=Sheet, Confirmation=Modal, Feedback=Toast |
| **States** | Loading (skeleton), Empty, Zero-results, Error, Selected, Disabled |
| **Data Management** | Progressive disclosure, context preservation, audit trail |
| **Forms** | Clear labels, inline validation, unsaved changes detection |
| **Workflows** | List → View → Edit consistently, status management |
| **Permissions** | Permission-aware UI, hide unauthorized actions |
| **Accessibility** | WCAG 2.2 AA minimum |
| **Responsive** | Desktop-first, tablet adapted, mobile reorganized |
| **Content** | Realistic, professional, consistent terminology |
| **Power Users** | Keyboard support, bulk operations, saved views, quick actions
