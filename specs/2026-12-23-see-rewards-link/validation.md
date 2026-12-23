# Ending Soon bonus card: See rewards opens /account/loyalty (validation)

Risk-based: a link replaces a button in two places. Unit tests plus one preview check.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1, R2 | Unit + E2E | Tests assert `href="/account/loyalty"` in the panel and the Shop row, and no link in the staff preview. On preview with a temporary period, clicking See rewards in the home panel and on `/categories` lands on `/account/loyalty` (signed in); signed out, on sign-in. Restore: no periods. |
| R3 | Read | `grep` finds no `rewards-events` import; the file is gone. |
| R4 | Read + build | Both guides updated and bumped. |
| R5 | Gates | Every command exits 0 (`vitest` alone, `--maxWorkers=4`). |

## Staging checks

### SC-1: See rewards on staging

- **Covers:** #1915
- **Prerequisites:** AFC staging with its "X'Mas" period running.

1. Signed in, open the home page, open Ending Soon and click See rewards on the bonus card.
   *Expected:* `/account/loyalty` opens.
2. On `/categories`, click See rewards on the bonus card in the Ending Soon row.
   *Expected:* `/account/loyalty` opens.

## Results

Not yet run.
