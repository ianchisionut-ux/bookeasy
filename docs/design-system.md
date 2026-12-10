# BookEasy design system

The root layout loads `app/globals.css`, which imports `app/design-system.css`. The same tokens serve the public site, customer account, business dashboard and Super Admin. Business accents in the dashboard and specialized calendar views have their own presentation.

| Foundation | Tokens and defaults |
| --- | --- |
| Brand and text | Manrope, `--brand-*`, `--foreground`, `--foreground-muted` |
| Actions and surfaces | `--action-primary`, `--surface`, `--surface-muted`, `--border-soft`, `--border-control` |
| Size and rhythm | `--font-size-*`, `--line-*`, `--space-*`, `--layout-gutter`, `--layout-gap` |
| Shape and depth | `--radius-control`, `--radius-card`, `--radius-pill`, `--shadow-*` |
| Interaction | `--control-min-height` of 44 px, `--focus-ring`, `--interaction-duration` and safe-area insets |

Use the existing `Button`, `Input`, `Textarea`, `Card`, `Pill` and shared navigation components. For a link styled as an action, use `btn-primary` or `btn-secondary`. Use `ui-page-header` with `ui-page-title` for page headings and `ui-section-title` for section headings. Use `ui-stack` for a single column, `ui-grid` for wrapping cards and `ui-cluster` for wrapping actions.

Use `ui-form-grid` for one column on mobile and two starting at 640 px. Place each control in `ui-form-field` with a visible label and connect help or errors with `aria-describedby` when needed. Use `ui-feedback` with `data-tone` set to `success`, `warning`, `error` or `info`. Announce asynchronous feedback with `role="status"` and errors that require attention with `role="alert"`.

Use `ui-list` and `ui-list-item` for stacked mobile records. Keep wide data tables in `ui-table-scroll`, with a semantic `table` using `ui-table`. Use `ui-dialog` on a native `dialog` opened with `showModal()` and `ui-dialog-actions` for its buttons. Name the dialog, verify keyboard focus and test Escape and the return to its trigger.

Use `ui-safe-inline` and `ui-safe-bottom` for content near device edges, and `ui-touch-target` for small icon controls. Check narrow widths, long labels, visible keyboard focus and reduced motion. Verify that only intended regions such as tables scroll horizontally.
