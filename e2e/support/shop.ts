/**
 * Storefront steps the journeys share (#440). Selectors are the pages' own accessible names,
 * measured against staging on 28 Dec 2026 (see `specs/2026-12-28-staging-e2e-suite/`), so a
 * renamed control fails loudly here rather than silently matching something else.
 */
import { expect, type Browser, type Page } from "@playwright/test";
import type { StagingHost } from "../hosts";
import type { RunProduct } from "./run-product";

/** The header cart button reads "Cart, empty" until the basket has a line. */
const CART_HAS_ITEMS = /^Cart, (?!empty)/;

/** Signs in through the storefront's own `/login` form and waits to leave it. */
export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

/** Signs in in a fresh context and saves its cookies for the journeys to reuse. */
export async function saveSignedInState(
  browser: Browser,
  baseURL: string,
  email: string,
  password: string,
  path: string,
): Promise<void> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await signIn(page, email, password);
  await context.storageState({ path });
  await context.close();
}

/** Opens the product page and adds it to the basket, at `quantity`. */
export async function addRunProductToBasket(page: Page, product: RunProduct): Promise<void> {
  await page.goto(`/products/${product.slug}`);
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.getByRole("button", { name: CART_HAS_ITEMS })).toBeVisible({ timeout: 15_000 });
  await page.goto("/cart");
  const increase = page.getByRole("button", { name: `Increase quantity of ${product.name}` });
  for (let n = 1; n < product.quantity; n++) {
    await increase.click();
    await page.waitForLoadState("networkidle");
  }
}

/** The basket's line-removal buttons: one per line, named after the product. */
export function basketLines(page: Page) {
  return page.getByRole("button", { name: /^Remove / });
}

/**
 * Fills the checkout form for the host's fulfilment, then submits it. Stripe's page is next.
 * `email` is the guest address. A signed-in shopper's email field is filled only if it's empty.
 */
export async function submitCheckout(
  page: Page,
  host: StagingHost,
  details: { name: string; email: string },
): Promise<void> {
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: "Secure Checkout" })).toBeVisible();

  const method = page.locator(`input[name="fulfilmentMethod"][value="${host.fulfilment.method}"]`);
  if ((await method.getAttribute("type")) === "radio") await method.check();

  await page.getByRole("textbox", { name: "Full name" }).fill(details.name);
  const email = page.getByRole("textbox", { name: "Email (order confirmation)" });
  if ((await email.inputValue()) === "") await email.fill(details.email);
  await page.getByRole("textbox", { name: /^Phone number/ }).fill("07700900123");

  if (host.fulfilment.method === "DELIVERY") {
    await page.getByRole("textbox", { name: "Street address" }).fill(host.fulfilment.street);
    await page.getByRole("textbox", { name: "Town or city" }).fill(host.fulfilment.town);
    await page.getByRole("textbox", { name: "Postcode" }).fill(host.fulfilment.postcode);
  }

  // The slot picker loads after the method is chosen, so counting its radios straight away can
  // find none and skip it. Validation on 29 Dec 2026 saw exactly that on the AFC host: checkout was
  // refused with "Please select one of these options". Wait for the page to settle, then require a
  // slot whenever the picker is shown.
  await page.waitForLoadState("networkidle");
  if (await page.getByRole("heading", { name: /Choose a Time/i }).count()) {
    const slot = page.locator('input[name="fulfilmentSlotId"]:not([disabled])').first();
    await expect(slot).toBeAttached({ timeout: 15_000 });
    // The radio is visually hidden (`sr-only`) and the sticky header can cover its label, so a
    // normal click retries until it times out. Checking it directly is safe: the assertion below
    // proves the selection registered.
    await slot.check({ force: true });
    await expect(slot).toBeChecked();
  }

  await page.getByRole("button", { name: "Continue to payment" }).click();
}

/** The confirmation page, once the payment check has confirmed the order. */
export async function expectConfirmed(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: /your order is confirmed/i })).toBeVisible({
    timeout: 90_000,
  });
}
