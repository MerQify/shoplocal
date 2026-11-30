"use client";

import { useEffect } from "react";

/**
 * #1788 — while a staff dialog is open, the page behind it does not scroll. On a phone a touch
 * that misses the dialog otherwise scrolls the list underneath, which reads as the dialog not
 * working. The previous value is restored on close, so nested dialogs unwind correctly.
 */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active]);
}
