# Ending Soon bonus card: See rewards opens /account/loyalty (build notes)

Issue `#1915`. Worktree `E:\GitRepositories\shoplocal-wt-1889`, branch `feature/1915-see-rewards-link`
off `origin/staging` `42194f2d` (after `#1913` merged). Spec `a3b5923b`, build `3e15b12a`. Also
carries the `#1913` post-ship docs (`d8f5ebf5`). No migration. Owner: joins this release.

## What changed and why

- `PromotionWidget`: the bonus card's See rewards is a `Link` to `/account/loyalty`
  (`prefetch={false}`, `DEAL_BUTTON_CLASSES`); the `seeRewards` handler is gone.
- `FestiveBonusDealCard`: the same link when `interactive`; the `#1913` non-link element otherwise.
- `lib/rewards-events.ts` deleted; `RewardsLauncher`'s listener removed (no caller left).
- Guides: store-admin 2.37.0 (Ending Soon section, `#1908` post-ship step 6), shopper 1.24.0.
- Tests changed in `tests/festive-bonus-ending-soon.test.tsx`, as R5 allows:
  - "See rewards closes the panel and opens the Rewards panel" → asserts the link's `href` and
    class, and that no See rewards button remains;
  - the `RewardsLauncher (R8)` "opens on the event" test is removed with the listener;
  - the Shop row test asserts the link's `href` instead of the event;
  - "renders for a bonus alone" finds See rewards by the `link` role;
  - unused imports (`act`, `RewardsLauncher`, `RewardsData`) dropped.

## Decisions taken during the build

- The `/account/loyalty` literal is written in the two components rather than a shared constant:
  the shared module (`lib/festive-bonus.ts`) is server-leaning, and a new module for one string was
  not worth it.
- Navigating away unmounts the panel (it renders on `/` only), so no explicit close is needed.

## Deviations from the spec

None.

## Known-shaky areas

- Signed-out shoppers: `/account/loyalty` redirects to `/login` without a return address, so after
  signing in they do not land back on the page. Existing behaviour, excluded by the plan.
