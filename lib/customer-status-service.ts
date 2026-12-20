import { getPrisma } from "@/lib/db";
import { UNKNOWN_CUSTOMER, type CustomerStatus } from "@/lib/promotion-eligibility";
import { getCustomerStatus } from "@/lib/repositories/customer-status";

/**
 * Request-scoped facade over `lib/repositories/customer-status.ts` (#1872). Fails closed: a guest
 * is UNKNOWN without a query, and so is any failure to read the status, so a visitor is never
 * treated as a new customer by default (owner clarification, 19 Dec 2026).
 */
export async function resolveCustomerStatus(
  vendorId: string,
  userId: string | null,
): Promise<CustomerStatus> {
  if (userId === null) return UNKNOWN_CUSTOMER;
  try {
    return await getCustomerStatus(getPrisma(), vendorId, userId);
  } catch (error) {
    console.error("Customer status could not be read; treating the visitor as unknown:", error);
    return UNKNOWN_CUSTOMER;
  }
}
