/**
 * Journey 5's cross-vendor refusal (#440, R14). Runs on the SriMart staging host only:
 * `playwright.config.ts` matches this file for that project alone. The shared cell is the only one
 * with two vendors, and the AFC cell has nobody to refuse.
 *
 * Aheed's e2e staff member signs in at SriMart, which is a real account with no SriMart role, and
 * must get the "Staff only" refusal, never SriMart's order queue. This is the one UI sign-in
 * outside the setup step.
 */
import { test, expect } from "@playwright/test";
import { CROSS_VENDOR_STAFF_SLUG } from "../hosts";
import { e2eStaffEmail } from "../../scripts/lib/e2e-roster";
import { signIn } from "../support/shop";

test("5b. staff of another vendor is refused the order queue", async ({ page }) => {
  await signIn(
    page,
    e2eStaffEmail(CROSS_VENDOR_STAFF_SLUG),
    process.env.E2E_ACCOUNT_PASSWORD ?? "",
  );
  await page.goto("/staff/orders");
  await expect(page.getByRole("heading", { name: "Staff only", level: 1 })).toBeVisible();
  await expect(page.locator('a[href^="/staff/orders/"]')).toHaveCount(0);
});
