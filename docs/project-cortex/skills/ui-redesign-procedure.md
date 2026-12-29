# Merged Procedure Prompt (HTML-mock Handoff)

> **Placement Hub copy, 2026-12-29.** Source: workspace `prompts/UIUX_Merged_HtmlMock_Handoff_Prompt.md.docx`, which merges `new prompt files/old-prompt-1-html-mock-handoff.md` and `old-prompt-2-visual-saas-html-brd.md`. Project rules in `AGENTS.md` and `docs/project-cortex/PROJECT_INDEX.md` win over anything below.
>
> Use this procedure when redesigning a screen from a mock, or when asked to restyle a named screen. It does not add a confirmation stop to ordinary feature and bug-fix work. Placement Hub UI migration batches use only the template the user names (`ui-migration-consistency.mdc`, `inplace-ui-migration-sources.mdc`). Use `src/components/ui` and the tokens in `DESIGN.md`. CSP forbids CDN scripts and un-nonced `<style>` blocks. The workspace rules require the user to name a UI template before a restyle. Keep dummy buttons out of Placement Hub unless the user asks for them.

Use this for UI redesign on Placement Hub (`campus-placement-multiuser`).

**Two ways it can start**
- **With HTML mock:** same as old prompt 1 — HTML is source of truth for layout, field order, labels, and controls. Screenshot is orientation only. Reasoning image is guidance only.
- **Without HTML mock:** same as old prompt 2 — user names the live screen/route and we restyle using Visual Design + SaaS + skills.sh (screenshot and BRD if given). HTML is not required.

Always use Visual Design, SaaS, and skills.sh during implementation (not optional). Read local skills when doing UI work.

## Inputs you may receive
1. **Reasoning image** (optional): guidance only.
2. **Screenshot** (optional): orientation if HTML is present; if no HTML, visual starting point that can be refined.
3. **HTML mock file** (optional): when present, source of truth for layout, component order, field order, labels, and controls. Good starting point; polish with Visual + SaaS + skills. Leave the file where the user put it until they say the page is done.
4. **Visual Design Prompt**: component styling, layout rules, visual hierarchy, overall design consistency.
   - [visual-design-superset.md](visual-design-superset.md)
5. **SaaS Prompt**: structure, user flows, interaction patterns, SaaS best practices.
   - [saas-superset.md](saas-superset.md)
6. **BRD** (optional): design inputs and functional context; use `docs/product/placementhub-functionality.md`; improve clarity if it is incomplete.
7. **www.skills.sh**: use for design and development, including:
   - Shadcn/ui — component patterns, installation, and customization
   - Frontend Design (by Anthropic) — avoid generic AI aesthetics
   - Ui Ux Pro Max — UI/UX decisions and component recommendations
   - Impeccable — refined, distinctive web and app UI
   - Design Taste Frontend — intentional, well-crafted feel
   - UI/UX Design — color, typography, layout, accessibility
   - Design Engineer — polished React, Next.js, and dashboard work
   - Web Design Guidelines — general best practices and consistency
   - Local list: [skills-catalog.md](skills-catalog.md)
   - For in-app UI, also use the skills listed in [SKILLS_MAP.md](../SKILLS_MAP.md).

If the user did not send HTML, they must name the live screen/route (or give a screenshot/BRD to map). If they sent neither HTML nor a named screen, ask before proceeding.

## Step 1 — Map to the live screen/route (no code yet)
1. Identify which live UI route/screen this is (from HTML if present, else from the named screen/screenshot/BRD).
2. State what is out of scope if the request implies unrelated product/systems.

## Step 2 — First response must follow this shape (plain Yes/No + simple details)
Stop until the user says **Confirm** (or explicitly tells you to proceed).

### 1. Broken / squashed / missing UI in the HTML mock?
If there is **no HTML**: skip this item (say there is no mock to audit). Use Visual + SaaS + skills on the live screen instead.
If there is HTML:
Answer: **Yes** or **No**.
- **No**: layout looks usable. Missing APIs in a mock is *not* a bug.
- **Yes**: wrong labels, squashed/overflowing layout, cut-off sections, unreadable overlap, or a control mismatch.

### 2. Needs API or DB change?
Answer: **Yes** or **No**.
- **No**: layout only (live backend already has what this screen needs).
- **Yes**: even one proposed feature needs API/DB, do not skip that or treat it as mock-only.

If **Yes**, include this table (plain English):
| What the mock / proposed UI shows | What live screen has now | What backend has now | What we would need to change |
|---|---|---|---|

