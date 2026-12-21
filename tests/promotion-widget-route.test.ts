import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PromotionRow } from "@/lib/repositories/promotions";
import { FIXTURE_NOW, flashRow, promotionRow } from "./fixtures/promotion-row";

// #1872 R8, R9 — GET /api/promotions/widget, with the real service and ranking underneath and only
// the request context, session, cart and database replaced.
const state = vi.hoisted(() => ({
  vendorId: "v-1" as string | null,
  userId: null as string | null,
  rows: [] as unknown[],
  subtotalPence: 0,
  productCategories: [] as { categoryId: string; category: { parentId: string | null } }[],
  throwOn: null as null | "session" | "promotions",
  /** #1889 R12 — what the code-eligibility read reports for the basket. */
  eligibleSubtotalPence: 0,
}));

// #1889 R12 — the eligibility rule itself is tested in tests/discount-eligibility.test.ts.
const loadCodeEligibility = vi.hoisted(() =>
  vi.fn(async () => ({
    lines: [],
    eligibleSubtotalPence: state.eligibleSubtotalPence,
    inScopeCount: 1,
  })),
);
vi.mock("@/lib/repositories/discounts", () => ({ loadCodeEligibility }));

const prisma = {
  promotion: {
    findMany: vi.fn(async () => {
      if (state.throwOn === "promotions") throw new Error("db down");
      return state.rows;
    }),
  },
  product: { findMany: vi.fn(async () => state.productCategories) },
  order: { findFirst: vi.fn(async () => null) },
  loyaltyAccount: { findUnique: vi.fn(async () => null) },
  vendorConfig: { findUnique: vi.fn(async () => ({ loyaltyEnabled: false })) },
};

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/db", () => ({ getPrisma: () => prisma }));
vi.mock("@/lib/tenant", () => ({ getCurrentVendorIdOrNull: async () => state.vendorId }));
vi.mock("@/lib/config", () => ({ getEnv: () => ({ CDN_BASE_URL: "https://cdn.example" }) }));
vi.mock("@/lib/auth", () => ({
  getAuth: async () => ({
    api: {
      getSession: async () => {
        if (state.throwOn === "session") throw new Error("auth down");
        return state.userId ? { user: { id: state.userId } } : null;
      },
    },
  }),
}));
vi.mock("@/lib/cart-identity", () => ({
  getCartIdentity: async () => ({ userId: state.userId, guestToken: null }),
}));
vi.mock("@/lib/cart-service", () => ({
  getCartRepository: () => ({
    getSummary: async () => ({
      lines: state.productCategories.length ? [{ productId: "p-1" }] : [],
      subtotalPence: state.subtotalPence,
    }),
  }),
}));

const { GET } = await import("@/app/api/promotions/widget/route");
const { addMoreLabel, endsLabel } = await import("@/lib/promotion-widget");

// The service judges Flash Deals against the request time; pin it to the fixtures' instant.
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(FIXTURE_NOW);
afterAll(() => vi.useRealTimers());

const HOUR = 60 * 60 * 1000;

async function call() {
  const res = await GET(new Request("https://shop.example/api/promotions/widget"));
  return { res, body: (await res.json()) as { promotions: Record<string, unknown>[] } };
}

/** A Flash Deal (at FIXTURE_NOW) whose code has this minimum spend. */
function code(minSubtotalPence: number): Partial<PromotionRow> {
  const deal = flashRow();
  return { discountCode: { ...deal.discountCode!, minSubtotalPence } };
}

/** A flash row with its code changed. */
function withCode(
  overrides: Partial<NonNullable<PromotionRow["discountCode"]>>,
  row: Partial<PromotionRow> = {},
): PromotionRow {
  const deal = flashRow(row);
  return { ...deal, discountCode: { ...deal.discountCode!, ...overrides } };
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, {
    vendorId: "v-1",
    userId: null,
    rows: [],
    subtotalPence: 0,
    productCategories: [],
    throwOn: null,
    eligibleSubtotalPence: 0,
  });
});

