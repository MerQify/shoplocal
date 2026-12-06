---
id: staff-products-filters-modal
title: "Staff products: filters in a modal window, Image column header (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-11-29
visibility: internal
summary: "/staff/products drops the left filter sidebar and its collapsed-state bar; a Filters button opens the same GET filter form in a modal like the image quick view, an active-filter line shows what is applied, and the Photo column header becomes Image."
tags: [staff-panel, filters, p10]
related: ["#1788", "#1786"]
---

# Staff products: filters in a modal window, Image column header (plan)

**Goal:** the owner asked (2026-11-29, screenshot of `/staff/products`) for the filters to open in a
modal window like the image quick view, so the product table gets the full width, and for the
"Show filter sidebar — Filters hidden to maximise table space" bar to go. Then: rename the **Photo**
column header to **Image**. No schema change, no new dependency.

## What is true today (staging `792c0d5`)

- `components/staff/ProductCatalogLayout.tsx` renders a `lg:w-72` `<aside>` holding the page's GET
  filter form, a collapse button, and — when collapsed — a bar above the table. The collapsed state
  is kept in `localStorage` under `staff_products_filters_collapsed`. Below `lg` the sidebar stacks
  above the table, always open.
- `FilterToggleBtn` sits at the end of the Quick views row, hidden below `lg`.
- The filter form (`app/(admin)/staff/products/page.tsx`) submits with GET; the search form carries
  the filters as hidden fields. Quick views, pagination and #1786's "all matching filters" scope all
  read the URL, not the sidebar.

## Approach

- `ProductCatalogLayout` keeps its name and `sidebar` prop (now the dialog body) but renders no
  column: children take the full width. It provides open/close through context.
- `FilterToggleBtn` becomes **Filters** (with the count badge), visible at every width, opening a
  dialog styled like `ProductImageQuickView` (overlay, `role="dialog"`, `aria-modal`, labelled
  "Filters", Close button focused, Escape closes, focus returns to the button).
- The dialog mounts the same server-rendered form on open, so its `defaultValue`s reset on every
  open — Cancel needs no state.
- The page renders a one-line summary of applied filters beside the button, from names it already
  loads (categories, brands, labels), with **Clear all**.
- The `localStorage` key is removed, not migrated: it only held a layout preference.

## Deliberately excluded

- The storefront `CollapsibleSidebar` on `/search` and `/categories` (separate component, separate
  rules).
- Changing which filters exist, their order, or the URL format.
