---
id: staff-products-save-fixes
title: Staff products — bulk category move, kept edits on a refused save, per-kg net content, optional unit label
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-14
visibility: internal
summary: Make the bulk category move work for products that are already active, keep a staff member's edits when a product save is refused, accept a blank net content amount for kilogram, litre and each, and stop requiring a unit label.
tags: [staff, catalogue, products, bug]
---

# Plan

Issue #1857. The owner reported three faults on the live AFC staff products page on 14 Dec 2026
and asked for them to be investigated, fixed and tested. The request named the scope, so it stands
as the approval.

## Causes found

1. **Bulk move.**
   - `bulkEnableOutcome` (`lib/product-restriction.ts`) returns `NO_CHANGE` for an active product
     whatever the destination category, so the preview counts 0 changes and disables
     **Confirm & Apply**.
   - Apply only writes `categoryId` inside the `ENABLE` update, which matches inactive rows only.
2. **Edits "not saved".** React 19 resets uncontrolled fields when a form action settles. On a
   refused `saveProduct`, `ProductForm` resets to the stored product and the typed edits vanish.
   `CategoryForm` fixed the same thing in #1131.
3. **The net-content message.** A unit with no amount is refused. Staff choose **Kilogram** for
   produce priced per kilogram and leave the amount blank.
4. **The unit label is required.** #1836 blanked 45 live labels on go-live day, so those products
   cannot be saved without inventing a label. This is #1836's item 2 only; its loader items stay
   open there.

## Approach

- **The planner.**
  - Add a `MOVE_CATEGORY` outcome and give `BulkCandidate` a `categoryId`.
  - `planBulkAction` takes an optional destination category, passed to both preview and apply.
  - Apply writes the move with a conditional `updateMany`, matched on active, unrestricted rows in
    this vendor, through the WebSocket client the transaction already uses.
- **`saveProduct`** returns the submitted raw fields on refusal. `ProductForm` renders from them
  and remounts its `<form>` via `key`, as `CategoryForm` does.
- **`parseNetContentFields`** treats a blank amount as 1 for `KILOGRAM`, `LITRE` and `EACH`. For
  `GRAM` and `MILLILITRE` it still refuses, with a message that says why. The `/staff/net-content`
  queue uses the same parser, so it gains the same rule. That page's amount field is pre-filled
  anyway.
- **The unit label.** `unitLabel` becomes optional text, blank saves as `""`, and the input loses
  `required`.

There is no schema change and no migration.

## Out of scope

- A category move without activating. Today's bar only offers the destination with
  **Move to Active**; that stays as it is.
- #1836's loader fixes.