describe("GET /api/promotions/widget (#1872 R8)", () => {
  it("returns the ranked widget promotions in the agreed shape, never cached", async () => {
    state.rows = [
      flashRow({
        id: "w1",
        headline: "Store-wide",
        subtitle: "Sub",
        badgeText: "New",
        imageKey: "promotions/a.webp",
        altText: "A picture",
        ...code(0),
      }),
      promotionRow({ id: "carousel", productId: "p-9" }),
    ];
    const { res, body } = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-cache, no-store, must-revalidate");
    expect(body.promotions).toHaveLength(1);
    const [p] = body.promotions;
    expect(Object.keys(p).sort()).toEqual(
      [
        "id",
        "headline",
        "subtitle",
        "badgeText",
        "ctaLabel",
        "href",
        "imageUrl",
        "altText",
        "addMoreLabel",
        "excludesOffers",
        "kind",
        "endsLabel",
        "fingerprint",
      ].sort(),
    );
    expect(p).toMatchObject({
      id: "w1",
      headline: "Store-wide",
      ctaLabel: "Shop with Code",
      href: "/categories",
      imageUrl: "https://cdn.example/promotions/a.webp",
      altText: "A picture",
      addMoreLabel: null,
      kind: "flash",
      endsLabel: "Ends Mon 21 Dec, 11:00 am",
    });
    expect(p.fingerprint).toMatch(/^[0-9a-f]{8}$/);
  });

  it("asks for up to 50 live website promotions", async () => {
    await call();
    const args = prisma.promotion.findMany.mock.calls[0] as unknown as [
      { where: { channel: string }; take: number },
    ];
    expect(args[0].where.channel).toBe("WEBSITE");
    expect(args[0].take).toBe(50);
  });

  it("returns at most 4", async () => {
    state.rows = Array.from({ length: 6 }, (_, i) => flashRow({ id: `w${i}` }));
    expect((await call()).body.promotions).toHaveLength(4);
  });

  it("an unknown visitor never gets a segment-only promotion", async () => {
    state.rows = [flashRow({ id: "new-only", audienceSegment: "NEW_CUSTOMER" })];
    expect((await call()).body.promotions).toEqual([]);
  });

  it("ranks a department campaign in the basket first, using the department's parent too", async () => {
    state.rows = [
      flashRow({ id: "store-wide", priority: 9 }),
      flashRow({ id: "dept", categoryId: "parent", priority: 1 }),
    ];
    state.productCategories = [{ categoryId: "child", category: { parentId: "parent" } }];
    expect((await call()).body.promotions.map((p) => p.id)).toEqual(["dept", "store-wide"]);
  });

  it("answers an empty list when there is no store", async () => {
    state.vendorId = null;
    state.rows = [promotionRow()];
    const { res, body } = await call();
    expect(res.status).toBe(200);
    expect(body).toEqual({ promotions: [] });
  });

  it.each(["session", "promotions"] as const)(
    "answers an empty list, and logs, when the %s read throws",
    async (where) => {
      state.throwOn = where;
      state.rows = [promotionRow()];
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const { res, body } = await call();
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-cache, no-store, must-revalidate");
      expect(body).toEqual({ promotions: [] });
      expect(log).toHaveBeenCalled();
      log.mockRestore();
    },
  );

  it("sends only Flash Deals and Ending soon deals, never a promotion without a code", async () => {
    const startsAt = new Date(FIXTURE_NOW.getTime() - 100 * HOUR);
    const endsAt = new Date(FIXTURE_NOW.getTime() + 48 * HOUR);
    state.rows = [
      promotionRow({ id: "no-code" }),
      withCode({ startsAt, endsAt }, { id: "ending", startsAt, endsAt }),
      flashRow({ id: "flash" }),
    ];
    const { body } = await call();
    expect(body.promotions.map((p) => [p.id, p.kind])).toEqual([
      ["ending", "ending-soon"],
      ["flash", "flash"],
    ]);
  });

  it.each([
    ["inactive", { isActive: false }],
    ["not started", { startsAt: new Date(FIXTURE_NOW.getTime() + HOUR) }],
    ["used up", { remainingRedemptions: 0 }],
  ] as const)("drops a deal whose code is %s", async (_label, change) => {
    state.rows = [flashRow({ id: "ok" }), withCode(change, { id: "dead" })];
    expect((await call()).body.promotions.map((p) => p.id)).toEqual(["ok"]);
  });

  it("drops a deal whose code has ended, even while the promotion is live", async () => {
    const ended = withCode(
      { endsAt: new Date(FIXTURE_NOW.getTime() - 1) },
      { id: "dead", endsAt: new Date(FIXTURE_NOW.getTime() + HOUR) },
    );
    state.rows = [flashRow({ id: "ok" }), ended];
    expect((await call()).body.promotions.map((p) => p.id)).toEqual(["ok"]);
  });

  it("writes nothing", async () => {
    state.rows = [promotionRow()];
    await call();
    for (const model of Object.values(prisma)) {
      expect(Object.keys(model).every((k) => k.startsWith("find"))).toBe(true);
    }
  });
});

