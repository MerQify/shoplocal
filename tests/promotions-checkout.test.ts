import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ getPrisma: vi.fn(), getPrismaWs: vi.fn() }));

import { resolveAutoPromotionAtCheckout } from "@/lib/promotions-checkout";
import type { getPrisma } from "@/lib/db";
import type { PromotionRow } from "@/lib/repositories/promotions";
import type { CustomerStatus } from "@/lib/promotion-eligibility";

type MockPrisma = ReturnType<typeof getPrisma>;

/** #1891 — the checkout preview's answer; the existing cases accept every code. */
const ACCEPT_ALL = async () => true;

/** #1889 — auto-apply now takes basket lines, not bare product ids. */
const lines = (...productIds: string[]) =>
  productIds.map((productId) => ({ productId, quantity: 1, lineTotalPence: 1000 }));

// #1876 — the existing cases run as a known returning, non-loyalty customer.
const RETURNING: CustomerStatus = { known: true, hasCompletedOrder: true, loyaltyMember: false };

// #1872 — the code's validity fields auto-apply never reads; filled in so the cases stay as they were.
type CodeRow = NonNullable<PromotionRow["discountCode"]>;
type CodeOverride = Omit<CodeRow, "startsAt" | "endsAt" | "isActive" | "remainingRedemptions">;
const CODE_VALIDITY = {
  startsAt: new Date("2026-01-01T00:00:00Z"),
  endsAt: null,
  isActive: true,
  remainingRedemptions: null,
} as const;

function mockPromo(
  overrides: Omit<Partial<PromotionRow>, "discountCode"> & {
    discountCode?: CodeOverride | null;
  } = {},
): PromotionRow {
  const { discountCode, ...rest } = overrides;
  const withCode =
    discountCode === undefined
      ? {}
      : { discountCode: discountCode && { ...CODE_VALIDITY, ...discountCode } };
  return {
    id: "promo-1",
    vendorId: "v-1",
    headline: "Summer Sale",
    subtitle: null,
    badgeText: null,
    callToActionText: null,
    imageKey: null,
    altText: null,
    imageNeedsReview: false,
    linkUrl: null,
    priority: 10,
    isActive: true,
    startsAt: null,
    endsAt: null,
    audienceSegment: "ALL",
    channel: "WEBSITE",
    createdAt: new Date(),
    updatedAt: new Date(),
    categoryId: null,
    bundleId: null,
    discountCodeId: "dc-1",
    productId: null,
    discountCode: {
      id: "dc-1",
      code: "SAVE10",
      kind: "PERCENTAGE",
      value: 10,
      minSubtotalPence: 0,
      ...CODE_VALIDITY,
    },
    ...rest,
    ...withCode,
  };
}

