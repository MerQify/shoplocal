/**
 * Everything the suite knows about Stripe's hosted checkout page at checkout.stripe.com (#440,
 * R15). No other file names its host or its fields, so when Stripe changes the page, this is the
 * one place to fix.
 *
 * Stripe lays the page out by the visitor's location, so the helper never assumes which frame
 * holds a control. It searches every frame.
 *
 * Measured from the UK on srimart-staging, 28 Dec 2026, in test mode (the page shows "Sandbox"):
 * - A button group offers Onelink, Card, Klarna and Revolut Pay. Choosing "Card" reveals the
 *   fields in a nested `js.stripe.com/.../elements-inner-…` frame: `email`, `number`, `expiry`,
 *   `cvc`, `name` and `country` (preset to GB). Email was empty even though the session names the
 *   customer, so it is filled when empty.
 *
 * Measured from GitHub's US runners in the first post-deploy run, 29 Dec 2026:
 * - Card is the only method, already open, so there is no "Card" button to click.
 * - A `currency` toggle offers USD or GBP. The helper leaves it alone. With Adaptive Pricing the
 *   session's `currency` and `amount_total`, which the shop's payment check reads, stay in GBP
 *   whatever is shown. Forcing the hidden GBP radio failed ("Clicking the checkbox did not change
 *   its state") because Stripe re-renders the page when the currency changes.
 * - The billing `country` select defaults to United States and adds a ZIP field. The helper sets
 *   GB and fills a UK postcode.
 * - Link's "Save my information" box (`linkOptIn`) is ticked and asks for a mobile number. The
 *   helper unticks it.
 * - The submit button carries `data-testid="payment-form-submit-button"`.
 *
 * On success Stripe redirects to the shop's `success_url`, `/checkout/<orderNumber>?t=…`.
 */
import { expect, type Frame, type Locator, type Page } from "@playwright/test";

export const STRIPE_CHECKOUT_URL = /^https:\/\/checkout\.stripe\.com\//;

export const TEST_CARD = {
  number: "4242 4242 4242 4242",
  expiry: "12 / 34",
  cvc: "123",
};

/** Postcode for the billing address when Stripe asks for one, a valid UK format. */
const BILLING_POSTCODE = "RG1 2LU";

/** The first frame in which `find` matches something, or null when none does. */
async function inAnyFrame(page: Page, find: (frame: Frame) => Locator): Promise<Locator | null> {
  for (const frame of page.frames()) {
    const locator = find(frame).first();
    if (await locator.count().catch(() => 0)) return locator;
  }
  return null;
}

/**
 * The frame holding the card number field. If it hasn't appeared, a "Card" button is clicked
 * wherever one exists (the UK layout), and the search continues.
 */
async function cardFrame(page: Page): Promise<Frame> {
  let found: Frame | null = null;
  await expect
    .poll(
      async () => {
        for (const frame of page.frames()) {
          if (
            await frame
              .locator('[name="number"]')
              .count()
              .catch(() => 0)
          ) {
            found = frame;
            return true;
          }
        }
        const card = await inAnyFrame(page, (f) =>
          f.getByRole("button", { name: "Card", exact: true }),
        );
        if (card) await card.click({ timeout: 5_000 }).catch(() => undefined);
        return false;
      },
      { timeout: 45_000, intervals: [1_000] },
    )
    .toBe(true);
  return found!;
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
  // No `networkidle` wait here: Stripe's page keeps polling, so it never goes idle and the wait
  // (which has no timeout of its own) held every attempt until the test timed out. `cardFrame`
  // polls for the form instead.
  await page.waitForURL(STRIPE_CHECKOUT_URL, { timeout: 60_000 });

  const frame = await cardFrame(page);
  await frame.locator('[name="number"]').waitFor({ state: "visible" });
  await fillIfEmpty(frame, "number", TEST_CARD.number);
  await fillIfEmpty(frame, "expiry", TEST_CARD.expiry);
  await fillIfEmpty(frame, "cvc", TEST_CARD.cvc);
  await fillIfEmpty(frame, "name", details.name);

  const country = await inAnyFrame(page, (f) => f.locator('select[name="country"]'));
  if (country && (await country.inputValue()) !== "GB") await country.selectOption("GB");
  const postal = await inAnyFrame(page, (f) => f.locator('[name="postalCode"]'));
  if (postal && (await postal.isVisible()) && (await postal.inputValue()) === "") {
    await postal.fill(details.postcode ?? BILLING_POSTCODE);
  }

  const email = await inAnyFrame(page, (f) => f.locator('input[name="email"]'));
  if (email && (await email.inputValue()) === "") await email.fill(details.email);

  const linkOptIn = await inAnyFrame(page, (f) => f.locator('input[name="linkOptIn"]'));
  if (linkOptIn && (await linkOptIn.isChecked())) {
    // The input is visually hidden, so a forced click can miss. Its label is what a shopper
    // clicks, and that is the fallback.
    await linkOptIn.uncheck({ force: true }).catch(async () => {
      const id = await linkOptIn.getAttribute("id");
      const label = id ? await inAnyFrame(page, (f) => f.locator(`label[for="${id}"]`)) : null;
      if (label) await label.click();
    });
    await expect.poll(() => linkOptIn.isChecked(), { timeout: 10_000 }).toBe(false);
  }

  const pay =
    (await inAnyFrame(page, (f) => f.getByTestId("payment-form-submit-button"))) ??
    (await inAnyFrame(page, (f) => f.getByRole("button", { name: "Pay", exact: true })));
  if (!pay) throw new Error("Stripe's Pay button was not found in any frame");
  await pay.click();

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
