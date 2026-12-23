# `src/components/ui/` — shadcn / AdminCN primitives

Primitives synced from the AdminCN free template (`admincn-free/shadcn-nextjs-admincn-admin-template-free-1.0.0/` in the workspace) by **type-stripping** the `.tsx` sources to `.jsx` and keeping the class names. Built on Base UI (`@base-ui/react`), `class-variance-authority`, `tailwind-merge` (`cn()` in `src/lib/utils.js`). Config: `components.json` at the repo root.

| File | Exports / notes |
|---|---|
| `button.jsx` | `Button`, `buttonVariants` (sizes include `icon-sm` for row actions) |
| `card.jsx` | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` |
| `table.jsx` | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell` |
| `dialog.jsx` | `Dialog`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription` |
| `field.jsx` | `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `FieldSet`, `FieldLegend` |
| `input.jsx`, `input-group.jsx`, `textarea.jsx`, `label.jsx` | Text inputs |
| `select.jsx` | Base UI select (`Select`, `SelectTrigger`, `SelectContent`, `SelectItem`). Use this, not native `<select>`, for filter bars |
| `checkbox.jsx`, `radio-group.jsx` | Choice inputs |
| `tabs.jsx` | `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` |
| `popover.jsx`, `separator.jsx`, `skeleton.jsx`, `alert.jsx` | Misc |
| `badge.jsx` | `Badge`, `badgeVariants` |
| `status-badge.jsx` | `StatusBadge`: plain `<span>` using `badgeVariants` and soft tones (`gray`, `blue`, `indigo`, `green`, `amber`, `red` + `success`/`warning`/`danger`/`info`/`neutral`). Tone defaults to `getStatusColor(status)` |
| `StandardTableIconAction.jsx` | Standard icon button for table row actions |

Tests: `__tests__/badge.test.jsx`.

## Rules

- **Type-strip only.** When re-syncing from AdminCN, remove TypeScript syntax and keep everything else, including class names. Watch for leftover generics: `mergeProps<'span'>(…)` in `badge.jsx` parsed as a comparison and blanked every `Badge` from 2026-08-17 to 2026-12-16 (PH-UI-32). Run the badge test after any sync.
- **Preflight is off** (`src/styles/shadcn.css`), so legacy `globals.css` base styles still apply around these components. Raw `<button>` elements keep browser borders unless reset.
- Base UI must not inject inline `<style>` tags (blocked by the CSP); the root layout sets `CSPProvider disableStyleElements` and the needed CSS lives in `app/component-styles.css`.
- Do not fork a primitive for one page. Extend with `className` or add a variant here so every screen gets it.
