# Enlarge a promotion's picture; website promotions only (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests. Avoid testing the same behaviour multiple times at different levels unless doing so provides additional confidence.
>
> **The Main Principle:**
> - **Build:** Did we build the component correctly?
> - **Validate:** Does the feature work correctly in the real system?
> - **Release:** Is the complete system safe, reliable, and ready for users?

## Testing Areas

This slice is a UI change plus a one-clause query change. Unit tests cover the query and the
component. A real-browser check (`npm run preview`, because the landing page reads the database)
covers what jsdom cannot: native `<dialog>` focus, layout at phone width, and the no-JavaScript
fallback. Accessibility is checked in that browser run because this slice adds a modal surface.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | `npx vitest run tests/promotions-repository.test.ts --maxWorkers=4` exits 0, and the file contains one test asserting `where` includes `channel: "WEBSITE"` when the argument is passed and one asserting `where` has no `channel` key when it is omitted (`grep -n "channel" tests/promotions-repository.test.ts`). |
| R2  | Unit / static | `grep -n 'listLiveRepo(' lib/promotions-service.ts` prints every call, and each printed line contains `"WEBSITE"`. |
| R3  | Unit | `grep -n 'listLivePromotions(' lib/promotions-checkout.ts` shows a call with exactly four arguments (`prisma, vendorId, now, 10`), and `npx vitest run tests/promotions-checkout.test.ts --maxWorkers=4` exits 0 with the file not modified (`git diff --stat origin/staging -- tests/promotions-checkout.test.ts` prints nothing). |
| R4  | Static | `grep -n '"\?expand"\?:' components/icons/registry.ts` shows `tier: "functional", provider: "lucide", id: "maximize-2"`; `npm run icons:check` exits 0. |
| R5  | Unit | Covered by `tests/promotion-hero-enlarge.test.tsx` (R10): a case with two promotions, one with `imageKey` and one without, asserts one link named `Enlarge picture: <headline>` with the composed CDN URL as `href`, none for the image-less slide, and `tabIndex === -1` on the non-current slide's control. |
| R6  | Unit | Same test file: clicking the control calls `showModal`, and the default navigation is prevented (`fireEvent.click` returns `false`). The dialog has `aria-modal="true"`, `aria-labelledby` resolving to a heading with the headline, an `img` with the expected `alt` and class `object-contain`, the subtitle text, a link with the slide CTA's `href` and text, and a button named `Close picture`. `container.querySelectorAll("dialog").length === 1` with two slides. |
| R7  | Unit + E2E | Unit: the close button and a click on the `dialog` element both call `close`; after the `close` event, `document.activeElement` is the enlarge control. E2E (`npm run preview`, Chrome): open the landing page, Tab to the enlarge control, press Enter, then press Escape. The dialog closes and the focus ring is back on the enlarge control. |
| R8  | Unit | With fake timers: two promotions, open the dialog, advance 6000 ms, and the current slide has not changed. Close and advance 6000 ms: it has advanced. Repeat with Pause pressed first: still not advanced after close. |
| R9  | E2E | `npm run preview`, Chrome DevTools device mode at 375 × 667: open a slide's picture. In the console, `document.documentElement.scrollWidth <= 375` is `true`; the close button's `getBoundingClientRect()` is at least 44 × 44 and a slide's enlarge control's is at least 40 × 40; the whole picture is visible uncropped. |
| R10 | Unit | `npx vitest run tests/promotion-hero-enlarge.test.tsx --maxWorkers=4` exits 0; `grep -n "skip\|todo" tests/promotion-hero-enlarge.test.tsx` prints nothing. |
| R11 | Static | `grep -n "Enlarge picture" docs/shopper-help/shopping-guide.md` and `grep -n "Website Storefront" docs/staff-playbook/staff-tabs-guide.md` each print a line; `git diff origin/staging -- docs/shopper-help/shopping-guide.md docs/staff-playbook/staff-tabs-guide.md` shows `updated:` and `version:` changed in both; `npm run kms:check-generated` exits 0; `npm run kms:assemble:internal` and a Next build in `kms/site-internal` succeed. |
| R12 | Static | `git diff origin/staging -- CHANGELOG.md` shows an entry naming `#1871`. |
| R13 | Gates | `npm run lint`, `npm run typecheck`, `npm run format:check` exit 0; `npx vitest run --maxWorkers=4` (run alone) exits 0; `npm run build` exits 0. CI on the PR is the ground truth. |

## Staging checks

### SC-1: See the whole picture of a promotion

- **Covers:** #1871
- **Prerequisites:** none. Any visitor, signed out, on a phone and on a computer. (The same build also
  deploys to https://aheed-staging.merqify.com/; either host will do.)
- **Automated tests:** `tests/promotion-hero-enlarge.test.tsx`

1. Open https://staging.aheedfoodcentre.co.uk/ on a computer.
   *Expected:* the promotions carousel on the right of the hero. A slide with a picture shows a
   small "enlarge" button at its top-right corner.
2. Press the enlarge button on a slide with a picture (for example "Fresh Meat Sale").
   *Expected:* the page dims and the **whole** picture appears, not cropped, with the
   promotion's headline, text and button below it. The carousel stops moving. **Fail** if the
   picture is cut off at any edge.
3. Press Esc (or the × button).
   *Expected:* the picture closes and the carousel carries on.
4. Repeat steps 2–3 on a phone.
   *Expected:* the picture fits the screen with no sideways scrolling, and the × is easy to tap.
5. Press **Pause** on the carousel, open a picture, then close it.
   *Expected:* the carousel stays paused.

### SC-2: Only website promotions appear on the site

- **Covers:** #1871
- **Prerequisites:** a store-admin account for AFC staging (password from the owner).
- **Automated tests:** `tests/promotions-repository.test.ts`

1. In `/staff/promotions`, create a General Campaign with headline "Channel check", Marketing
   Channel **WhatsApp Broadcast (Preview)**, active, no dates.
   *Expected:* it saves.
2. Wait one minute, then open the home page and step through every carousel slide.
   *Expected:* "Channel check" is **not** among them. **Fail** if it appears.
3. Delete the "Channel check" promotion.
   *Expected:* it is gone from `/staff/promotions`.
