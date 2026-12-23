# Bonus period pictures, "special occasions" wording, and a shopper preview (requirements)

Issue `#1913`. Builds on `#1908` (`lib/loyalty.ts`, `lib/repositories/loyalty-bonus.ts`,
`features/admin/loyalty-bonus.ts`, `components/staff/LoyaltyBonusForm.tsx`) and `#1910`
(`lib/festive-bonus.ts`, `components/promotions/`). One additive migration.

## Schema

R1. `LoyaltyBonusPeriod` gains `imageKey String?` and `imageNeedsReview Boolean @default(false)`.
The migration `20261223120000_bonus_period_image` holds only the two `ALTER TABLE … ADD COLUMN`
statements. It is hand-authored (open `#895`) in Prisma's emitted style, and says so in its header.
Its timestamp sorts after every migration on `origin/staging`.

## Repository and actions

R2. `lib/repositories/loyalty-bonus.ts`:
- `StoredBonusPeriod` gains `imageKey: string | null` and `imageNeedsReview: boolean`, filled by
  `listBonusPeriods`.
- New `setBonusPeriodImage(db, vendorId, id, { imageKey, imageNeedsReview })` updates only the row
  with that `id` **and** `vendorId`, and returns the number of rows changed (0 for another store's
  id). `imageNeedsReview` is stored `false` whenever `imageKey` is null. If it uses `updateMany`, it
  takes the `getPrismaWs()` client (CLAUDE.md).

R3. `features/admin/loyalty-bonus.ts` gains three server actions, ADMIN only (refused otherwise, and
nothing written), each returning `{ ok: true } | { ok: false, error }`:
- `requestBonusImageUpload(byteLength)`: a presigned PUT for a new key
  `loyalty-bonus/<vendorId>/<uuid>.webp`. Byte limits and messages as `requestPromotionBannerUpload`.
- `setLoyaltyBonusImage(periodId, imageKey, source)`: `source` is `"upload"` or `"ai"`. The key must
  start with `loyalty-bonus/<vendorId>/`; otherwise "That picture can't be used." and nothing is
  written. Saves it with `imageNeedsReview = source === "ai"`. An unknown period → "That bonus period
  no longer exists."
- `approveLoyaltyBonusImage(periodId)` clears the flag; `removeLoyaltyBonusImage(periodId)` sets
  both columns to null/false.
Each revalidates `/staff/loyalty`. The file still exports only async functions.

R4. `POST /api/admin/loyalty/bonus-image-generate` (body `{ periodId }`), ADMIN only:
- reads the period scoped to the vendor (404 "That bonus period no longer exists." otherwise);
- builds the prompt with a new `buildBonusPeriodImagePrompt(name)` in `lib/ai-image-prompts.ts`
  (name passed through `sanitizePromptForSafety`; a celebratory still life for the occasion; no text,
  letters, logos or people);
- calls `generateAndStoreImage` with key `loyalty-bonus/<vendorId>/<uuid>.png` and
  `getVendorAiMeter(vendorId, "CAMPAIGN_IMAGE")`, with the budget (429) and unavailable (503)
  answers exactly as `banner-generate`;
- answers `{ imageKey, imageUrl }`. The client then calls `setLoyaltyBonusImage(…, "ai")`. Converting
  to WebP first, as banners do, is allowed; the stored source stays `"ai"`.

## Staff UI (`components/staff/LoyaltyBonusForm.tsx`)

R5. Each listed period shows:
- its picture (fitted, `alt=""`), or "No picture";
- while flagged, the text "AI picture, shoppers can already see it. Check it, then approve, replace or remove it." and an **Approve picture**
  button;
- **Upload picture** (or **Replace picture** when one exists), **Generate with AI**, and
  **Remove picture** (when one exists);
- a busy state while uploading or generating, and any error text in the existing error style.

The section heading reads "Bonus periods (special occasions)". The tier help text in
`LoyaltyConfigForm` says "bonus period (special occasion)" instead of "festive bonus period".

## Shopper display

R6. `FestiveBonusCard` gains `imageUrl: string | null`. `festiveBonusCard` takes `cdnBaseUrl:
string | null` and composes `imageUrl` from the active period's `imageKey` (null with no key or no
base URL). The fingerprint also covers `imageKey`. The service passes `CDN_BASE_URL`.

R7. The panel (`PromotionWidget`) and the Shop row card (`FestiveBonusDealCard`) show `imageUrl` in
the existing picture box with `ImageWithFallback`, `object-contain` (amended by `#1917`, owner 23 Dec:
`object-cover`, filling the box with no side gaps), `alt=""`, and the medallion as
the fallback. With no `imageUrl`, the medallion, exactly as `#1910`.

## Wording

R8. Shopper copy:
- `LoyaltyRatesCard` off-season: `<tierList> bonus rates return during special occasions.` (+ the
  unchanged ` Next: …`);
- `WaysToEarnAccordion`: the heading "Special occasions" and "Special occasions: up to N× points on
  bigger orders."
No shopper-visible string in `components/rewards/` or `components/promotions/` contains "festive"
(case-insensitive); comments and identifiers may.

## Preview (`/staff/loyalty`)

R9. While loyalty is on, a section "What shoppers see" comes first on the page:
- "Right now": `LoyaltyRatesCard` with the same `rates` and store name shoppers get today
  (`getLoyaltyRates` and the vendor profile's name, as the Rewards panel);
- "During a bonus period", only for a store with at least one tier: the same card with `today` set
  inside a period: the active one, else the next one; with no period set, a synthetic period named
  "Special occasion" covering today (so the line reads "Special occasion bonus on until …");
- "Ending Soon card", only when a period is active or upcoming: `FestiveBonusDealCard` for that
  period (built with `now` = its first day when it is upcoming), picture included, with an
  `interactive={false}` prop that renders See rewards as a non-button element.
With loyalty off, the section is not rendered. The page's `requireVendorRole` and `PanelRefusal`
handling is unchanged; `tests/staff-nav-parity` needs no change (no new page).

## Copy, docs, tests

R10. No vendor name, tier name, occasion name or figure is written into a component or a default
parameter; "Special occasion" is the only literal period name, used only in R9's synthetic preview.

R11. Docs, versions bumped:
- store-admin guide (Loyalty): the wording, the picture options and the review flag, and the
  preview; the `#1908` post-ship check gains a step for the picture and one for the preview;
- shopper guide: "special occasions" instead of "festive".

R12. New tests in `tests/bonus-image-preview.test.tsx` cover:
- R2's scoping (another store's id changes 0 rows);
- R3's refusals, the key-prefix check and the flag by source;
- R4's refusals, budget and unavailable answers, and the prompt (no period name unsanitised, "no
  text");
- R6's `imageUrl` and fingerprint change;
- R7 with and without a picture;
- R8's strings, including the "festive" scan;
- R9's three parts and the loyalty-off case.
Existing tests change only where they assert R8's strings, R6's input shape or R2's fields; each is
listed in the build notes.

R13. `CHANGELOG.md` updated (Gate 4).

R14. `lint`, `typecheck`, `test`, `format:check`, `build` (with the iOS 15.4 postbuild check),
`kms:validate`, `kms:check-generated` and the `kms/site-internal` build all exit 0.
