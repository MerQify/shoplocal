---
id: staff-image-review-bulk-price
title: "Staff products: image quick review, bulk price rules, confirm before apply (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-11-29
visibility: internal
summary: "/staff/products gets a thumbnail column, a quick-view dialog to approve or replace an image from the gallery or AI, a 'needs image review' filter, bulk price rules (set, ± amount, ± %) for selected or all filtered items, and a confirm step before every sticky-bar change."
tags: [staff-panel, images, pricing, bulk-actions, p10]
related: ["#1786", "#1523", "#1211", "#1701", "#1669"]
---

# Staff products: image quick review, bulk price rules, confirm before apply (plan)

Closes **#1786**. The owner approved the proposal in chat on 2026-11-29, and added price rules for
both the selected items and all items ("+10%" overall and for the selected items, along with a
plain price update).

## Why

On 2026-11-29 a one-off run gave about 300 production products an AI-generated image. Each one is
flagged `imageNeedsReview`, and some are visibly wrong: "Tuna" shows a different fish, "Tilapia
Fillet" shows a whole fish, and "Headless" prawns have heads. Today staff can only find and fix
these by opening each product's own page. `/staff/products` shows no image at all, only an "Image
Review" badge.

The sticky bulk bar (`components/staff/StickyBulkActionBar.tsx`) can change status and category,
quantity, low-stock level, and labels and visibility. It cannot change price. Only status and
category previews before writing (#1211); the other actions write at once. That is risky for a
multi-row change the user cannot see in full.

## Scope (this slice)

1. **Thumbnail column** on `/staff/products`. The list query already loads the primary image
   (`primaryImage`, `lib/repositories/products.ts`). The URL is composed server-side with
   `composePublicUrl(CDN_BASE_URL, storageKey)`, as `app/(admin)/staff/products/[id]/page.tsx`
   already does.
2. **Quick-view dialog** (`components/staff/ProductImageQuickView.tsx`), opened from the
   thumbnail. It offers three things, all reusing existing server actions:
   - **Approve:** `approveProductImage` in `features/admin/product-image.ts`.
   - **Choose from gallery:** `searchLibraryAction` and `assignToProductAction` in
     `features/admin/image-library.ts`, with mode `primary`. This includes the existing
     browser-conversion `needs_conversion` → `finalizeProductAssignAction` path.
   - **Generate with AI:** `generateAiImageAction`. The vendor's AI budget applies, the same as on
     the image library page. The result is a hub asset in `PENDING_REVIEW`. Approving a hub asset
     is ADMIN-only (`approveImageLibraryAsset`), so only an ADMIN gets "Use this image", which
     approves the asset and then assigns it as primary. A STAFF user is told the image is waiting
     in the gallery for an admin.
3. **Filter** "Image needs review": `needs=review` → products with `imageNeedsReview = true`.
4. **Bulk price** in the sticky bar. The pure rule maths lives in `lib/bulk-price.ts`. Modes:
   - set to a price;
   - increase or decrease by £;
   - increase or decrease by %.

   Percentages round half-up to the penny. The rule applies to **the selected items** or **every
   item matching the current filters** (re-resolved on the server from the same query the page
   used, never from a client-sent list), capped at 2,000 items.

   Writing works like this:
   - **Preview** computes the plan from the database and writes nothing.
   - **Apply** carries the product ids and each item's previewed current price.
   - The repository (`bulkSetProductPrices`, one interactive transaction on `getPrismaWs()`)
     recomputes each item's new price from the database. It refuses the whole apply if any item's
     price changed since the preview.
   - It recomputes `unitPricePencePerBaseUnit` exactly as `updateProductForVendor` does, and marks
     `basePrice` as manually edited.
5. **Confirm before every sticky-bar change.**
   - Quantity, low-stock level, and labels and visibility get a confirmation dialog
     (`components/staff/BulkConfirmDialog.tsx`). It is built from the row data the page already
     passes to the bar (`products`). It shows the count and each item's current → new value, and
     has Apply and Cancel. The existing server actions run only on Apply.
   - Status and category keep their existing server preview (#1211).
   - Price uses the server preview described in item 4.

## Decisions made here (owner may override at spec approval)

- **Was-price (`originalPrice`).** If an item has a was-price and its new price is equal to or
  higher than it, the was-price is cleared, because a "was £2, now £2.50" offer would be false.
  The preview shows "offer ends" on those rows. In every other case the was-price is kept.
- **A result of £0.00 or less, or more than £100,000.00**, skips that item. It is listed under
  "will be skipped" and the rest still apply. A typed price or amount must be £0.01–£100,000.00.
  A percentage must be 0.1–500, and 0.1–99.9 for a decrease.
- **Price tiers, promotions and bundles** are not changed by a price write. At spec approval the
  owner asked to be warned whenever a change touches any of them, so the preview names each
  affected item's offer, multibuy, promotion or bundle (R12a). It flags a multibuy that would no
  longer be a saving. The warnings never block Apply.
- **"All matching filters" is available only for price.** The other actions act on the selection
  (the current page), as they do today.

## Deliberately excluded

- A price change history or audit table. There is no price audit model today, and adding one is a
  schema change worth its own slice.
- Scheduled or temporary prices (offers with dates).
- Rounding to price points (for example ending in .99).
- New image sources. The product edit page is unchanged.
- Bulk image actions. The quick view acts on one product at a time.

## Open items carried forward

- None blocking. The production review of the 2026-11-29 AI images is operational work that this
  slice enables. It is not part of the slice.
