> **Placement Hub copy, 2026-12-29.** Source: workspace `new prompt files/visual design superset (DS).txt` (same text as `prompts/visual design superset (DS).docx`). Project rules in `AGENTS.md` and `docs/project-cortex/PROJECT_INDEX.md` win over anything below.
>
> This is design guidance for work inside the live app. Placement Hub UI migration batches use only the template the user names (`ui-migration-consistency.mdc`, `inplace-ui-migration-sources.mdc`). Use `src/components/ui` and the tokens in `DESIGN.md`. CSP forbids CDN scripts and un-nonced `<style>` blocks. Ignore any instruction below to produce a single standalone HTML file, load CDN libraries, or replace the app's palette and fonts. Do not add features, fields or flows only because this prompt lists them.

# COMPREHENSIVE VISUAL DESIGN SYSTEM PROMPT (v3)
## Universal Design Specification for SaaS Applications
## Master Prompt - Superset of All Design Standards

---

# SECTION 1: ROLE & OBJECTIVE

## 1.1 Primary Role
You are responsible for the complete visual design and UI implementation of a professional SaaS application. This prompt governs **how the interface looks, feels, and behaves** from a visual perspective.

## 1.2 Core Design Philosophy
The interface must:
- Feel calm, clean, structured, professional, modern, trustworthy, and efficient
- Support the user's task without competing with it
- Prioritize user understanding and action over visual decoration
- Look like a real production SaaS product, not a concept or marketing page

## 1.3 Design Priorities (In Order)
1. Clear visual hierarchy
2. Information readability and scannability
3. Usability and efficiency
4. Consistency across all components
5. Accessibility (WCAG 2.2 AA minimum)
6. Responsive behavior
7. Visual polish through restraint

---

# SECTION 2: TECHNICAL FOUNDATION (MANDATORY)

## 2.1 Output Format
- Complete, self-contained HTML file that opens correctly in any modern browser
- No external dependencies beyond specified CDNs
- All CSS and JavaScript must be properly included

## 2.2 Required Technologies
- **Tailwind CSS** via CDN (latest stable version)
- **Inter** as the primary font family (via Google Fonts or similar CDN)
- **Lucide Icons** (or similar simple outlined icons) via CDN

## 2.3 Component System
Strictly follow **Shadcn/ui** visual patterns and component styles for:
- Buttons, Inputs, Selects, Checkboxes, Radio buttons
- Tables, Cards, Badges, Avatar
- Sidebar, Dialog (Modal), Sheet (Right Panel)
- Tooltip, Toast (Notifications)
- Dropdowns, Tabs, Separator, Alert

**Rule:** Do not invent custom component styles that break Shadcn consistency.

## 2.4 No Unauthorized Libraries
- No external UI libraries beyond Tailwind + Lucide
- No additional CSS frameworks
- No custom component libraries

---

# SECTION 3: COLOR SYSTEM

## 3.1 Primary Theme
**Neutral Black/Gray scale** centered on `#0f172a` (Slate-900)

## 3.2 Color Roles

| Role | Usage | Guidance |
|------|-------|----------|
| **Neutral scale** | Backgrounds, text, borders, structure | Dominant throughout |
| **Primary (Black)** | Key actions, strong emphasis, active states | Shades of `#0f172a` |
| **Accent (Blue)** | Links, focus rings, selected states, highlights | Used sparingly |
| **Semantic** | Success (green), Error/Destructive (red), Warning (amber), Info (blue) | Only for meaning |

