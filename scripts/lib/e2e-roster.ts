/**
 * The staging regression suite's accounts (#440), as data only, the same shape as
 * `demo-roster.ts` so `addDemoAccounts` can create them through its email-free sign-up.
 *
 * Deliberately NOT the demo accounts (owner decision, 28 Dec 2026). The suite's orders are told
 * apart by these addresses, and the owner's manual testing and demo passwords stay separate.
 * Every address is `e2e-…@example.com`: a reserved domain that can never receive mail, and staging
 * sends only to its allowlist anyway.
 *
 * No account here holds ADMIN, at platform or vendor level. The suite needs a shopper and a store
 * STAFF member, nothing that can change settings or grant roles.
 */
import { STAGING_HOSTS, vendorSlugsFor, type DbEnv } from "../../e2e/hosts";
import type { DemoAccount } from "./demo-roster";

export const E2E_EMAIL_PATTERN = /^e2e-[^@]*@example\.com$/;

export const E2E_CUSTOMER_EMAIL = "e2e-customer@example.com";

export function e2eStaffEmail(vendorSlug: string): string {
  return `e2e-staff-${vendorSlug}@example.com`;
}

const customer: DemoAccount = {
  email: E2E_CUSTOMER_EMAIL,
  name: "E2E Customer",
  platformRole: "CUSTOMER",
};

function staff(vendorSlug: string): DemoAccount {
  return {
    email: e2eStaffEmail(vendorSlug),
    name: `E2E Staff (${vendorSlug})`,
    platformRole: "CUSTOMER",
    vendorRole: "STAFF",
    vendorSlug,
  };
}

/** Every e2e account, across both staging databases. */
export const E2E_ACCOUNTS: DemoAccount[] = [
  customer,
  ...[...new Set(STAGING_HOSTS.map((h) => h.vendorSlug))].map(staff),
];

export const E2E_EMAILS: string[] = E2E_ACCOUNTS.map((a) => a.email);

/** The accounts one database needs: the customer, plus staff for the vendors it holds. */
export function e2eAccountsFor(dbEnv: DbEnv): DemoAccount[] {
  return [customer, ...vendorSlugsFor(dbEnv).map(staff)];
}

/** An order the suite placed: its guest email or its user's email is an e2e address. */
export function isE2eOrder(order: { guestEmail: string | null; userEmail: string | null }) {
  if (order.guestEmail !== null && E2E_EMAIL_PATTERN.test(order.guestEmail)) return true;
  return order.userEmail !== null && E2E_EMAILS.includes(order.userEmail);
}