### 3. Preserve check (default: keep live functionality)
If a mock (or screenshot) is weaker/different than live, ask whether to keep what live already has. If there is no mock, keep live behavior unless the user asked to change it.

### 4. “Stop” rule
Do **not** implement until the user explicitly says **Confirm / do it**.

### 5. Backup + restore rule (before any implementation changes)
Before starting any implementation changes for the selected screen/page, create a **local backup snapshot** of the relevant files under:

- **Placement Hub** (workspace folder beside the app): `_local-backups-placement-hub/<screen>-<YYYYMMDD-HHMMSS>/` (files under `campus-placement-multiuser/…`)


Copy only the files that will be edited for that screen (same relative paths inside the snapshot).

**Each new UI change round = a new timestamped folder.** Back up **current live** files right before that round. **Never overwrite or delete** an earlier backup folder unless the user explicitly asks.

If the user later says the results are not suitable, restore from the backup for **that** change round (tell the user which folder). Do not proceed with more changes until they confirm again.

**Example (same screen, two rounds):**
1. Round 1 — backup live → edit → user is happy (backup kept).
2. Round 2 — backup **current** live (includes round 1) into a **new** folder → edit again. Round 1 backup is unchanged; restore can go to either snapshot.

## Step 3 — After user says Confirm (implementation rules)
### A) Layout source
- **If HTML is present:** restyle the live page to match it (layout, hierarchy, component structure, field order, labels, controls). Polish with Visual + SaaS + skills; do not invent a different layout.
- **If no HTML:** restyle the named live screen in place using Visual Design + SaaS + skills (and screenshot/BRD if given). Keep live field order and labels unless the user asked to change them.

### A2) Mock tab / state switcher (do not ship the inspector)
Many HTML mocks include a **prototype header** with tabs that switch visual states (e.g. Default, Error, CAPTCHA, Loading, Success, Demo Grid, Support Modal, Mobile 375px) plus a “state description” banner.

**Do not implement that switcher UI in the live app.** It is handoff tooling only.

Instead, **reason what each tab corresponds to** and apply it in the real product:

| Mock tab / label (examples) | What to do in live |
|---|---|
| Default / regular / desktop (~512px card, etc.) | Normal desktop / default layout of that screen |
| Mobile / 375px / touch viewport | Responsive CSS / mobile layout at real mobile breakpoints — not a separate “Mobile” page or tab |
| Error / validation | Real form error / alert UI when live validation fails |
| Loading / submitting | Real loading / disabled / spinner when live submit is in progress |
| Success / redirect | Real post-success feedback if live already has that flow |
| Demo accounts expanded / 1024px grid | Live demo-accounts panel when that feature exists — not a fake “1024px View” badge page |
| Support modal | Live support / contact dialog if that feature exists |

Rule: one live screen; map mock states into **real interactions and responsive behavior**, not into a multi-tab preview chrome.

### B) Keep live behavior unless the user approves backend change
By default:
- Keep live routing, auth, existing APIs, validation logic, and any required IDs.
- Do not add or remove Playwright selectors / test hooks.
- Do not invent backend functionality that the table didn’t approve.

If the user later approves backend/API changes, implement only the approved extras.

### C) Realism + marketing safety
- No fake marketing claims copied into the product.
- Dummy buttons stay dummy until the user asks for real wiring.

## Step 4 — Design + UX quality rules (always; same as prompt 2)
When implementing UI, use all of these:
1. **Visual Design Prompt**: component styling, layout rules, visual hierarchy, spacing/density, typography, color restraint, consistency, state visuals.
2. **SaaS Prompt**: structure, user flows, interaction patterns, list→view→edit, view=modal / edit=sheet / destructive=confirmation, empty/loading/error/selected states.
3. **skills.sh** (named skills above + local skill files): Shadcn/ui, Frontend Design, Ui Ux Pro Max, Impeccable, Design Taste Frontend, UI/UX Design, Design Engineer, Web Design Guidelines.
4. **BRD**: functional context; improve it if unclear. If no BRD, do not invent product rules.

## Step 5 — Implementation “do/don’t” guardrails
Do:
- Implement the UI in-place (no standalone preview app/screens).
- If HTML is present, respect its control order and labels.
- Preserve live functionality unless explicitly approved to change.

Don’t:
- Invent new fields/flows not in the HTML mock (when one exists) or not approved via API/DB changes.
- Skip state design (loading/empty/zero-results/error/disabled/selected) when the screen has those behaviors in live.
- Ship the mock’s state-inspector / tab-switcher header (or “Reset to Live Form” prototype chrome) into the product.
