# Offer cards: buttons never clipped, equal card heights in rows (validation)

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | `tests/offer-card-layout.test.tsx` renders `BundleCard` and reads `ProductCard.tsx`: neither root carries `h-full`. |
| R2  | Browser | On staging `/categories`, measure every row's card heights at a 160px card width and at desktop width: one height per row. |
| R3  | Unit | The rendered button has `w-full` and `whitespace-nowrap`, and it isn't inside the price block's row. |
| R4  | Unit | The button has `min-h-tap` and `lg:min-h-0`; `tests/tap-targets.test.ts` passes with the new surface. |
| R5  | Browser | Same measurement as R2: the button's right edge is no further right than the card's right edge; `scrollWidth` equals the viewport width. |
| R6  | Unit | With a saving, the badge text equals `savingLabel(regular, total)` and "Save £" is under the price; with no saving, no badge. |
| R7  | Unit | The name and tagline elements carry `line-clamp-2`. |
| R8  | Unit | Items of quantity 4 render "4 items", and a single item of quantity 1 renders "1 item". |
| R9  | Unit | The form has a hidden `bundleId` input, and the label switches on the saving. |
| R10 | Unit | The four commands exit 0. |

## Staging checks

### SC-1: Offer cards fit and line up on a phone

- **Covers:** #1831
- **Prerequisites:** a phone, or a desktop browser's device toolbar set to iPhone SE (375 × 667).
- **Automated tests:** `tests/offer-card-layout.test.tsx`

1. Open https://aheed-staging.merqify.com/categories and scroll to **Value Bundles**.
   *Expected:* each card shows the price, then a full-width **Buy this offer** button on one line,
   with nothing cut off. Cards with a saving show a red "Save £…" badge on the photo.
2. Swipe through the row.
   *Expected:* every card is the same height, and the buttons line up along the bottom.
3. Tap **Buy this offer** on one card.
   *Expected:* the basket gains that offer's items, as before.
4. Scroll to **New Arrivals**.
   *Expected:* the product cards are all the same height too.
