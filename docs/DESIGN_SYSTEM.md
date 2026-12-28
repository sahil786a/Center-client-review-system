# CCRS-F002 — Frontend design system

Run `npm run dev` from frontend/ and open [the component showcase](http://localhost:5173/dev/components). The lazy import and route are gated by Vite's DEV flag. Production uses the existing Not Found fallback. The examples use local state and no API calls.

## Design tokens

Tailwind v4 exposes the variables in `src/styles/global.css` through its static theme. Prefer semantic utilities such as `bg-surface`, `text-text`, `border-border`, `rounded-ui` and `h-control`.

| Color | Value | Use |
| --- | --- | --- |
| primary, text | #18181B | Main actions and body copy |
| background | #FAFAFA | Page canvas |
| surface | #FFFFFF | Cards and dialogs |
| border | #E4E4E7 | Dividers |
| muted | #71717A | Secondary text on white and control borders |
| success | #16A34A | Positive indicators |
| warning | #D97706 | Attention indicators |
| danger | #DC2626 | Destructive actions and errors |
| information | #2563EB | Information and focus outlines |

Use darker text on tinted badges and muted backgrounds. Include a meaningful text label with every status. Inter uses a locally available installation and falls back to system-ui and sans-serif. No external font request is made.

| Variable | Dimension | Utility |
| --- | ---: | --- |
| --radius-ui | 8px | rounded-ui |
| --spacing-sidebar | 248px | w-sidebar |
| --spacing-header | 64px | h-header |
| --spacing-control | 40px | h-control |
| --spacing-row | 52px | h-row |
| --spacing-content | 24px | sm:p-content |

Use smaller padding on narrow screens and allow actions to wrap. Sidebar and header dimensions are reserved for future layouts.

## Components

Import from the corresponding module under `src/components/ui/`.

| Module | Components | Usage |
| --- | --- | --- |
| controls | Button, Spinner | Default button type is button. Choose primary, secondary, outline, ghost or destructive. Loading disables interaction and exposes busy state. Provide accessible names for icon buttons. |
| controls | FormField, Input, Textarea, Select | Spread generated attributes onto the control to associate its label, hint and error. Use native option children. |
| controls | Checkbox, Switch, SearchInput | Wrap binary controls in labels. Switch uses a native checkbox with switch semantics. Supply the search label even when using a placeholder. |
| display | Card, StatCard, Badge | Pass a label and value to StatCard. Badge variants are neutral, success, warning, danger and information. |
| display | Table, Pagination | Supply a caption, native table sections and scoped headers. The table scrolls horizontally. Pagination is controlled, starts at page 1 and hides for zero or one page. |
| display | PageHeader, Breadcrumb | Use one page heading. Supply optional actions and ordered breadcrumb items with label and to. The last item marks the current page. |
| display | Skeleton, EmptyState, ErrorState | Skeleton is decorative. Provide a visible or announced loading status. Use a description and optional action for empty results or failures. |
| overlays | Modal, ConfirmDialog | Control open state and handle onClose. Native showModal provides modal focus handling. Escape requests closure. Only the explicit confirmation invokes onConfirm. The caller closes after confirmation. |
| overlays | DropdownMenu, Tooltip | Give menu items distinct labels. Arrow keys, Home and End move focus, Enter or Space selects, Escape returns focus. Tooltip wraps a button and appears on hover or focus. Keep essential guidance visible outside tooltips. |

React Hot Toast is configured once in App. Use short, non-sensitive feedback such as `toast.success('Saved')`. Keep persistent validation messages beside their controls.

## Examples

```tsx
import { Button, FormField, Input } from './components/ui/controls'
import { Badge } from './components/ui/display'
import { ConfirmDialog } from './components/ui/overlays'

<FormField label="Display name" helper="Use a short name." error={nameError}>
  {attributes => <Input {...attributes} name="displayName" required />}
</FormField>

<Button type="submit" loading={saving}>Save</Button>
<Badge variant="warning">Needs attention</Badge>

<ConfirmDialog
  open={confirming}
  title="Discard changes?"
  message="Unsaved edits will be lost."
  confirmLabel="Discard"
  onClose={() => setConfirming(false)}
  onConfirm={() => {
    discardChanges()
    setConfirming(false)
  }}
/>
```

## Verification

Run npm run typecheck, npm run build, npm run lint and npm test from frontend/. Component tests exercise keyboard interaction and callback behavior with jsdom. For visual review, check narrow and desktop widths, keyboard focus, native dialog focus containment and restoration, reduced motion and text zoom in a browser.
