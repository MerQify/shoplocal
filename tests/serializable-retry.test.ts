import { describe, expect, it, vi } from "vitest";
import {
  isSerializationConflict,
  MAX_ATTEMPTS,
  pauseBefore,
  runSerializableWithRetry,
  SerializationRetryExhausted,
  withSerializableRetry,
} from "@/lib/repositories/serializable-retry";

/**
 * #1949 — the retry helper's decisions, with an injected pause, random source and log sink. Nothing
 * here touches a database. `scripts/verify-serializable-retry.ts` proves the real adapter's code.
 */

const conflict = (code: string) => Object.assign(new Error("write conflict"), { code });

function harness() {
  const pauses: number[] = [];
  const lines: string[] = [];
  return {
    pauses,
    lines,
    options: {
      label: "placeOrder",
      sleep: async (ms: number) => void pauses.push(ms),
      warn: (l: string) => void lines.push(l),
    },
  };
}

describe("isSerializationConflict (R2)", () => {
  it("accepts P2034 and 40001", () => {
    expect(isSerializationConflict(conflict("P2034"))).toBe(true);
    expect(isSerializationConflict(conflict("40001"))).toBe(true);
  });

  it("rejects every other value", () => {
    for (const e of [
      conflict("P2002"),
      conflict("23505"),
      new Error("x"),
      undefined,
      null,
      "40001",
    ])
      expect(isSerializationConflict(e)).toBe(false);
  });
});

describe("runSerializableWithRetry (R3)", () => {
  it("returns the first success after one call", async () => {
    const h = harness();
    const fn = vi.fn(async () => "ok");
    await expect(runSerializableWithRetry(fn, h.options)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(h.pauses).toHaveLength(0);
  });

  it("retries a P2034 conflict once, then succeeds (2 calls, one pause)", async () => {
    const h = harness();
    const fn = vi.fn().mockRejectedValueOnce(conflict("P2034")).mockResolvedValueOnce("ok");
    await expect(runSerializableWithRetry(fn, h.options)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(h.pauses).toHaveLength(1);
  });

  it("retries a raw 40001 conflict too", async () => {
    const h = harness();
    const fn = vi.fn().mockRejectedValueOnce(conflict("40001")).mockResolvedValueOnce("ok");
    await expect(runSerializableWithRetry(fn, h.options)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("gives up after MAX_ATTEMPTS conflicts with SerializationRetryExhausted", async () => {
    const h = harness();
    const fn = vi.fn().mockRejectedValue(conflict("P2034"));
    await expect(runSerializableWithRetry(fn, h.options)).rejects.toBeInstanceOf(
      SerializationRetryExhausted,
    );
    expect(MAX_ATTEMPTS).toBe(3);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(h.pauses).toHaveLength(2);
  });

  it("re-throws any other error at once, by identity", async () => {
    const h = harness();
    const other = Object.assign(new Error("unique violation"), { code: "P2002" });
    const fn = vi.fn().mockRejectedValue(other);
    await expect(runSerializableWithRetry(fn, h.options)).rejects.toBe(other);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(h.pauses).toHaveLength(0);
  });

  it("keeps each pause inside its bounds (50-150ms, then 100-300ms)", () => {
    for (const r of [0, 0.25, 0.5, 0.999999]) {
      const p2 = pauseBefore(2, () => r);
      const p3 = pauseBefore(3, () => r);
      expect(p2).toBeGreaterThanOrEqual(50);
      expect(p2).toBeLessThan(150);
      expect(p3).toBeGreaterThanOrEqual(100);
      expect(p3).toBeLessThan(300);
    }
  });

  it("uses those bounds between real attempts", async () => {
    const h = harness();
    const fn = vi.fn().mockRejectedValue(conflict("P2034"));
    await runSerializableWithRetry(fn, { ...h.options, random: () => 0.5 }).catch(() => {});
    expect(h.pauses).toEqual([100, 200]);
  });
});

describe("log lines (R4)", () => {
  it("writes one [serializable-retry] line per retry and one on giving up, with no buyer data", async () => {
    const h = harness();
    const email = "shopper@example.com";
    const fn = vi.fn().mockRejectedValue(Object.assign(conflict("P2034"), { buyer: email }));
    await runSerializableWithRetry(fn, h.options).catch(() => {});
    expect(h.lines).toHaveLength(3);
    for (const l of h.lines) {
      expect(l.startsWith("[serializable-retry] placeOrder: attempt")).toBe(true);
      expect(l).not.toContain(email);
    }
    expect(h.lines[2]).toContain("giving up");
  });

  it("writes nothing when the first attempt succeeds", async () => {
    const h = harness();
    await runSerializableWithRetry(async () => 1, h.options);
    expect(h.lines).toHaveLength(0);
  });
});

describe("withSerializableRetry keeps `this` (a regression guard)", () => {
  it("calls $transaction as a method of the client, like PrismaClient needs", async () => {
    const h = harness();
    // A class method that reads `this`, the way PrismaClient's $transaction does.
    class Client {
      private readonly marker = "bound";
      async $transaction(fn: () => Promise<string>) {
        if (this?.marker !== "bound") throw new TypeError("detached: `this` is not the client");
        return fn();
      }
    }
    await expect(
      withSerializableRetry(new Client(), h.options).$transaction(async () => "ok"),
    ).resolves.toBe("ok");
  });
});

describe("withSerializableRetry (the client form)", () => {
  it("passes the same arguments to the client's $transaction on every attempt", async () => {
    const h = harness();
    const calls: unknown[][] = [];
    const client = {
      $transaction: async (...args: unknown[]) => {
        calls.push(args);
        if (calls.length === 1) throw conflict("P2034");
        return "committed";
      },
    };
    const fn = async () => "body";
    const opts = { isolationLevel: "Serializable" };
    await expect(withSerializableRetry(client, h.options).$transaction(fn, opts)).resolves.toBe(
      "committed",
    );
    expect(calls).toEqual([
      [fn, opts],
      [fn, opts],
    ]);
  });

  it("throws onExhausted's error when every attempt conflicts", async () => {
    const h = harness();
    const busy = new Error("busy");
    const client = { $transaction: async () => Promise.reject(conflict("40001")) };
    await expect(
      withSerializableRetry(client, { ...h.options, onExhausted: () => busy }).$transaction(),
    ).rejects.toBe(busy);
  });
});