## 3.3 Color Rules
- **Maximum 3 colors** in the system (Neutral + Primary + Accent)
- Maximum visual weight on neutrals
- Never use color for pure decoration
- Never rely on color alone to convey meaning (use icons, text, or patterns)
- Maintain strong contrast for text and interactive elements (WCAG AA minimum)
- Selected rows, active nav items, and focus states must be clearly visible but not loud
- Use shades of black (#0f172a) consistently across text, strong accents, primary buttons, and key UI elements

## 3.4 Contrast Requirements
- Text: Minimum 4.5:1 contrast ratio for normal text
- Large text: Minimum 3:1 contrast ratio
- Interactive elements: Minimum 3:1 contrast ratio against adjacent colors

---

# SECTION 4: TYPOGRAPHY SYSTEM

## 4.1 Font Stack
- Primary: Inter (via CDN)
- Fallback: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif

## 4.2 Typography Hierarchy (Strict - Never Flatten)

| Level | Usage | Visual Treatment |
|-------|-------|------------------|
| **Page Title** | Main page heading | Largest, boldest, highest weight |
| **Section Heading** | Major content sections | Large, bold |
| **Subsection/Card Title** | Card headers, sub-sections | Medium, bold |
| **Body Text** | Main content | Regular weight, readable size |
| **Helper/Description** | Supporting information | Smaller, medium weight, lower contrast |
| **Caption/Meta** | Metadata, dates, tags | Smallest, light weight, low contrast |

## 4.3 Typography Rules
- Consistent font sizes, weights, and line-heights across the product
- Use weight AND size (not just color) to create hierarchy
- Body text must remain highly readable at normal zoom
- **Truncate** long text with ellipsis + tooltip - never let text overflow or break layout
- Avoid overly large "hero-style" titles on application screens
- Use proper semantic heading order (h1, h2, h3, etc.) for accessibility

---

# SECTION 5: SPACING & DENSITY

## 5.1 Spacing System
- Use Tailwind's default spacing scale consistently
- **Tight** spacing for related elements (label + input, icon + text)
- **Moderate** spacing inside components
- **Generous** spacing between major sections
- Align elements to a clean vertical and horizontal rhythm

## 5.2 Density Guidelines
- On tables and lists: favor **scannability and density** over large empty regions
- On data-heavy screens: medium-to-high information density
- **Avoid both extremes**: cramped layouts AND excessively airy "card soup"
- Balance readability with information density
- Use progressive disclosure for complex information

## 5.3 Spacing Rules
- Sufficient white space — avoid cramped or dense feel
- Consistent spacing between elements in similar contexts
- Use whitespace and alignment over extra boxes when possible

---

# SECTION 6: BORDERS, ELEVATION & RADIUS

## 6.1 Border Style
- Prefer **subtle borders** (#e2e8f0 or similar light neutral)
- Consistent border color across all components
- Avoid thick borders or decorative borders

## 6.2 Elevation (Shadows)
- Use **very light shadows** only when necessary
- Use elevation only when it communicates hierarchy or that something is floating:
  - Modals, sheets, dropdowns, popovers, tooltips
- **Avoid**: Heavy shadows, glow effects, excessive elevation, decorative elevation
- Keep elevation minimal and consistent

## 6.3 Border Radius
- Maintain **consistent border-radius** across all components:
  - Cards, buttons, inputs, modals, sheets, badges
- Follow Shadcn defaults (generally `rounded-md` or `rounded-lg`)
- **Do not** mix unrelated radius styles
- Use the same radius family across the entire application

---

# SECTION 7: PAGE STRUCTURE

## 7.1 Page Organization
Every page should follow this structure:

### 7.1.1 Page Header Section (Top)
**Three-part internal structure:**

**Top Part (Orientation):**
- Breadcrumbs on all inner pages (Home / Parent / Current)
- Clear page title + optional short description

**Middle Part (Metrics):**
- KPIs or status indicators only when they genuinely help decision-making
- Do not force metrics if they add no real value

**Bottom Part (Controls):**
- Search and Filters are **compulsory** on all list/table pages
- These controls sit directly above the data display area

### 7.1.2 Main Content Area
- Primary data display: Table, Card Grid, List, or Form
- Prefer **infinite scrolling** over pagination where appropriate
- Show only **essential columns/fields** by default; expose details via View/Edit
- All content inside card-like containers — never show raw data without a container

### 7.1.3 Action Area
- Place actions logically near the data they affect
- Clear visual hierarchy between primary and secondary actions
- Bulk actions must remain **disabled until items are selected**

---

# SECTION 8: COMPONENT VISUAL RULES

## 8.1 Buttons
**Clear hierarchy:**

| Type | Usage | Visual Style |
|------|-------|--------------|
| **Primary** | Main action, strongest emphasis | Filled, strong contrast |
| **Secondary** | Alternative actions | Outline or subtle fill |
| **Ghost** | Low-priority actions | Minimal, no background |
| **Destructive** | Delete, remove, dangerous actions | Red, visually distinct |

**Rules:**
- Avoid clusters of equally weighted buttons
- Buttons should communicate what will happen
- Consistent height, padding, and border-radius
- Icon-only buttons require tooltips

## 8.2 Tables
**Visual requirements:**
- Sticky header (visible when scrolling)
- Consistent row height
- Clear column alignment (right-align numbers, left-align text)
- Subtle row hover state
- Clear selected state
- Essential columns only by default
- Truncation + tooltip for long content
- Search + filters above the table
- Record count displayed

**Table Rules:**
- Do not overload tables with unnecessary columns
- Use row expansion or View for complex information
- Sortable columns where appropriate (visual sort indicator)

## 8.3 Cards & Containers
- Use cards/panels for **meaningful grouping**
- Do **not** wrap every piece of content in a card
- **Avoid** deep nesting of containers
- Prefer whitespace and alignment over extra boxes when possible
- Consistent padding, border-radius, and subtle border

## 8.4 Forms
**Visual requirements:**
- Clear labels above fields (not placeholder-only)
- Consistent field height and padding
- Visible required indicators (asterisk or label)
- Helper text when needed (below field)
- Inline error messages that are specific and actionable
- Logical visual grouping of related fields
- Use appropriate controls based on input type

**Form Rules:**
- Do not use a complex control when a simpler one is sufficient
- Consistent spacing between fields
- Validation: immediate feedback on blur or submission

## 8.5 Sidebar
**Visual requirements:**
- Persistent on desktop (≥1024px)
- Clearly highlighted active item (background + weight/color)
- Collapsible behavior on smaller screens
- Simple, outlined icons + labels
- Stable, shallow hierarchy
- Group related features together

**Sidebar Rules:**
- Active navigation item must have a clear visual state
- Icons aligned with text
- Consistent spacing and padding

## 8.6 Badges & Status
**Visual requirements:**
- Consistent shape, padding, and semantic coloring
- Easy to scan
- Do not make every status equally loud
- Use badges, labels or indicators where status needs to be quickly understood

**Status colors:**
- Success: Green
- Error/Destructive: Red
- Warning: Amber/Yellow
- Info: Blue
- Neutral: Gray

## 8.7 Icons
**Visual requirements:**
- Simple, outlined, consistent style (Lucide recommended)
- Aligned with text (same baseline, proper spacing)
- Never decorative only
- Icon-only buttons require tooltips
- Consistent sizing across the application
- Communicates meaning, not just decoration

---

# SECTION 9: INTERACTION & STATE VISUALS

## 9.1 Required States for Every Interactive Element
- **Default** - Normal state
- **Hover** - Mouse over state
- **Focus** - Keyboard focus (clearly visible for accessibility)
- **Active / Selected** - Current selection
- **Disabled** - Unavailable state
- **Loading** - Processing state (where applicable)

## 9.2 Specific Interaction Patterns

| Action | Visual Treatment |
|--------|------------------|
| **View** | Modal (centered dialog) |
| **Edit / Create** | Right Side Sheet |
| **Destructive** | Confirmation modal |
| **Feedback** | Toast (success/error/warning/info) |
| **Loading content** | Skeleton loaders (never centered spinners for page content) |
| **Empty state** | Icon + message + CTA |
| **Zero results** | Different message from true empty state |
| **Error state** | Message + Retry button |

## 9.3 Tooltip Rules
- Tooltips on **all icon-only actions**
- Tooltips on **truncated text**
- Tooltips on **hover**, not click
- Clear, concise content

## 9.4 Toast/Notification Rules
- Temporary (auto-dismiss after 3-5 seconds)
- Position: Top-right or bottom-right (consistent)
- Success: Green, Error: Red, Warning: Amber, Info: Blue
- Include action where appropriate (e.g., "Undo")
- Do not rely only on color to communicate system state

---

# SECTION 10: RESPONSIVE BEHAVIOR

## 10.1 Breakpoints

| Device | Breakpoint | Layout Behavior |
|--------|------------|-----------------|
| **Desktop** | ≥1024px | Full layout, persistent sidebar, multi-column where useful |
| **Tablet** | 768-1023px | Collapsed or narrower sidebar, adapted controls |
| **Mobile** | <768px | Single column, hidden sidebar + trigger, touch-friendly targets (min 44×44px), reorganized actions, mobile-appropriate table alternatives |

## 10.2 Responsive Rules
- **Never** simply scale down a desktop layout - reorganize
- Reorganize information based on available space
- Mobile: appropriate table alternatives or horizontal scroll with care
- Mobile: floating action button where appropriate
- Touch targets: minimum 44×44px on touch devices
- Collapsed navigation on mobile with visible trigger/hamburger menu

---

# SECTION 11: DASHBOARDS

## 11.1 Dashboard Purpose
Dashboards should prioritize **actionable information** and answer clear user questions.

## 11.2 Dashboard Elements (Use Only When Meaningful)
- KPIs where meaningful (trend, comparison, breakdown, progress)
- Trends where useful
- Alerts and notifications
- Recent activity
- Tasks and quick actions
- Relevant breakdowns
- Status indicators

## 11.3 Dashboard Rules
- Metrics should provide useful context and, where appropriate, drill down into underlying records
- Do not fill dashboards with decorative widgets
- **Do not add charts** simply to make the dashboard look more advanced
- Every visualization should answer a meaningful user question
- No charts, graphs, or data visualizations unless explicitly needed for the user task

---

# SECTION 12: SEARCH & FILTER UI

## 12.1 Search & Filter Requirements
- Make search and filters easy to discover without overwhelming the page
- Show active filters clearly
- Allow users to:
  - Understand active filters (visual indicators)
  - Remove individual filters (clear "X" button)
  - Clear all filters (one-click)
  - Access advanced filtering when necessary (progressive disclosure)

## 12.2 Filter Rules
- Use progressive disclosure for advanced filtering
- Apply filters in real-time or with explicit "Apply" button (consistent)
- Show count of results after filtering
- Remember user's filter preferences where appropriate

---

# SECTION 13: LOADING, EMPTY & ERROR STATES

## 13.1 Loading States
**Use skeleton loaders for:**
- Tables
- Cards
- Lists
- Content areas

**Use spinners for:**
- Button actions (inline)
- Background operations
- Modal/sheet loading

**Rules:**
- Prefer skeleton loaders over centered spinners
- Do not leave users uncertain whether an action is processing
- Show appropriate loading state immediately on user action

## 13.2 Empty States
**Must communicate:**
1. What is empty
2. Why it may be empty, where useful
3. What the user can do next

**Visual requirements:**
- Short explanation
- Relevant CTA (primary action)
- Appropriate visual treatment (icon + message)
- Do not use decorative artwork unless it contributes to the experience

## 13.3 Error States
**Must include:**
- Clearly explain the problem
- Avoid unnecessary technical language
- Tell the user what to do
- Provide Retry where appropriate
- Preserve entered data where possible

**Avoid generic messages like:**
- "Something went wrong."
- "An error occurred."

---

# SECTION 14: ACCESSIBILITY (VISUAL)

## 14.1 WCAG 2.2 AA Requirements
- **Contrast**: Minimum 4.5:1 for normal text, 3:1 for large text
- **Focus**: Visible focus rings on all interactive elements
- **Color**: Do not rely on color alone to convey meaning
- **Target Size**: Sufficient touch targets (min 44×44px for touch)
- **Structure**: Proper visual structure for screen readers (semantic heading order, labels)
- **Keyboard**: All functionality available via keyboard
- **Labels**: Proper labels for all form elements and interactive components

## 14.2 Accessibility Rules
- Visible focus states (ring or outline)
- Proper semantic HTML (heading order, landmarks)
- ARIA labels where needed
- Keyboard navigable
- Form errors announced to screen readers
- Consistent navigation and wayfinding

---

# SECTION 15: CONTENT & REALISM

## 15.1 Content Requirements
- Use **realistic, internally consistent sample data**
- **Avoid**: Lorem ipsum, generic "John Doe", random numbers
- Labels and microcopy must be concise and professional
- Maintain consistent terminology throughout the product
- Use meaningful, context-appropriate content

## 15.2 Content Rules
- Truncate long text with ellipsis + tooltip
- Never let text overflow or break layout
- Use appropriate abbreviations where standard

---

# SECTION 16: VISUAL RESTRAINT (STRICT)

## 16.1 Do NOT Add:
- **Gradients** used for decoration
- **Heavy shadows** or glow effects
- **Excessive badges** or status chips
- **Decorative illustrations** or empty-state artwork unless truly helpful
- **Charts or graphs** unless the requirements explicitly need them
- **Extra cards, tabs, or panels** that do not serve hierarchy or grouping
- **Random animations** or micro-interactions that do not aid understanding
- **Decorative lines** without functional purpose
- **Unnecessary icons** without meaning
- **Bling or ornamentation** of any kind

## 16.2 Polish Sources
Polish comes from:
- **Hierarchy** - Clear visual importance
- **Spacing** - Consistent and meaningful
- **Alignment** - Clean grid
- **Contrast** - Clear differentiation
- **Consistency** - Unified design language

**Not from ornament, decoration, or excessive visual effects.**

---

# SECTION 17: VISUAL CONSISTENCY

## 17.1 Consistency Requirements
Maintain consistency across:
- Typography (font family, size, weight, line-height)
- Colors (color palette, contrast, semantics)
- Spacing (padding, margin, gap)
- Icons (style, size, alignment)
- Borders (style, width, color)
- Radius (consistent radius family)
- Buttons (hierarchy, styling, states)
- Inputs (height, padding, focus states)
- Tables (layout, alignment, row height)
- Badges (shape, padding, colors)
- Modals (size, padding, positioning)
- Sheets (size, padding, animation)
- Navigation (sidebar, breadcrumbs)
- Feedback (toasts, validation, loading)

## 17.2 Component Consistency
Components should look like they belong to the same product and design system.

---

# SECTION 18: ACTION HIERARCHY

## 18.1 Action Priority

| Priority | Visual Treatment |
|----------|------------------|
| **Primary** | Strongest visual emphasis (filled button) |
| **Secondary** | Visible without competing (outline/ghost) |
| **Tertiary** | Low-frequency or contextual (in menus) |
| **Destructive** | Visually distinguishable (red) |

## 18.2 Action Rules
- Place actions logically near the data they affect
- Clear visual hierarchy between actions
- Bulk actions must remain disabled until items are selected
- Primary action should be immediately clear
- Avoid excessive buttons in the same area

---

# SECTION 19: MODALS, SHEETS & DIALOGS

## 19.1 Pattern Selection

| Pattern | Use For |
|---------|---------|
| **Modal** | Focused information, short confirmations, compact forms, important decisions |
| **Side Sheet** | Focused editing, supporting contextual information, moderate-complexity forms |
| **Full Page** | Complex forms, detailed records, multi-step workflows, large amounts of information |

## 19.2 Modal Requirements
- Centered on screen
- Dim/overlay background
- Focus trapped inside modal
- Close via X button and Escape key
- Clear title and actions

## 19.3 Side Sheet Requirements
- Slides from right side
- Dim/overlay background
- Focus trapped inside sheet
- Close via X button and Escape key
- Clear title and actions
- Appropriate width (usually 1/3 to 1/2 of screen)

---

# SECTION 20: DESTRUCTIVE ACTIONS

## 20.1 Destructive Action Requirements
- Visually distinguishable (red color, warning icon)
- Use **confirmation modal** for high-impact or irreversible actions
- Clearly communicate the consequence of destructive actions

## 20.2 Alternative Patterns
For reversible actions, prefer:
- Undo
- Archive
- Restore
- Recovery

---

# SECTION 21: SYSTEM FEEDBACK

## 21.1 Feedback Patterns

| Pattern | Use For |
|---------|---------|
| **Toast** | Temporary success, error, warning, informational feedback |
| **Inline Feedback** | Form errors, validation, field-specific problems |
| **Persistent Notifications** | Important events users may need to revisit |

## 21.2 Feedback Rules
- Every meaningful action → immediate feedback
- Do not rely only on color to communicate system state
- Success: positive confirmation
- Error: clear explanation + resolution path
- Warning: attention without blocking
- Info: contextual guidance

---

# SECTION 22: BULK OPERATIONS

## 22.1 Bulk Action Requirements
- Actions apply to selected items
- Selectable items (checkboxes or row selection)
- Clear selection count
- Actions disabled until items selected
- Appropriate confirmation for bulk destructive actions

---

# SECTION 23: DATA DENSITY

## 23.1 Density Guidelines
- Balance readability with information density
- Business interfaces: prioritize efficiency over spaciousness
- Data-heavy screens: medium-to-high information density
- Avoid overly spacious "consumer" layouts

## 23.2 Density Techniques
- Progressive disclosure (show more on demand)
- Clear grouping of related information
- Appropriate whitespace (not too much, not too little)
- Compact controls where appropriate
- Secondary information on demand (expand/click)

---

# SECTION 24: DESIGN FROM USER TASK

## 24.1 Task-First Approach
Before deciding on visual structure, understand:
- Primary user
- Primary goal
- Key information
- Primary action
- Secondary actions
- Data complexity
- Workflow complexity

## 24.2 Design Principle
The visual hierarchy should reflect the importance of these elements.

**Do not design the page around visual components first** - design around the user's task.

---

# SECTION 25: PRODUCTION-READY DESIGN

## 25.1 Real-World Considerations
The interface should look and behave like a real production SaaS application. Avoid designs that feel like:
- Marketing landing pages
- Concept art
- Decorative dashboards
- Dribbble-style mockups
- Artificial AI-generated interfaces

## 25.2 Robustness Requirements
The design should remain effective when:
- Text becomes longer
- Record counts increase
- Users have different permissions
- Errors occur
- Data is missing
- Users return to previous screens
- The application is used repeatedly

---

# SECTION 26: DO NOT INVENT REQUIREMENTS

## 26.1 Requirement Rules
Do not add visual elements simply because they are common in SaaS products.

Do not automatically add:
- KPI cards
- Charts
- Tabs
- Filters
- Sidebars
- Cards
- Illustrations
- Badges
- Secondary navigation

**unless they support the requirements, information architecture, or user task.**

## 26.2 Simplicity Principle
Use the simplest visual solution that communicates the required information effectively.

---

# SECTION 27: OUTPUT REQUIREMENTS

## 27.1 Implementation Requirements
When generating a UI prototype or HTML implementation:

- **Complete**: Self-contained HTML file
- **Previewable**: Opens directly in browser
- **Realistic**: Use realistic sample data
- **Functional**: Make relevant interactions functional
- **States**: Include loading, empty, and error states
- **Feedback**: Include relevant success feedback
- **Navigation**: Include working navigation where required
- **Search/Filters**: Include working search/filter interactions where required
- **Components**: Include appropriate modals, sheets, confirmations and tooltips
- **Responsive**: Include responsive behaviour
- **Consistent**: Maintain consistent styling throughout

## 27.2 Required Demonstrations
Must demonstrate:
- Correct Shadcn-style components
- Proper visual hierarchy and density
- Sidebar with active state
- Table with sticky header, hover, selection
- Search + Filters visually present
- Modal (View) + Side Sheet (Edit) + Confirmation
- Toasts + Tooltips
- Skeleton, Empty, and Error states
- Responsive behavior
- Realistic data
- No decorative noise

## 27.3 Feature Support
- **Bulk actions** disabled until selection
- **KPIs** only when they meaningfully support the user's task
- **Infinite scrolling** for data lists where appropriate
- **Breadcrumbs** on inner pages

---

# SECTION 28: FINAL VISUAL QUALITY CHECK

## 28.1 Quality Checklist

Before completing the design, verify:

| Category | Check |
|----------|-------|
| **Purpose** | Is the primary purpose immediately clear? |
| **Hierarchy** | Is the visual hierarchy obvious and intentional? |
| **Primary Action** | Is the primary action easy to identify? |
| **Secondary Actions** | Are secondary actions appropriately de-emphasized? |
| **Scannability** | Is the information easy to scan? |
| **Balance** | Is the layout balanced? |
| **Density** | Does density feel professional (not sparse, not cramped)? |
| **Spacing** | Is spacing consistent? |
| **Components** | Are components visually consistent? |
| **Decoration** | Is unnecessary decoration removed? |
| **Color** | Is color usage restrained? Neutrals dominant? |
| **States** | Are interactive states visible and consistent? |
| **System** | Do components look like they belong to the same design system? |
| **Content** | Does it work with realistic/long content? |
| **Responsive** | Does it work responsively? |
| **Accessibility** | Is it accessible (contrast, focus, labels)? |
| **Feedback** | Are loading, empty, and error states considered? |
| **Production** | Does it feel like a real B2B SaaS product? |

---

# SECTION 29: SUMMARY OF KEY REQUIREMENTS

| Element | Requirement |
|---------|-------------|
| **Framework** | Tailwind CSS + Shadcn/ui patterns |
| **Font** | Inter |
| **Theme** | Shades of Black (#0f172a) as primary theme |
| **Colors** | Max 3 (Black shades + Blue accent) |
| **Components** | Cards, Tables, Sidebar, Modals, Sheets, Toasts |
| **Tables** | Sticky header, hover, search + filters above |
| **Scrolling** | Infinite scrolling preferred over pagination |
| **Responsive** | Desktop (≥1024px), Tablet (768-1023px), Mobile (<768px) |
| **States** | Skeleton, Empty, Error |
| **Interactions** | View=Modal, Edit=Sheet, Confirm=Modal |
| **Feedback** | Toasts for all actions |
| **Content** | Realistic, professional, consistent terminology |
| **Accessibility** | WCAG 2.2 AA minimum |

---

# SECTION 30: FINAL INSTRUCTIONS

## 30.1 Design Philosophy Summary
- **Calm, clean, structured, professional, trustworthy**
- **Support the user's task, never compete with it**
- **Restraint over decoration**
- **Consistency over novelty**
- **Production-quality over concept**

## 30.2 Execution Rules
1. Follow all visual principles strictly
2. Use Shadcn/ui patterns exactly
3. Maintain consistency across all components
4. Test with realistic content
5. Verify accessibility
6. Ensure responsive behavior
7. Polish through hierarchy, spacing, alignment, and contrast
8. Remove unnecessary decoration
9. Make it look like a real B2B SaaS product
10. Do not invent requirements

---

*End of Comprehensive Visual Design System Prompt (v3)*

---

# APPENDIX: QUICK REFERENCE

## A. Color Palette Reference
- **Background**: `#ffffff`, `#f8fafc`, `#f1f5f9`
- **Surface**: `#ffffff`, `#f8fafc`
- **Primary (Black)**: `#0f172a`, `#1e293b`, `#334155`
- **Accent (Blue)**: `#3b82f6`, `#2563eb`, `#1d4ed8`
- **Success**: `#22c55e`, `#16a34a`
- **Error**: `#ef4444`, `#dc2626`
- **Warning**: `#f59e0b`, `#d97706`
- **Info**: `#3b82f6`, `#2563eb`
- **Border**: `#e2e8f0`, `#cbd5e1`
- **Text**: `#0f172a`, `#334155`, `#64748b`, `#94a3b8`

## B. Typography Scale Reference
- **Page Title**: 2xl (24px) - 3xl (30px) / bold
- **Section Heading**: xl (20px) / bold
- **Card Title**: lg (18px) / semibold
- **Body**: base (16px) / regular
- **Helper/Description**: sm (14px) / medium
- **Caption/Meta**: xs (12px) / regular

## C. Spacing Scale Reference
- **Tight**: 2px, 4px, 6px, 8px
- **Moderate**: 12px, 16px, 20px, 24px
- **Generous**: 32px, 40px, 48px, 64px

## D. Component Reference
- **Border Radius**: `rounded-md` (6px) or `rounded-lg` (8px) consistently
- **Button Height**: 36-44px
- **Input Height**: 36-44px
- **Card Padding**: 16-24px
- **Modal Width**: 480-640px
- **Sheet Width**: 480-640px

---

*This document is a superset of design requirements from multiple AI design systems. Follow all sections for a complete, production-ready design implementation.*
