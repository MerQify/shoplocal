/**
 * #1872 — a pointer drag as a horizontal swipe. Pure. A drag must travel at least
 * `SWIPE_THRESHOLD_PX` sideways and more sideways than vertically, so scrolling the page never
 * changes the shown offer.
 */
export const SWIPE_THRESHOLD_PX = 40;

export type SwipeDirection = "next" | "previous";

export function classifySwipe(dx: number, dy: number): SwipeDirection | null {
  if (Math.abs(dx) <= Math.abs(dy)) return null;
  if (dx <= -SWIPE_THRESHOLD_PX) return "next";
  if (dx >= SWIPE_THRESHOLD_PX) return "previous";
  return null;
}
