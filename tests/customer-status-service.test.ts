import { beforeEach, describe, expect, it, vi } from "vitest";

// #1872 R3, R4 — customer status fails closed.
const prisma = {
  order: { findFirst: vi.fn() },
  loyaltyAccount: { findUnique: vi.fn() },
  vendorConfig: { findUnique: vi.fn() },
};
vi.mock("@/lib/db", () => ({ getPrisma: () => prisma }));

const { resolveCustomerStatus } = await import("@/lib/customer-status-service");
const { getCustomerStatus } = await import("@/lib/repositories/customer-status");

beforeEach(() => {
  vi.clearAllMocks();
  prisma.order.findFirst.mockResolvedValue(null);
  prisma.loyaltyAccount.findUnique.mockResolvedValue(null);
  prisma.vendorConfig.findUnique.mockResolvedValue({ loyaltyEnabled: true });
});

describe("resolveCustomerStatus (#1872 R4)", () => {
  it("a guest is unknown and costs no query", async () => {
    expect(await resolveCustomerStatus("v-1", null)).toEqual({ known: false });
    expect(prisma.order.findFirst).not.toHaveBeenCalled();
    expect(prisma.loyaltyAccount.findUnique).not.toHaveBeenCalled();
    expect(prisma.vendorConfig.findUnique).not.toHaveBeenCalled();
  });

  it("a failed read is unknown, and is logged", async () => {
    prisma.order.findFirst.mockRejectedValue(new Error("db down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await resolveCustomerStatus("v-1", "u-1")).toEqual({ known: false });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("a signed-in customer gets the repository's answer", async () => {
    prisma.order.findFirst.mockResolvedValue({ id: "o-1" });
    expect(await resolveCustomerStatus("v-1", "u-1")).toEqual({
      known: true,
      hasCompletedOrder: true,
      loyaltyMember: false,
    });
  });
});

describe("getCustomerStatus (#1872 R3)", () => {
  it("counts only orders that are neither unpaid nor cancelled, at this vendor", async () => {
    await getCustomerStatus(prisma as never, "v-1", "u-1");
    expect(prisma.order.findFirst).toHaveBeenCalledWith({
      where: {
        vendorId: "v-1",
        userId: "u-1",
        status: { notIn: ["PENDING_PAYMENT", "CANCELLED"] },
      },
      select: { id: true },
    });
  });

  it("no qualifying order means a new customer", async () => {
    expect(await getCustomerStatus(prisma as never, "v-1", "u-1")).toEqual({
      known: true,
      hasCompletedOrder: false,
      loyaltyMember: false,
    });
  });

  it("a loyalty account counts only while the vendor has loyalty switched on", async () => {
    prisma.loyaltyAccount.findUnique.mockResolvedValue({ id: "la-1" });
    expect((await getCustomerStatus(prisma as never, "v-1", "u-1")).known).toBe(true);
    expect(await getCustomerStatus(prisma as never, "v-1", "u-1")).toMatchObject({
      loyaltyMember: true,
    });
    expect(prisma.loyaltyAccount.findUnique).toHaveBeenCalledWith({
      where: { vendorId_userId: { vendorId: "v-1", userId: "u-1" } },
      select: { id: true },
    });

    prisma.vendorConfig.findUnique.mockResolvedValue({ loyaltyEnabled: false });
    expect(await getCustomerStatus(prisma as never, "v-1", "u-1")).toMatchObject({
      loyaltyMember: false,
    });

    prisma.vendorConfig.findUnique.mockResolvedValue(null);
    expect(await getCustomerStatus(prisma as never, "v-1", "u-1")).toMatchObject({
      loyaltyMember: false,
    });
  });
});
