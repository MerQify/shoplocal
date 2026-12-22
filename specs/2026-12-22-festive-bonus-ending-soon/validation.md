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

Not yet run.
