# Staff products: filters in a modal window, Image column header (requirements)

Issue: #1788. Page: `/staff/products`.

R1. The page renders no filter sidebar column and no collapsed-state bar ("Show filter sidebar",
    "Filters hidden to maximise table space" are gone). The product area takes the full width at
    every screen size.

R2. A **Filters** button sits in the Quick views row at every screen size. When filters other than
    the default are applied it shows their count, as the old toggle did.

R3. Pressing **Filters** opens a modal: an overlay, `role="dialog"`, `aria-modal="true"`, named by a
    "Filters" heading, styled like the image quick view. Focus moves into it; **Close**, **Cancel**
    and Escape close it and return focus to the Filters button.

R4. The dialog holds the existing filter form unchanged — status, category, brand, restriction,
    stock, needs attention, sort, per page — submitting with GET to `/staff/products` and keeping
    the search term. Its footer has **Apply filters**, **Cancel**, and **Clear all** when anything
    is filtered (linking to `/staff/products`).

R5. Closing without applying changes nothing: reopening shows the values currently in the URL.

R6. When anything is filtered, a line beside the Filters button lists what is applied, in words
    (for example "Category: Rice & Grains · Brand: Tilda · Search: “rice”"), with **Clear all**. It
    uses names, never ids. Sort and per page are not listed.

R7. The `staff_products_filters_collapsed` preference is no longer read or written.

R8. The thumbnail column header reads **Image** (was **Photo**).

R9. The staff guide describes the Filters button and dialog, and the Image column. `CHANGELOG.md`
    has a #1788 entry.

R10. `npm run lint`, `typecheck`, `format:check` and `npx vitest run --maxWorkers=4` are green;
     `tests/staff-products-sidebar-layout.test.ts` is updated to the new layout, and a component
     test covers R2–R5.

R11. (Owner report after the staging merge, 2026-11-30: "model dialog is not opening properly on
     mobile".) At phone widths (360 and 390 px) the page is no wider than the screen, and the
     Filters dialog, the image quick view, the bulk confirm and the bulk price dialogs open fully
     on screen — as a bottom sheet below `sm`, no taller than the visible screen (`dvh`), with the
     page behind not scrolling. The bulk bar wraps instead of widening the page.
