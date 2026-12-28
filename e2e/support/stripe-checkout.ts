/**
 * Everything the suite knows about Stripe's hosted checkout page at checkout.stripe.com (#440,
 * R15). No other file names its host or its fields, so when Stripe changes the page, this is the
 * one place to fix.
 *
 * Measured on srimart-staging on 28 Dec 2026, in test mode (the page shows "Sandbox"):
 * - The payment form is an iframe on the hosted page. Its first button group offers Onelink,
 *   Card, Klarna and Revolut Pay, and the submit button is named exactly "Pay".
 * - Choosing "Card" reveals the fields in a nested `js.stripe.com/.../elements-inner-…` frame:
 *   `email`, `number`, `expiry`, `cvc`, `name` and `country` (preset to GB). Email was empty even
 *   though the session names the customer, so it is filled when empty.
 * - On success Stripe redirects to the shop's `success_url`, `/checkout/<orderNumber>?t=…`.
 */
import { expect, type Frame, type Page } from "@playwright/test";

export const STRIPE_CHECKOUT_URL = /^https:\/\/checkout\.stripe\.com\//;

export const TEST_CARD = {
  number: "4242 4242 4242 4242",
  expiry: "12 / 34",
  cvc: "123",
};

async function cardFrame(page: Page): Promise<Frame> {
  await expect
    .poll(() => page.frames().some((f) => f.url().includes("elements-inner")), { timeout: 30_000 })
    .toBe(true);
  for (const frame of page.frames().filter((f) => f.url().includes("elements-inner"))) {
    if (await frame.locator('[name="number"]').count()) return frame;
  }
  throw new Error("Stripe's card number field was not found in any frame");
}

async function fillIfEmpty(frame: Frame, name: string, value: string): Promise<void> {
  const field = frame.locator(`[name="${name}"]`);
  if ((await field.count()) === 0) return;
  if ((await field.inputValue()) === "") await field.fill(value);
}

/**
 * Waits for Stripe's page, pays with the 4242 test card, and returns once Stripe has sent the
 * browser back to the shop. Returns the order number from the return URL.
 */
export async function payWithTestCard(
  page: Page,
  details: { email: string; name: string; postcode?: string },
): Promise<string> {
  await page.waitForURL(STRIPE_CHECKOUT_URL, { timeout: 60_000 });
  const form = page.frameLocator("iframe").first();
  await form.getByRole("button", { name: "Card", exact: true }).click({ timeout: 30_000 });

  const frame = await cardFrame(page);
  await frame.locator('[name="number"]').waitFor({ state: "visible" });
  await fillIfEmpty(frame, "email", details.email);
  await fillIfEmpty(frame, "number", TEST_CARD.number);
  await fillIfEmpty(frame, "expiry", TEST_CARD.expiry);
  await fillIfEmpty(frame, "cvc", TEST_CARD.cvc);
  await fillIfEmpty(frame, "name", details.name);
  if (details.postcode) await fillIfEmpty(frame, "postalCode", details.postcode);

  await form.getByRole("button", { name: "Pay", exact: true }).click();
  await page.waitForURL(
    (url) => !STRIPE_CHECKOUT_URL.test(url.href) && /\/checkout\/[^/?]+/.test(url.pathname),
    {
      timeout: 90_000,
    },
  );
  const match = /\/checkout\/([^/?]+)/.exec(new URL(page.url()).pathname);
  if (!match)
    throw new Error(`Stripe returned to an unexpected page: ${new URL(page.url()).pathname}`);
  return decodeURIComponent(match[1]);
}
