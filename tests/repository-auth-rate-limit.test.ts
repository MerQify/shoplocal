import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { checkAuthRateLimit } from "@/lib/repositories/auth-rate-limit";

const count = vi.fn();
const create = vi.fn();
const deleteMany = vi.fn();

const mockPrisma = {
  $transaction: (callback: (tx: unknown) => unknown) => callback(mockPrisma),
  authenticationAttempt: {
    upsert: vi.fn(),
    count,
    create,
    deleteMany,
  },
} as any;

describe("checkAuthRateLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Above SWEEP_PROBABILITY (0.01) by default, so pre-existing behavior stays
    // deterministic; sweep-specific tests below override this.
    vi.spyOn(Math, "random").mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allows requests when under the limit", async () => {
    count.mockResolvedValue(4);

    const result = await checkAuthRateLimit(mockPrisma, "vendor-1", "127.0.0.1");

    expect(result.allowed).toBe(true);
    expect(count).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);

    // Ensure IP was hashed (SHA-256 length is 64 hex characters)
    const callArgs = create.mock.calls[0][0];
    expect(callArgs.data.vendorId).toBe("vendor-1");
    expect(callArgs.data.ipHash).toHaveLength(64);
  });

  it("blocks requests when limit is reached", async () => {
    count.mockResolvedValue(5);

    const result = await checkAuthRateLimit(mockPrisma, "vendor-1", "127.0.0.1");

    expect(result.allowed).toBe(false);
    expect(count).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  });

  it("charges the source but rejects an account at its backoff threshold", async () => {
    count.mockResolvedValueOnce(0).mockResolvedValueOnce(10);
    expect(await checkAuthRateLimit(mockPrisma, "vendor", "source", "account:hash")).toEqual({
      allowed: false,
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(count.mock.calls[1][0].where).toMatchObject({
      vendorId: "vendor",
      ipHash: "account:hash",
    });
  });

  it("fails closed after repeated serialization conflicts", async () => {
    const transaction = vi.fn().mockRejectedValue({ code: "40001" });
    expect(
      await checkAuthRateLimit({ ...mockPrisma, $transaction: transaction }, "vendor", "source"),
    ).toEqual({ allowed: false });
    expect(transaction).toHaveBeenCalledTimes(3);
    expect(transaction.mock.calls[0][1]).toEqual({ isolationLevel: "ReadCommitted" });
  });

  it("fails closed, without throwing, when the conflict's code is in cause.originalCode (#1958)", async () => {
    const transaction = vi.fn().mockRejectedValue({
      name: "DriverAdapterError",
      message: "could not serialize access due to read/write dependencies among transactions",
      cause: {
        originalCode: "40001",
        originalMessage:
          "could not serialize access due to read/write dependencies among transactions",
        kind: "TransactionWriteConflict",
      },
    });
    expect(
      await checkAuthRateLimit({ ...mockPrisma, $transaction: transaction }, "vendor", "source"),
    ).toEqual({ allowed: false });
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  // #468
  describe("retention sweep", () => {
    it("sweeps stale rows when the allowed call wins the random draw", async () => {
      count.mockResolvedValue(4);
      vi.spyOn(Math, "random").mockReturnValue(0);

      await checkAuthRateLimit(mockPrisma, "vendor-1", "127.0.0.1");

      expect(deleteMany).toHaveBeenCalledTimes(1);
      const where = deleteMany.mock.calls[0][0].where;
      expect(where.createdAt.lt).toBeInstanceOf(Date);
    });

    it("does not sweep when the allowed call loses the random draw", async () => {
      count.mockResolvedValue(4);
      vi.spyOn(Math, "random").mockReturnValue(0.99);

      await checkAuthRateLimit(mockPrisma, "vendor-1", "127.0.0.1");

      expect(deleteMany).not.toHaveBeenCalled();
    });

    it("never sweeps a blocked call, regardless of the random draw", async () => {
      count.mockResolvedValue(5);
      vi.spyOn(Math, "random").mockReturnValue(0);

      await checkAuthRateLimit(mockPrisma, "vendor-1", "127.0.0.1");

      expect(deleteMany).not.toHaveBeenCalled();
    });
  });
});
