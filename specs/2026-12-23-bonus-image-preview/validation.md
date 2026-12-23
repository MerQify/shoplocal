# Bonus period pictures, "special occasions" wording, and a shopper preview (validation)

Risk-based: a schema addition, staff writes to one table and storage, one AI route, and display
changes.
- **Unit tests** prove the rules, actions and components.
- **A preview run** (`npm run preview`, dev database with the migration applied) proves the staff
  flow and what shoppers see.
  - Accounts: `demo-store-admin`.
  - Dev data to restore afterwards: no bonus periods.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Read + DB | The migration holds only the two `ADD COLUMN`s and sorts last against `origin/staging`. Applied to dev by the owner; `/api/rewards` and `/staff/loyalty` still load. |
| R2, R3 | Unit + E2E | Repository and action tests pass (scoping, refusals, key prefix, flag by source). On preview as `demo-store-admin`: add a period ending in 5 days, upload a picture → it shows on the period, not flagged; Remove picture → "No picture". |
| R4 | Unit + E2E | Route tests pass. On preview, Generate with AI → a picture appears flagged "AI picture, shoppers can already see it. …"; Approve picture clears the flag. If dev has no AI provider or budget, the exact refusal text shows, and the row is reported unverified for a real picture. |
| R5 | E2E | The controls above appear, the heading reads "Bonus periods (special occasions)", and the tier help says "bonus period (special occasion)". |
| R6, R7 | Unit + E2E | With a picture set: `/api/promotions/widget` returns `imageUrl`; the home panel and the `/categories` row show the picture fitted in the picture box. After Remove picture: the medallion again. A shopper who hid the card sees it again after the picture changes. |
| R8 | Unit + E2E | Off-season, the Rewards panel says "… bonus rates return during special occasions."; Ways to earn says "Special occasions". The scan test passes. |
| R9 | Unit + E2E | `/staff/loyalty` shows "What shoppers see": Right now, During a bonus period and the Ending Soon card, matching the Rewards panel and home panel for the same settings. With loyalty off (not toggled on dev unless restored), the unit test covers it. |
| R10 | Unit + read | The vendor-copy guard passes; grep the new code for literal names or figures. |
| R11 | Read + build | Both guides updated and bumped; the post-ship steps added. |
| R12 | Unit | New tests pass; existing-test changes match the build notes. |
| R13, R14 | Gates | Every command exits 0 (`vitest` alone, `--maxWorkers=4`). |

## Staging checks

### SC-1: Bonus period picture and preview on staging

- **Covers:** #1913
- **Prerequisites:** a staging store with loyalty on, tiers and a running bonus period (AFC staging
  has "X'Mas" to 26 Dec); the store admin account.
- **Automated tests:** the R12 tests.

1. As the store admin, open `/staff/loyalty`.
   *Expected:* "What shoppers see" first, with the rewards card right now, during a bonus period,
   and the Ending Soon card; the heading "Bonus periods (special occasions)".
2. On the running period, Generate with AI.
   *Expected:* a picture appears, flagged for review. Approve picture clears the flag.
3. Open the home page in a private window.
   *Expected:* the Ending Soon bonus card shows the picture.
4. Remove the picture, or keep it if the owner wants it live.
   *Expected:* with it removed, the medallion returns.

## Results

All runs are in the same session as the spec and the build (Opus 5.5), under the owner's in-session
rule, so they are **not independent**. Dev database `ep-withered-wildflower`, with the migration
applied by the owner (only `20261223120000_bonus_period_image`). Nothing exported in the
environment.

### Run 1 — 23 Dec 2026 — FAIL (R4), branch at `4b8f80af`

Every row passed except R4's picture content. The prompt asked for "a gold coin motif", and the
generated picture showed **cryptocurrency-style coins with lettering**. Fixed in `6dad6bb0`: the
prompt names no money and rules out coins and currency.

### Run 2 — 23 Dec 2026 — FAIL (R4), branch at `6dad6bb0`

