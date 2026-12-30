/**
 * The five critical journeys (#440, R10-R14), run in order on every staging host.
 *
 * Serial because later journeys use earlier ones' orders: 4 and 5 look up journey 2's guest order.
 * Each test still gets its own browser context, so no journey relies on another's basket or cookies.
 * The setup project (`e2e/setup/host.setup.ts`) has already picked the product and signed the
 * accounts in. No test here signs in through the UI.
 */
import { test, expect } from "@playwright/test";
import { E2E_CUSTOMER_EMAIL } from "../../scripts/lib/e2e-roster";
import {
  addRunProductToBasket,
  basketLines,
  expectConfirmed,
  submitCheckout,
} from "../support/shop";
import { payWithTestCard } from "../support/stripe-checkout";
import {
  customerStatePath,
  hostFor,
  readOrder,
  readRun,
  recordOrder,
  staffStatePath,
} from "../support/state";

test.describe.configure({ mode: "serial" });

test("1. browse: search, open the product, add it to the basket", async ({ page }, testInfo) => {
  const { product } = readRun(hostFor(testInfo));
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search products" });
  await search.fill(product.name);
  await search.press("Enter");
  await page.waitForURL(/\/search\?/);
  // A result's title opens the Quick View panel, not a page: that is the storefront's own search
  // path (measured 28 Dec 2026). The product page itself is exercised by journeys 2 and 3.
  await page
    .getByRole("heading", { level: 3 })
    .getByRole("link", { name: product.name, exact: true })
    .first()
    .click();
  const quickView = page.getByRole("dialog", { name: "Quick View" });
  await expect(quickView.getByRole("heading", { name: product.name, exact: true })).toBeVisible();
  await quickView.getByRole("button", { name: `Add ${product.name} to cart`, exact: true }).click();
  await expect(page.getByRole("button", { name: /^Cart, (?!empty)/ })).toBeVisible({
    timeout: 15_000,
  });

  await page.goto("/cart");
  await expect(basketLines(page)).toHaveCount(1);
  await expect(basketLines(page)).toHaveAccessibleName(`Remove ${product.name}`);
});

test("2. guest checkout: Stripe test card, order confirmed", async ({ page }, testInfo) => {
  const host = hostFor(testInfo);
  const run = readRun(host);
  await addRunProductToBasket(page, run.product);
  await submitCheckout(page, host, { name: "E2E Guest", email: run.guestEmail });
  const orderNumber = await payWithTestCard(page, {
    email: run.guestEmail,
    name: "E2E Guest",
    postcode: host.fulfilment.method === "DELIVERY" ? host.fulfilment.postcode : undefined,
  });
  await expectConfirmed(page);
  await expect(page.getByText(`Order ${orderNumber}`)).toBeVisible();
  recordOrder(host, "guest", orderNumber);
});

test("3. signed-in checkout: order confirmed and listed under the account", async ({
  browser,
}, testInfo) => {
  const host = hostFor(testInfo);
  const run = readRun(host);
  const context = await browser.newContext({
    baseURL: `https://${host.host}`,
    storageState: customerStatePath(host),
  });
  const page = await context.newPage();
  try {
    await addRunProductToBasket(page, run.product);
    await submitCheckout(page, host, { name: "E2E Customer", email: E2E_CUSTOMER_EMAIL });
    const orderNumber = await payWithTestCard(page, {
      email: E2E_CUSTOMER_EMAIL,
      name: "E2E Customer",
      postcode: host.fulfilment.method === "DELIVERY" ? host.fulfilment.postcode : undefined,
    });
    await expectConfirmed(page);
    recordOrder(host, "customer", orderNumber);

    await page.goto("/account/orders");
    await expect(page.getByText(orderNumber).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test("4. guest order lookup: found with its email, refused with another", async ({
  page,
}, testInfo) => {
  const host = hostFor(testInfo);
  const run = readRun(host);
  const orderNumber = readOrder(host, "guest");

  await page.goto("/orders/lookup");
  await page.getByRole("textbox", { name: "Order Number" }).fill(orderNumber);
  await page.getByRole("textbox", { name: "Email Address" }).fill(run.guestEmail);
  await page.getByRole("button", { name: "Track Order" }).click();
  await expect(page.getByText(run.product.name).first()).toBeVisible({ timeout: 15_000 });

  await page.goto("/orders/lookup");
  await page.getByRole("textbox", { name: "Order Number" }).fill(orderNumber);
  await page.getByRole("textbox", { name: "Email Address" }).fill("e2e-wrong@example.com");
  await page.getByRole("button", { name: "Track Order" }).click();
  await expect(
    page.getByText("Order number and email combination did not match our records."),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(run.product.name)).toHaveCount(0);
});

test("5. staff: find the guest order and move it on one step", async ({ browser }, testInfo) => {
  const host = hostFor(testInfo);
  const orderNumber = readOrder(host, "guest");
  const context = await browser.newContext({
    baseURL: `https://${host.host}`,
    storageState: staffStatePath(host),
  });
  const page = await context.newPage();
  try {
    await page.goto(`/staff/orders?q=${encodeURIComponent(orderNumber)}`);
    const row = page.getByRole("listitem").filter({
      has: page.getByRole("link", { name: orderNumber, exact: true }),
    });
    await expect(row).toHaveCount(1);
    const advance = row.getByRole("button", { name: /^Mark / });
    const label = (await advance.textContent())?.trim() ?? "";
    const nextStatus = label.replace(/^Mark /, "");
    expect(nextStatus, "the order offers a next status").not.toBe("");
    await advance.click();
    await page.waitForLoadState("networkidle");

    await page.goto(`/staff/orders/${encodeURIComponent(orderNumber)}`);
    await page.reload();
    await expect(page.getByText(new RegExp(`^${nextStatus}$`, "i")).first()).toBeVisible({
      timeout: 15_000,
    });
  } finally {
    await context.close();
  }
});
