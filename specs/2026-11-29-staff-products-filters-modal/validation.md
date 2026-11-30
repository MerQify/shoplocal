# Staff products: filters in a modal window, Image column header (validation)

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit + E2E | Source test: the layout has no `<aside>` and no "Filters hidden" text. On staging, `/staff/products` shows the table at full width with no sidebar or bar. |
| R2  | Unit | Component test: the Filters button renders with the count badge for a count above 0, and without it for 0. |
| R3  | Unit + E2E | Component test: clicking Filters opens `role="dialog"` with `aria-modal="true"` named "Filters"; Escape and Cancel close it and focus returns to the button. Check by keyboard on staging. |
| R4  | Unit + E2E | Source test: all eight `name=` fields and "Apply filters" are still in the page. On staging, choose a category and press Apply filters: the URL carries `category=` and the list narrows. |
| R5  | Unit | Component test: the dialog body unmounts on close and remounts on open. |
| R6  | E2E | On staging, `?category=<id>&q=rice` shows "Category: <name> · Search: “rice”" and Clear all. |
| R7  | Unit | `grep -rn staff_products_filters_collapsed components app` returns nothing. |
| R8  | Unit + E2E | Source test: the header reads "Image". Visible on staging. |
| R9  | Docs | Guide and CHANGELOG diffs; `npm run kms:validate` exits 0. |
| R10 | Regression | The commands in R10 exit 0. |
| R11 | E2E (local preview) | Headless Chrome with mobile emulation at 360 and 390 px, signed in as a demo admin, on `npm run preview`: `document.documentElement.scrollWidth` equals the width; the Filters dialog and the image quick view have `left: 0` and the full width; the dialog's Apply filters and Cancel are reachable by scrolling it; `body.style.overflow` is `hidden` while it is open and restored after Escape; with one product ticked, the bulk bar fits the width. Source test pins the `relative overflow-x-auto` scroller. |
