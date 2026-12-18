# Enlarge a promotion's picture; website promotions only (build notes)

Written at the end of Build, before the Clear. Worktree `E:\GitRepositories\shoplocal-wt-1871`, branch
`feature/1871-promo-enlarge` off `origin/staging` at `68ef1213`. Its `node_modules` is a **junction**
to the main checkout's (`E:\GitRepositories\shoplocal\node_modules`). No schema change, so that is
safe, but never run `prisma generate` through it, and `rmdir` the junction before
`git worktree remove`.

Commits: `4c97bce0` spec (Sofia · Spec), `abdf7dbc` build (Bao · Build), `9b776a72` board-doc fix
(Bao · Build), then this build-notes commit (Diego · Build notes).

## What changed and why

- **`lib/repositories/promotions.ts`**: `listLivePromotions` takes an optional fifth argument,
  `channel?: PromotionChannel`, spread into `where` only when given. Optional, so the one other
  caller, checkout auto-apply in `lib/promotions-checkout.ts`, is untouched (R3).
- **`lib/promotions-service.ts`**: both `listLiveRepo(...)` calls in
  `getLivePromotionsForStorefront` pass `"WEBSITE"` (R2). The landing cache
  (`lib/landing-promotion-cache.ts`, 30 s max age) is unchanged; rows cached before deploy expire
  within 30 s.
- **`components/icons/registry.ts`** plus the regenerated `components/icons/generated/icon-data.ts`:
  new key `expand` → Lucide `maximize-2`, added to both `ICON_REGISTRY` and `ICON_FAMILY_MAP` (R4).
