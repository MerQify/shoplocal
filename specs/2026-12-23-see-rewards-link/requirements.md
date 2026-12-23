# Ending Soon bonus card: See rewards opens /account/loyalty (requirements)

Issue `#1915`. Builds on `#1910` (`components/promotions/`) and `#1913` (`interactive`). No migration.

R1. In the Ending Soon panel (`PromotionWidget`), the bonus card's See rewards is a Next `Link` to
`/account/loyalty` (`prefetch={false}`), with `DEAL_BUTTON_CLASSES`, the text "See rewards" and the
arrow icon. The panel's other bonus controls are unchanged.

R2. In the Shop row (`FestiveBonusDealCard`, `interactive` true), See rewards is the same link. With
`interactive={false}` it stays the non-link element `#1913` R9 specified.

R3. `lib/rewards-events.ts` is deleted, and `RewardsLauncher` no longer listens for its event. No
import of it remains.

R4. Docs, versions bumped: the store-admin guide (Ending Soon section and the `#1908` post-ship step
6) and the shopper guide say See rewards opens the shopper's Loyalty & Rewards page.

R5. Tests: the `#1910` tests that asserted the event (panel, Shop row, `RewardsLauncher`) instead
assert the link's `href`; each change is listed in the build notes. `CHANGELOG.md` updated (Gate 4).
`lint`, `typecheck`, `test`, `format:check`, `build` (iOS 15.4 check), `kms:validate`,
`kms:check-generated` and the `kms/site-internal` build exit 0.