describe("resolveAutoPromotionAtCheckout (R9, R10)", () => {
  it("returns null when cart has no products", async () => {
    const prisma = {} as MockPrisma;
    const result = await resolveAutoPromotionAtCheckout(prisma, "v-1", [], RETURNING, ACCEPT_ALL);
    expect(result).toBeNull();
  });

  it("applies store-wide promotion with discount code", async () => {
    const promo = mockPromo({ priority: 10 });
    const prisma = {
      promotion: {
        findMany: vi.fn().mockResolvedValue([promo]),
      },
      product: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { id: "p-1", categoryId: "cat-1", category: { id: "cat-1", parentId: null } },
          ]),
      },
    } as unknown as MockPrisma;

    const result = await resolveAutoPromotionAtCheckout(
      prisma,
      "v-1",
      lines("p-1"),
      RETURNING,
      ACCEPT_ALL,
    );
    expect(result).not.toBeNull();
    expect(result?.discountCode).toBe("SAVE10");
    expect(result?.headline).toBe("Summer Sale");
  });

  it("applies department-scoped promotion when cart contains matching item", async () => {
    const promo = mockPromo({
      categoryId: "cat-drinks",
      discountCode: {
        id: "dc-2",
        code: "DRINKS5",
        kind: "PERCENTAGE",
        value: 5,
        minSubtotalPence: 0,
      },
    });
    const prisma = {
      promotion: {
        findMany: vi.fn().mockResolvedValue([promo]),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "p-juice",
            categoryId: "cat-drinks",
            category: { id: "cat-drinks", parentId: null },
          },
        ]),
      },
    } as unknown as MockPrisma;

    const result = await resolveAutoPromotionAtCheckout(
      prisma,
      "v-1",
      lines("p-juice"),
      RETURNING,
      ACCEPT_ALL,
    );
    expect(result?.discountCode).toBe("DRINKS5");
  });

  it("does not apply department-scoped promotion when cart items belong to other categories", async () => {
    const promo = mockPromo({
      categoryId: "cat-drinks",
      discountCode: {
        id: "dc-2",
        code: "DRINKS5",
        kind: "PERCENTAGE",
        value: 5,
        minSubtotalPence: 0,
      },
    });
    const prisma = {
      promotion: {
        findMany: vi.fn().mockResolvedValue([promo]),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "p-meat",
            categoryId: "cat-butchery",
            category: { id: "cat-butchery", parentId: null },
          },
        ]),
      },
    } as unknown as MockPrisma;

    const result = await resolveAutoPromotionAtCheckout(
      prisma,
      "v-1",
      lines("p-meat"),
      RETURNING,
      ACCEPT_ALL,
    );
    expect(result).toBeNull();
  });

  it("applies product-specific promotion when the product is in cart", async () => {
    const promo = mockPromo({
      productId: "p-lamb",
      discountCode: {
        id: "dc-3",
        code: "LAMB20",
        kind: "PERCENTAGE",
        value: 20,
        minSubtotalPence: 0,
      },
    });
    const prisma = {
      promotion: {
        findMany: vi.fn().mockResolvedValue([promo]),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "p-lamb",
            categoryId: "cat-butchery",
            category: { id: "cat-butchery", parentId: null },
          },
        ]),
      },
    } as unknown as MockPrisma;

    const result = await resolveAutoPromotionAtCheckout(
      prisma,
      "v-1",
      lines("p-lamb"),
      RETURNING,
      ACCEPT_ALL,
    );
    expect(result?.discountCode).toBe("LAMB20");
  });
});

describe("resolveAutoPromotionAtCheckout eligibility (#1876, #1872 R21)", () => {
  const UNKNOWN: CustomerStatus = { known: false };
  const NEW: CustomerStatus = { known: true, hasCompletedOrder: false, loyaltyMember: false };
  const LOYAL: CustomerStatus = { known: true, hasCompletedOrder: true, loyaltyMember: true };

  function prismaWith(promos: PromotionRow[]) {
    const findMany = vi.fn().mockResolvedValue(promos);
    const prisma = {
      promotion: { findMany },
      product: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { id: "p-1", categoryId: "cat-1", category: { id: "cat-1", parentId: null } },
          ]),
      },
    } as unknown as MockPrisma;
    return { prisma, findMany };
  }

  it("asks the repository for website promotions only", async () => {
    const { prisma, findMany } = prismaWith([mockPromo()]);
    await resolveAutoPromotionAtCheckout(prisma, "v-1", lines("p-1"), RETURNING, ACCEPT_ALL);
    expect(findMany.mock.calls[0][0].where.channel).toBe("WEBSITE");
  });

  it("never auto-applies a WhatsApp promotion", async () => {
    const { prisma } = prismaWith([mockPromo({ channel: "WHATSAPP" })]);
    expect(
      await resolveAutoPromotionAtCheckout(prisma, "v-1", lines("p-1"), RETURNING, ACCEPT_ALL),
    ).toBeNull();
  });

  it("does not auto-apply a new-customer promotion for an unknown visitor", async () => {
    const { prisma } = prismaWith([mockPromo({ audienceSegment: "NEW_CUSTOMER" })]);
    expect(
      await resolveAutoPromotionAtCheckout(prisma, "v-1", lines("p-1"), UNKNOWN, ACCEPT_ALL),
    ).toBeNull();
  });

  it("auto-applies a new-customer promotion for a known new customer", async () => {
    const { prisma } = prismaWith([mockPromo({ audienceSegment: "NEW_CUSTOMER" })]);
    const result = await resolveAutoPromotionAtCheckout(
      prisma,
      "v-1",
      lines("p-1"),
      NEW,
      ACCEPT_ALL,
    );
    expect(result?.discountCode).toBe("SAVE10");
  });

  it("applies a returning-customer promotion only to a known returning customer", async () => {
    const promo = mockPromo({ audienceSegment: "RETURNING_CUSTOMER" });
    for (const [status, applies] of [
      [RETURNING, true],
      [NEW, false],
      [UNKNOWN, false],
    ] as const) {
      const { prisma } = prismaWith([promo]);
      const result = await resolveAutoPromotionAtCheckout(
        prisma,
        "v-1",
        lines("p-1"),
        status,
        ACCEPT_ALL,
      );
      expect(result !== null).toBe(applies);
    }
  });

  it("applies a loyalty-member promotion only to a known loyalty member", async () => {
    const promo = mockPromo({ audienceSegment: "LOYALTY_MEMBER" });
    for (const [status, applies] of [
      [LOYAL, true],
      [RETURNING, false],
      [UNKNOWN, false],
    ] as const) {
      const { prisma } = prismaWith([promo]);
      const result = await resolveAutoPromotionAtCheckout(
        prisma,
        "v-1",
        lines("p-1"),
        status,
        ACCEPT_ALL,
      );
      expect(result !== null).toBe(applies);
    }
  });

  it("skips an ineligible higher-priority promotion for an eligible lower-priority one", async () => {
    const { prisma } = prismaWith([
      mockPromo({ id: "high", priority: 9, audienceSegment: "NEW_CUSTOMER" }),
      mockPromo({
        id: "low",
        priority: 1,
        discountCode: {
          id: "dc-9",
          code: "EVERYONE",
          kind: "PERCENTAGE",
          value: 5,
          minSubtotalPence: 0,
        },
      }),
    ]);
    const result = await resolveAutoPromotionAtCheckout(
      prisma,
      "v-1",
      lines("p-1"),
      UNKNOWN,
      ACCEPT_ALL,
    );
    expect(result?.promotionId).toBe("low");
    expect(result?.discountCode).toBe("EVERYONE");
  });
});

