# Festive bonus in Ending Soon, and tier rates shown only while a bonus runs (validation)

Risk-based: a storefront display change, with no writes and no migration. It adds reads to the
Ending Soon request and the Shop page.
- **Unit tests** prove the rules and components.
- **A preview run** (`npm run preview`, dev database) proves what shoppers see.
  - Accounts: `demo-store-admin` to add and remove a period, and `demo-customer`.
  - Dev data to restore afterwards: no bonus periods.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1-R3 | Unit | The `festiveBonusCard` and badge tests pass, including the boundary days and BST. `tests/promotion-fingerprint*` (or the tests that cover `promotionFingerprint`) pass unchanged. Read `lib/promotion-fingerprint.ts` to confirm one hashing function is used by both. |
| R4, R5 | Unit + E2E | The service tests pass. On preview with no period set: `curl -s http://localhost:8787/api/promotions/widget` returns `"bonus":null`. As `demo-store-admin`, add "Christmas" from today to today + 14 days on `/staff/loyalty`; the same curl returns a `bonus` with headline "Christmas bonus", the dev store's tier lines, an `endsLabel` and `urgency`, and the `promotions` list is the same as before. |
| R6-R8 | Unit + E2E | The panel tests pass. In a browser on preview, in a fresh session at `/`: the tab shows and opens by itself, and the first entry is the bonus card (medallion, heading, tier lines, end date, See rewards, Hide this bonus). See rewards closes the panel and opens the Rewards panel. Hide this bonus removes the card for the session; if there were no deals, the tab disappears. |
| R9 | Unit + E2E | On preview `/categories`: the Ending Soon row starts with the bonus card, the same size as a deal card. See rewards opens the Rewards panel. At 360 px the row scrolls and the card's text fits. |
| R10 | Unit + E2E | The card tests pass. On preview, during the period, the Rewards panel and `/account/loyalty` show the Silver and Gold rows and the examples table as in `#1908`. After removing the period they show only Standard, the point value and "… bonus rates return during festive periods.", with no tier rows and no table. |
| R11 | Unit + read | The vendor-copy guard test passes. Grep the new components for a literal store name, tier name or price: none. |
| R12 | Read + build | Both guides updated and their versions bumped; the `#1908` post-ship check includes the card step. |
| R13 | Unit | New tests pass. The diff of existing tests matches the build notes' list. |
| R14, R15 | Gates | Every command exits 0 (`vitest` run alone, `--maxWorkers=4`). |

## Staging checks

### SC-1: Festive bonus in Ending Soon on staging

- **Covers:** #1910
- **Prerequisites:**
  - AFC staging with loyalty on and tiers set;
  - the store admin account.
- **Automated tests:** the R13 tests.

1. With no bonus period set, open the home page in a private window.
   *Expected:* there is no bonus card. The Rewards panel shows Standard only, with "… bonus rates
   return during festive periods."
2. As the store admin, add "Christmas" from today to 6 Jan on `/staff/loyalty`, then reload the home
   page in a new private window.
   *Expected:* the Ending Soon panel opens with the Christmas bonus card first, showing the store's
   rates and "Ends Wed 6 Jan".
3. Click See rewards.
   *Expected:* the Ending Soon panel closes, and the Rewards panel opens showing the Silver and Gold
   rows and the examples table.
4. Open `/categories`.
   *Expected:* the Ending Soon row starts with the bonus card.
5. Remove the period, or keep it if the owner wants the bonus live.
   *Expected:* with it removed, steps 1's results return.

## Results

### Run 1 — 23 Dec 2026 — PASS (not independent), branch at `e4ceb755`

Same session as the build (Opus 5.5), under the owner's in-session rule. It is **not independent**.
Dev database `ep-withered-wildflower` (`.env` and `.dev.vars` agree; nothing exported).

**Gates:**
- lint, `format:check`, `tsc --noEmit`: 0.
- `vitest --maxWorkers=4`, run alone: 571 files / 8,115 tests passed, 3 skipped.
- `npm run build`: 0, and the iOS 15.4 postbuild check passed (195 files).
- `kms:validate`, `kms:check-generated`, `kms:assemble:internal` and the `kms/site-internal` build: 0.

| Req | Result | Evidence |
| --- | --- | --- |
| R1-R3 | PASS | Rule tests: null cases, exact fields for Silver £50 1.25× / Gold £100 1.5×, every badge boundary, BST, never Flash, fingerprint changes. `lib/promotion-fingerprint.ts` has one `fnv1aHex`, used by `promotionFingerprint` and `festiveBonusCard`; `tests/promotion-fingerprint.test.ts` is unchanged and passes. |
| R4, R5 | PASS | Service tests pass. Preview, no period: `/api/promotions/widget` → `{"promotions":[],"bonus":null}`. After adding "Christmas" 23 Dec – 6 Jan as `demo-store-admin`, it returned `bonus` with id `bonus-<uuid>`, "Christmas bonus", both tier lines from dev's tiers and "Ends Wed 6 Jan". `promotions` stayed `[]` (dev has no live deals). `urgency` was `null`, which is correct by R2: 14.7 days left rounds up to 15. See the note below. |
| R6-R8 | PASS | Panel tests pass. Browser, `/` in a fresh session: the tab "Ending soon deals (1)" showed for the bonus alone and opened by itself. The panel held the medallion (decorative, `alt=""`), "Christmas bonus", both tier lines, "Ends Wed 6 Jan", See rewards and Hide this bonus, with no Quick View. See rewards closed the panel and opened the Rewards panel. Hide this bonus removed the card and the tab, and they stayed gone after a reload, so a real uuid id survives the cookie. |
| R9 | PASS, 360 px unverified | `/categories`: the row's first child is the bonus card, 208 px wide (the row's `lg:w-52`, the same as a deal card), with See rewards only. Clicking it opened the Rewards panel. **360 px not checked in a browser:** Chrome refused to resize the window, and the app's frame headers block an iframe. The card takes its width from the row's shared classes (`w-40` below 640 px) and has no `nowrap` text. |
| R10 | PASS | Card tests pass. During the period, `/account/loyalty` and the Rewards panel showed the Standard/Silver/Gold rows, "Christmas bonus on until Wed 6 Jan." and 7 example rows. After Remove, both showed only the Standard row, "100 points = …" and "Silver and Gold bonus rates return during festive periods.", with no table. |
| R11 | PASS | The vendor-copy guard passes. A grep of the new and changed components found no store name, tier name or figure; `per £1` is a unit, and the "100 points" line comes from `#1908`. |
| R12 | PASS | Store-admin guide 2.35.0 (Loyalty, Ending Soon, `#1908` post-ship step 6 for the card); shopper guide 1.22.0. The docs site builds. |
| R13 | PASS | 35 new tests pass. The changes to existing tests match the build notes' list exactly. |
| R14, R15 | PASS | CHANGELOG entry on the branch; gates as above. |

**Spec-document note (not a code defect):** the R4/R5 row expects an `urgency` for a period running
from today to today + 14. Under R2 that period always has 15 days left (both days count), so its
`urgency` is `null`. The row is inconsistent with R2. On staging (SC-1, ending 6 Jan), the badge first
appears on 24 Dec.

**Observed, not this slice:** the Shop row's left scroll arrow sits over the first card's left edge,
covering the "C" of "Christmas bonus" at 1280 px. `HorizontalScroller` is unchanged, so deal cards in
that position get the same overlap.

**Not verified:** 360 px rendering (above); a real phone. Dev data restored: no bonus periods.
