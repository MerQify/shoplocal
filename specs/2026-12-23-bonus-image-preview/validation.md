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

Not yet run.
