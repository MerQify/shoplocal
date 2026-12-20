import type { getPrisma } from "@/lib/db";
import type { CustomerStatus } from "@/lib/promotion-eligibility";

/**
 * #1872 / #1876 — a signed-in customer's type at one store, computed from what they have done there.
 * Pure (client, `vendorId` and `userId` injected); reads only, all scoped to `vendorId`. A guest
 * never reaches this: `lib/customer-status-service.ts` returns UNKNOWN for them without a query.
 *
 * - Returning: at least one order here that is neither `PENDING_PAYMENT` (never paid) nor
 *   `CANCELLED`. Neither of those is a real purchase.
 * - Loyalty member: a `LoyaltyAccount` here, and the store has loyalty switched on.
 */
export async function getCustomerStatus(
  prisma: ReturnType<typeof getPrisma>,
  vendorId: string,
  userId: string,
): Promise<CustomerStatus> {
  const [order, account, config] = await Promise.all([
    prisma.order.findFirst({
      where: { vendorId, userId, status: { notIn: ["PENDING_PAYMENT", "CANCELLED"] } },
      select: { id: true },
    }),
    prisma.loyaltyAccount.findUnique({
      where: { vendorId_userId: { vendorId, userId } },
      select: { id: true },
    }),
    prisma.vendorConfig.findUnique({ where: { vendorId }, select: { loyaltyEnabled: true } }),
  ]);
  return {
    known: true,
    hasCompletedOrder: order !== null,
    loyaltyMember: account !== null && config?.loyaltyEnabled === true,
  };
}
