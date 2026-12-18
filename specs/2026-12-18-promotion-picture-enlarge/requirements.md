# Enlarge a promotion's picture; website promotions only (requirements / acceptance criteria)

Closes `#1871`, slice A of the owner-approved promotions UX proposal (2026-12-18); slice B is
`#1872`. Two changes. A shopper can open the whole picture of a landing-page carousel promotion in
an accessible dialog. The storefront shows only promotions whose channel is `WEBSITE`, while
checkout's discount auto-apply is unchanged. Rationale and exclusions are in `plan.md`. File paths
are relative to the repository root.

R1. `listLivePromotions` in `lib/repositories/promotions.ts` accepts an optional fifth parameter
    `channel` (type `PromotionChannel`). When it is given, the `where` passed to
    `prisma.promotion.findMany` contains `channel: <that value>`. When it is omitted, the `where`
    has **no** `channel` key. Both cases are asserted in `tests/promotions-repository.test.ts`.

R2. `getLivePromotionsForStorefront` in `lib/promotions-service.ts` passes `"WEBSITE"` as the
    channel on **every** path that calls `listLivePromotions` (the uncached path and the
    cache-miss path). `grep -n 'listLiveRepo(' lib/promotions-service.ts` shows `"WEBSITE"` on
    each call line.

R3. `resolveAutoPromotionAtCheckout` in `lib/promotions-checkout.ts` still calls
    `listLivePromotions` **without** a channel argument, and `tests/promotions-checkout.test.ts`
    passes unchanged.

R4. `components/icons/registry.ts` has a key `expand` with `tier: "functional"`,
    `provider: "lucide"`, `id: "maximize-2"`, and `npm run icons:check` exits 0.

R5. In `components/layout/PromotionHero.tsx`, a slide **with** a picture renders exactly one
    enlarge control: an `<a>` whose `href` is the picture's public URL (the same URL the slide's
    image uses), whose accessible name is `Enlarge picture: <headline>`, which contains
    `<Icon name="expand" />`, and whose `tabIndex` is `-1` when its slide is not the current one
    (the same rule as the slide's CTA). A slide **without** a picture renders no enlarge control.

R6. Activating the enlarge control with JavaScript running calls `preventDefault()` and opens a
    native `<dialog>` with `showModal()`. The dialog has `aria-modal="true"` and an
    `aria-labelledby` naming a heading whose text is the promotion's headline. It contains:
    - an `<img>` of the picture with `object-contain`, `alt` equal to the promotion's `altText`
      (or its headline when `altText` is null), and a CSS `max-height` no greater than `80dvh`;
    - the subtitle when there is one;
    - a link with the same `href` and label as the slide's CTA (`promotionHref`,
      `promotionLabel` from `lib/promotion-cta.ts`);
    - a `<button type="button">` with accessible name `Close picture`.
    There is one dialog for the carousel, not one per slide.

R7. The dialog closes on Escape (native `cancel`), on the close button, and on a click whose
    target is the `<dialog>` element itself (the backdrop). When it closes, focus returns to the
    enlarge control that opened it.

R8. While the dialog is open the carousel does not rotate. After it closes, rotation resumes only
    if it was rotating immediately before it opened. If the shopper had pressed Pause, or reduced
    motion is on, it stays paused.

R9. At a 375 × 667 viewport the open dialog fits inside the viewport with no horizontal scroll
    (`document.documentElement.scrollWidth <= 375`), its close button is at least 44 × 44 CSS px,
    and each slide's enlarge control is at least 40 × 40 CSS px.

R10. `tests/promotion-hero-enlarge.test.tsx` (jsdom, `@testing-library/react`) renders
     `PromotionHero` and covers R5–R8. Where jsdom lacks `HTMLDialogElement.showModal`/`close`,
     the test stubs them on the prototype and asserts they were called; it does not skip the
     assertion. `npx vitest run tests/promotion-hero-enlarge.test.tsx` exits 0.

R11. `docs/shopper-help/shopping-guide.md` "Homepage" bullet tells shoppers they can select
     **Enlarge picture** on a promotion to see its whole picture. `docs/staff-playbook/staff-tabs-guide.md`
     Promotions section states that only **Website Storefront** promotions appear on the storefront
     and that WhatsApp, Facebook and Instagram promotions do not. Each file's `updated:` and
     `version:` front-matter are bumped, and `npm run kms:check-generated` exits 0.

R12. `CHANGELOG.md` updated (Gate 4).

R13. `lint`, `typecheck`, `test`, `format:check` all remain green after this slice, and
     `npm run build` succeeds (its `postbuild` iOS 15.4 syntax check included).
