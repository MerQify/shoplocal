/**
 * #1910 R8 — opens the Rewards panel from elsewhere on the page (the festive bonus card's
 * "See rewards"). `RewardsLauncher` listens for it while mounted; it is mounted only for a store with
 * loyalty on, which is also the only store that shows a bonus card. A plain module, so it can be
 * imported from any client component.
 */
export const OPEN_REWARDS_EVENT = "store:open-rewards";

export function openRewardsPanel(): void {
  window.dispatchEvent(new Event(OPEN_REWARDS_EVENT));
}