describe("#1891 — auto-apply fills in only a code checkout would accept", () => {
  const second = () =>
    mockPromo({
      id: "promo-second",
      priority: 10,
      discountCodeId: "dc-2",
      discountCode: {
        id: "dc-2",
        code: "NEXT5",
        kind: "FIXED_AMOUNT",
        value: 500,
        minSubtotalPence: 0,
      },
    });
  const prismaWith = (promos: PromotionRow[]) =>
    ({
      promotion: { findMany: vi.fn().mockResolvedValue(promos) },
      product: {
        findMany: vi.fn().mockResolvedValue([{ id: "p-1", categoryId: "c-1", category: null }]),
      },
    }) as unknown as MockPrisma;

  it("skips a refused first candidate (for example below its minimum) for the next accepted one", async () => {
    const accepts = vi.fn(async (code: string) => code !== "SAVE10");
    const result = await resolveAutoPromotionAtCheckout(
      prismaWith([mockPromo({ id: "promo-first", priority: 20 }), second()]),
      "v-1",
      lines("p-1"),
      RETURNING,
      accepts,
    );
    expect(accepts).toHaveBeenCalledWith("SAVE10");
    expect(result?.promotionId).toBe("promo-second");
    expect(result?.discountCode).toBe("NEXT5");
  });

  it("returns null when every candidate is refused", async () => {
    const result = await resolveAutoPromotionAtCheckout(
      prismaWith([mockPromo(), second()]),
      "v-1",
      lines("p-1"),
      RETURNING,
      async () => false,
    );
    expect(result).toBeNull();
  });

  it("skips a candidate whose check throws", async () => {
    const accepts = vi.fn(async (code: string) => {
      if (code === "SAVE10") throw new Error("preview failed");
      return true;
    });
    const result = await resolveAutoPromotionAtCheckout(
      prismaWith([mockPromo({ id: "promo-first", priority: 20 }), second()]),
      "v-1",
      lines("p-1"),
      RETURNING,
      accepts,
    );
    expect(result?.discountCode).toBe("NEXT5");
  });

  it("never asks about a candidate the basket does not match", async () => {
    const accepts = vi.fn(async () => true);
    const product = mockPromo({ id: "promo-product", productId: "p-other" });
    const result = await resolveAutoPromotionAtCheckout(
      prismaWith([product]),
      "v-1",
      lines("p-1"),
      RETURNING,
      accepts,
    );
    expect(result).toBeNull();
    expect(accepts).not.toHaveBeenCalled();
  });
});