- **`components/layout/PromotionHero.tsx`** (R5–R8):
  - Each slide with an `imageUrl` gets an `<a href={imageUrl}>` named
    `Enlarge picture: <headline>`, 40 × 40 (`h-10 w-10`), top-right, `z-20`, with
    `tabIndex={isCurrent ? undefined : -1}` (the CTA's rule).
  - Its `onClick` calls `preventDefault()`, records the anchor in `openerRef`, sets
    `enlarged = index` and calls `dialogRef.current.showModal()`.
  - One `<dialog>` sits **after** the carousel region (the component now returns a fragment), with
    `aria-modal="true"` and `aria-labelledby={useId()}` on its `<h2>`.
  - The close button ("Close picture", `h-11 w-11` = 44 px) comes first in DOM order, so native
    focus lands on it.
  - The picture renders through `ImageWithFallback` (`object-contain`, `max-h-[70dvh]`), followed by
    the subtitle and a `next/link` CTA using `promotionHref`/`promotionLabel`.
  - `onClose` clears `enlarged` and calls `openerRef.current.focus()`. Clicking the `<dialog>` itself
    (the backdrop) calls `close()`.
  - `rotating` now also requires `enlarged === null`.
  - The diff looks large (231/140) only because wrapping the return in a fragment re-indented the
    whole JSX.
- **Tests**: new `tests/promotion-hero-enlarge.test.tsx` (8 tests, R5–R8, R10), plus two tests in
  `tests/promotions-repository.test.ts` (R1).
- **Docs (R11)**: `docs/shopper-help/shopping-guide.md` 1.13.0 (Homepage bullet) and
  `docs/staff-playbook/staff-tabs-guide.md` 2.30.0 (new Promotions paragraph on Marketing Channel).
  `ARTIFACT_INDEX.md` and `app/(admin)/staff/runbook/docs.ts` regenerated.
- **Outside the spec, separate commit `9b776a72` (part of #1852)**: the delivery board is MerQify
  project #3. `specs/sdd-workflow.md` (2.54.1), `.claude/commands/orient.md`,
  `.claude/commands/propose.md`, `docs/developer-portal/sdd/operator-runbook.md` (1.3.2) and
  `CLAUDE.md` all said `sriahead` #2, which is now the client's own Aheed board. The owner was told
  during Propose that this would be fixed in Build. It is commands and docs only, with no code.
  #1852's remaining items (mirroring the fix into MerQify/standards, auditing issues filed onto #2)
  are **not** done, so #1852 stays open and the PR must not close it.

## Decisions taken during the build

- **Dialog placement**: outside the `role="region"` carousel div. Inside it, focus in the dialog
  would trigger the region's `onFocus` (pause), and the region's `onBlur` would fire on close in
  confusing order.
- **Native `<dialog>`** over the QuickViewDrawer hand-rolled focus trap. `showModal()` makes the
  page inert, which gives the trap, and handles Escape. Precedent: `LocationControl.tsx`. Safari
  15.4 is the floor, and 15.4 shipped `<dialog>`.
- **Lint**: the backdrop `onClick` on `<dialog>` needs
  `eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events`,
  with a comment that the keyboard equivalent is native Escape. This is the same exemption
  `LocationControl.tsx:282` uses.
- **`pr-12` on the badge row** of slides with a picture, so the 40 px control never overlaps a badge
  or the code chip.
- **Close button first in DOM**, so it is the dialog's initial focus. `showModal()` is called in the
  click handler before React re-renders the new content; the close button is always rendered, so
  there is always something to focus.
- **No-JS fallback**: the control is a real link to the CDN picture (plan Scope 2), so it works with
  JavaScript off.
- **jsdom**: `HTMLDialogElement.prototype.showModal/close` are stubbed in the test (`open` attribute
  plus a `close` event), as R10 allows.

## Deviations from the spec

- **R8 resume timing.** The spec says rotation resumes after close if it was rotating before
  opening. In the code it resumes **once focus leaves the carousel**. Closing returns focus to the
  enlarge control (R7), which is inside the carousel, and the existing WCAG 2.2.2 rule
  (`onFocus` → `interactionPaused`) pauses rotation while focus is inside it. So the R8 unit test
  blurs the control after closing before it advances the timers, and asserts that the slide then
  advances. A shopper who pressed Pause stays paused (second R8 test). In real use, opening the
  picture by mouse or keyboard already pauses the carousel (hover or focus), so "rotating
  immediately before" is rarely true. Breaking pause-on-focus to resume the instant the dialog
  closes would be an accessibility regression. Validation should accept this reading, or send it
  back.
- **Board-doc commit `9b776a72`** is outside `requirements.md`, as recorded above. It is
  documentation only and changes no requirement's outcome.

## Known-shaky areas

- **Not run in a real browser yet.** R7's E2E step (focus back after Escape in Chrome), R9 (375 px
  layout, close ≥ 44 px, control ≥ 40 px, no horizontal scroll), the no-JS fallback, and the CSS
  `backdrop:bg-black/70` variant all need `npm run preview`. The landing page reads the database, so
  `npm run dev` is not enough.
- **Focus return on Safari** relies on the explicit `openerRef.current.focus()` in `onClose`, not on
  native restoration. Worth checking on iOS during the staging checks.
- **Staging CSP (#1770)**: `img-src` allows `https://*.aheedfoodcentre.co.uk` and `*.merqify.com`.
  The dialog picture uses the same CDN URL as the slide, so it should load, but the CSP is a trial
  (#1873 found `blob:` missing for staff previews).
- **Full gates not yet run in this context**: only the targeted test files (7 files, 256 tests),
  ESLint on the touched files, Prettier, `icons:check`, `kms:check-generated` and `tsc --noEmit`
  (before the lint-comment edit). Validation must run the full `npx vitest run --maxWorkers=4`
  (alone), `npm run lint`, `npm run typecheck` and `npm run build` (its `postbuild` checks iOS 15.4
  syntax).
- **Issues found or deferred this session and filed**: #1873 (staging CSP blocks `blob:` previews),
  #1874 (Help Centre shows no loyalty facts although `/staff/faqs` says it does), #1875 (loyalty
  tier spend ignores Click & Collect orders), #1876 (audience segment unused; checkout auto-apply
  ignores channel), #1877 (carousel dots `transition-all`). Slice B is #1872.
