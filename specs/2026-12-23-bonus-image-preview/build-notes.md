# Bonus period pictures, "special occasions" wording, and a shopper preview (build notes)

Issue `#1913`. Worktree `E:\GitRepositories\shoplocal-wt-1889`, branch
`feature/1913-bonus-image-preview`, off `docs/1910-post-ship` (`3616afb3` = `origin/staging`
`32c5e018` + the `#1910` post-ship docs commit, carried forward). Spec `7dd8b1ca`, build `01107953`.
**Migration `20261223120000_bonus_period_image` (additive) — NOT yet applied to dev**; the owner
runs `migrate deploy` (auto mode blocks it). Owner decision: joins **this** release; the staging merge
needs owner approval (migration).

## What changed and why

- **Schema/migration:** `LoyaltyBonusPeriod.imageKey String?` and `imageNeedsReview Boolean
  @default(false)`. DDL byte-identical to `prisma migrate diff` from `origin/staging`'s schema;
  hand-authored header (`#895`). `prisma format` realigned the model's columns (whitespace only).
- **Repository/service:** `StoredBonusPeriod` gains both fields; new `setBonusPeriodImage`
  (`updateMany` on `{ id, vendorId }`, so `getPrismaWs()` via the service, CLAUDE.md `#382`);
  `imageNeedsReview` forced false when the key is null, in both read and write.
- **Actions** (`features/admin/loyalty-bonus.ts`): `requestBonusImageUpload`, `setLoyaltyBonusImage`,
  `approveLoyaltyBonusImage`, `removeLoyaltyBonusImage`, all ADMIN. Messages, the key prefix helper
  and the types live in `lib/loyalty-bonus-settings.ts` (a `"use server"` file exports only async
  functions).
- **AI route** `app/api/admin/loyalty/bonus-image-generate/route.ts`, a copy of `banner-generate`'s
  shape: vendor-scoped period lookup, `buildBonusPeriodImagePrompt(name)` (new, in
  `lib/ai-image-prompts.ts`, own guardrails: no people/faces/hands/animals, no text), meter
  `CAMPAIGN_IMAGE`, same 429/503 answers. It does not save; the client saves with `source: "ai"`.
- **Staff UI:** new `components/staff/BonusPeriodImageControls.tsx` per period row in
  `LoyaltyBonusForm` (thumbnail, Upload/Replace, Generate with AI, Approve while flagged, Remove; WebP
  conversion and presigned PUT as `PromotionForm`; AI PNG re-uploaded as WebP when the browser can,
  else the PNG key is kept, as banners `#1630`). Heading "Bonus periods (special occasions)"; tier
  help text in `LoyaltyConfigForm`.
- **Shopper display:** `FestiveBonusCard.imageUrl` (composed from `cdnBaseUrl`, new required input to
  `festiveBonusCard`; the service passes `CDN_BASE_URL`); fingerprint includes `imageKey`. Panel and
  `FestiveBonusDealCard` render it with `ImageWithFallback` (`object-contain`, `alt=""`, medallion
  fallback). `FestiveBonusDealCard` gains `interactive` (default true).
- **Wording:** `LoyaltyRatesCard` off-season line, `WaysToEarnAccordion` heading and line.
- **Preview:** pure `lib/loyalty-preview.ts` (`bonusDayRates`, `previewBonusCard`,
  `PREVIEW_PERIOD_NAME = "Special occasion"`) and `components/staff/LoyaltyShopperPreview.tsx`
  (reuses `LoyaltyRatesCard` and `FestiveBonusDealCard`). The page reads `getLoyaltyRates` (the
  Rewards panel's path) and the vendor profile's name, only while loyalty is on.
- **Docs:** store-admin guide 2.36.0 (Loyalty: wording, picture options and the "shoppers see it at
  once" warning, the preview; post-ship steps 2/5 updated, new steps 7-8; Ending Soon section
  mentions the picture). Shopper guide 1.23.0 (no "festive" left).
- **Tests:** new `tests/bonus-image-preview.test.tsx` (24). Existing tests changed, as R12 allows:
  - `tests/festive-bonus-ending-soon.test.tsx`: fixture `CHRISTMAS` gains `imageKey`/
    `imageNeedsReview`, `input()` gains `cdnBaseUrl: null`, `storedPeriod` passes both fields,
    `BONUS` gains `imageUrl: null`; one string → "special occasions";
  - `tests/festive-rewards.test.tsx`: one string → "special occasions";
  - `tests/rewards-components.test.tsx`: "Festive bonus" → "Special occasions" (two assertions).

## Decisions taken during the build

- **Picture actions save immediately** rather than through a form Save: periods have no edit form
  (only add/remove), so a pending-key-then-save flow like `PromotionForm`'s had nothing to attach to.
- **Key prefix check** also refuses `..` in the key, beyond the spec's prefix check.
- **Approve reads the period first** (`listBonusPeriods`) to keep its key while clearing the flag,
  rather than a separate repository function.
- **Old picture objects are not deleted** on replace/remove (plan excluded it; as banners).
- **Flag styling** copies `PromotionForm`'s accent box (no `alert` icon exists in the registry).
- **Preview of an upcoming period's card** is built at midday UK on its first day.

## Deviations from the spec

- **R5's flag text changed during the build**, and the spec was amended in the build commit: the
  spec said "AI picture, check it before shoppers see it", which contradicts the plan (shoppers see
  the picture as soon as it is saved, as banners). It now reads "AI picture, shoppers can already
  see it. Check it, then approve, replace or remove it." `requirements.md` R5 and `validation.md` R4
  carry the new text.

## Known-shaky areas

- **The migration is not applied anywhere yet.** Preview validation needs the owner to run it on dev
  first; both staging databases get it from the deploy workflows after the (owner-approved) merge.
- **Generate with AI on preview** depends on dev having an AI provider and budget; if not, only the
  refusal path is observable locally (unit tests cover success).
- **Client-side WebP conversion of the AI PNG** fetches the CDN URL from the browser; on a CDN without
  CORS for the staff origin it falls back to the PNG key (as banners). Not unit-tested.
- **`BonusPeriodImageControls` has no unit test of its own**: its actions, route and display are
  tested; the click-through flow is for preview validation.
- **The staff preview's "Right now" card** is the shoppers' component on the shoppers' data path, but
  it reads the vendor profile name via `getCurrentVendorProfile()` (request host), as the account page
  does; on a staff host serving several vendors this is the request's vendor.
- **Not run in the Build:** `npm run build` (iOS 15.4 check) and the `kms/site-internal` build.