describe("addMoreLabel (#1872 R9)", () => {
  it("names the shortfall while the basket is below the code's minimum", () => {
    expect(addMoreLabel(2000, 1250)).toBe("Add £7.50 more to use this deal");
  });
  it("is null at the minimum and above it", () => {
    expect(addMoreLabel(2000, 2000)).toBeNull();
    expect(addMoreLabel(2000, 2600)).toBeNull();
  });
  it("is null with no code or no minimum", () => {
    expect(addMoreLabel(null, 0)).toBeNull();
    expect(addMoreLabel(undefined, 0)).toBeNull();
    expect(addMoreLabel(0, 0)).toBeNull();
  });
  it("reaches the response", async () => {
    state.rows = [flashRow({ id: "min", ...code(2000) })];
    state.subtotalPence = 1500;
    expect((await call()).body.promotions[0].addMoreLabel).toBe("Add £5.00 more to use this deal");
  });
});

describe("#1889 R11, R12 — codes that skip items already on offer", () => {
  it("flags a percentage or fixed-amount code, and not free delivery", async () => {
    state.rows = [
      withCode({ kind: "PERCENTAGE" }, { id: "pct", priority: 3 }),
      withCode({ kind: "FIXED_AMOUNT" }, { id: "fix", priority: 2 }),
      withCode({ kind: "FREE_DELIVERY" }, { id: "free", priority: 1 }),
    ];
    const flags = Object.fromEntries(
      (await call()).body.promotions.map((p) => [p.id, p.excludesOffers]),
    );
    expect(flags).toEqual({ pct: true, fix: true, free: false });
  });

  it("never sends the code itself", async () => {
    state.rows = [flashRow({ id: "w" })];
    const [p] = (await call()).body.promotions;
    expect(JSON.stringify(p)).not.toContain(flashRow().discountCode!.code);
  });

  it("counts only the eligible part of the basket towards the minimum", async () => {
    state.rows = [flashRow({ id: "min", ...code(3000) })];
    state.productCategories = [{ categoryId: "c-1", category: { parentId: null } }];
    state.subtotalPence = 2800;
    state.eligibleSubtotalPence = 1000;
    expect((await call()).body.promotions[0].addMoreLabel).toBe("Add £20.00 more to use this deal");
    expect(loadCodeEligibility).toHaveBeenCalledTimes(1);
  });
});

describe("endsLabel (#1872 R8)", () => {
  it("states the end in UK time in winter (GMT)", () => {
    expect(endsLabel(new Date("2026-12-22T23:59:00Z"))).toBe("Ends Tue 22 Dec, 11:59 pm");
  });
  it("states the end in UK time in summer (BST)", () => {
    expect(endsLabel(new Date("2026-07-05T22:59:00Z"))).toBe("Ends Sun 5 Jul, 11:59 pm");
  });
});
