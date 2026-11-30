# Staff products: filters in a modal window, Image column header (build notes)

Built in the worktree `E:\GitRepositories\aheed-wt-1788` on branch
`feature/1788-staff-filters-modal`, with a `node_modules` junction to the main checkout. No schema
change.

## What changed and why

- `components/staff/ProductCatalogLayout.tsx` no longer renders an `<aside>`, a collapse bar or a
  `localStorage` preference. The product area is one full-width column. `FilterToggleBtn` (now
  labelled **Filters**, visible at every width) opens a dialog that mirrors `ProductImageQuickView`:
  overlay, `role="dialog"`, `aria-modal`, `aria-labelledby` on the "Filters" heading, Close focused
  on open, Escape and Cancel close and refocus the button.
- The page still passes its GET filter form as the `sidebar` prop; the dialog mounts it only while
  open, so `defaultValue`s come from the URL on every open (R5) with no client state.
- `app/(admin)/staff/products/page.tsx` builds `appliedFilters` (status, category and brand names,
  restriction, stock, needs, search) and renders it beside the Filters button with a Clear all
  link. The Photo header reads Image.

## Decisions taken during the build

- **The prop is still called `sidebar`** to keep the page diff small; the component comment says it
  is now the dialog body.
- **Clear all appears twice** (summary line and dialog header): one is reachable without opening
  the dialog, the other where the filters are edited.
- **A category or brand id that no longer resolves** (for example a deleted brand in an old link)
  is left out of the summary rather than shown as an id; the count badge still counts it.

## Deviations from the spec

None.

## Known-shaky areas

- Not yet checked in a rendered page: the dialog's height on a phone with the full form, and the
  summary line wrapping beside the quick views on a narrow screen.

## Fix after the staging merge (2026-11-30, R11)

- **Root cause:** the product table holds `sr-only` labels, which are `position: absolute`. Their
  scroller (`overflow-x-auto`) was not positioned, so they anchored to `<body>` at the table's
  right edge (x = 932 at a 390 px phone). The page's layout width became 932 px, and every
  `fixed inset-0` overlay centred its dialog in that width, off the right of the screen. This
  predates #1788; the photo quick view from #1786 was affected the same way.
- **Fix:** the scroller is `relative overflow-x-auto`. Proven by injecting `table{display:none}`
  (page became 390 px) and then `table{position:relative}` (also 390 px) before changing code.
- **Also:** the four dialogs are a bottom sheet below `sm` with `max-h-[90dvh]` (Safari 15.4
  supports `dvh`, the browser floor), the page behind is locked by `useBodyScrollLock`, the
  Filters header stays in view, and the bulk bar's forms wrap.
- The worktree got its own `npm ci`: OpenNext's preview build cannot symlink through a
  `node_modules` junction (`EPERM`). The workerd and esbuild install scripts were run by hand
  because npm's `allowScripts` skipped them.
