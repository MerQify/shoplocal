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

### Run 1 — 23 Dec 2026 — PASS (not independent), branch at `49f7c401`

Same session as the build (Opus 5.5), under the owner's in-session rule. It is **not independent**.
Dev database `ep-withered-wildflower`.

**Gates:** lint, format, `tsc`, `kms:validate`, `kms:check-generated` and the `kms/site-internal` build:
0. `vitest --maxWorkers=4`, run alone: 572 files / 8,141 tests passed, 3 skipped (one fewer: the
removed listener's test). `npm run build` with the iOS 15.4 check (197 files): 0.

| Req | Result | Evidence |
| --- | --- | --- |
| R1, R2 | PASS | Tests assert `href="/account/loyalty"` in the panel and the Shop row, with no See rewards button left. Preview, temporary period "X'Mas" 23–27 Dec, signed in as `demo-store-admin`: the home panel's See rewards is a link to `/account/loyalty` and clicking it opened "Loyalty & Rewards"; the `/categories` row card did the same. Signed out, `/account/loyalty` answers `307` to `/login`. The staff preview's card has no link (the `#1913` test). Dev restored: no periods. |
| R3 | PASS | `lib/rewards-events.ts` is deleted; no import remains (the only text match is spec prose in the generated docs index). |
| R4 | PASS | Store-admin guide 2.37.0, shopper guide 1.24.0; the docs site builds. |
| R5 | PASS | Gates above; the test changes match the build notes. |

**Not verified:** a real phone.