Gates passed: lint, format, `tsc`, kms validate and check-generated, `vitest --maxWorkers=4` 572
files / 8,142 tests, `npm run build` with the iOS 15.4 check (196 files). The new picture had fewer
coins, but the model **painted the occasion's name as garbled text** ("X'May X'OM"): image models of
this kind paint words that appear in the prompt and largely ignore "no text". Fixed in `0cb72ac6`:
the scene is described positively (plain, unprinted surfaces; no signs, cards, banners, tags or
books), and "rewards bonus" and "local shop" are gone from the prompt.

### Run 3 — 23 Dec 2026 — PASS (not independent), branch at `0cb72ac6`

**Gates:** lint, format, `tsc`, `kms:validate`, `kms:check-generated` 0; `vitest --maxWorkers=4`, run
alone: 572 files / 8,142 tests passed, 3 skipped; `npm run build` with the iOS 15.4 check (196 files)
0 in run 2 (run 3 changed only the prompt text and its test). The `kms/site-internal` build first
**failed** on a bare `<day>` in the `#1910` post-ship roadmap row carried on this branch; it was
code-quoted, and the build then passed.

| Req | Result | Evidence |
| --- | --- | --- |
| R1 | PASS | The migration is the two `ADD COLUMN`s, byte-identical to `prisma migrate diff` from `origin/staging`'s schema; `20261223120000` sorts last. The owner's `migrate deploy` on dev applied only it; `/api/rewards`, `/api/promotions/widget` and `/staff/loyalty` load. |
| R2, R3 | PASS | Unit tests: scoping (another store's id changes 0 rows), refusals, the key prefix including `..`, and the flag by source. Preview as `demo-store-admin`, period "X'Mas" 23–27 Dec: Upload picture (a JPEG) was saved as WebP under `loyalty-bonus/<vendor>/`, loaded (512×512) and was not flagged; Remove picture → "No picture". |
| R4 | PASS (after two fixes) | Route tests pass (refusals, 404, 429 with the allowance text, 503). Preview: Generate with AI saved a 1024×1024 picture, flagged "AI picture, shoppers can already see it. …", with Approve picture; Approve cleared the mark. Run 3's picture: wrapped gifts, ribbons and decorations on a plain wall, with **no text, coins or people**. The browser's WebP re-encode of the AI PNG fell back to the PNG key (as the build notes predicted; banners behave the same). |
| R5 | PASS | Heading "Bonus periods (special occasions)"; the tier help says "bonus period (special occasion)"; all four picture controls appear as specified. |
| R6, R7 | PASS | `/api/promotions/widget` returned `imageUrl`; the home panel showed the picture fitted (`object-contain`) with the "Ends Within a Week!" badge; the `/categories` row card showed it (208 px wide). A card hidden in the panel came back after the picture changed (fingerprint `0d613b6d` → `c4b7e286`). After Remove picture, the medallion. |
| R8 | PASS | Off-season on `/account/loyalty` and in the Rewards panel: "Silver and Gold bonus rates return during special occasions."; Ways to earn "Special occasions: up to 1.5× points on bigger orders."; "festive" nowhere on the page. The scan test passes. |
| R9 | PASS | `/staff/loyalty` opens with "What shoppers see". With no period: Right now (Standard + the special-occasions line), During a bonus period (with "Special occasion bonus on until Wed 23 Dec."), and no Ending Soon card. During X'Mas: Right now shows the X'Mas status and 7 example rows, and the Ending Soon card shows the picture with no button. The loyalty-off case is covered by the page test. |
| R10 | PASS | The vendor-copy guard passes; the only literal period name is `PREVIEW_PERIOD_NAME`. |
| R11 | PASS | Store-admin guide 2.36.0, shopper guide 1.23.0; post-ship steps 7-8 added; no "festive" left in either. |
| R12 | PASS | 24 new tests; the changes to existing tests match the build notes' list. |
| R13, R14 | PASS | CHANGELOG on the branch; gates above. |

**Not verified:** a real phone and 360 px; a second store (SriMart) in the browser. Dev data restored: no bonus periods (removing a period removes its
picture with it). Pictures generated during validation stay in the dev bucket (keys are immutable;
none is referenced).
