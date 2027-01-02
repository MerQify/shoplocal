import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insertNeonUsageSnapshots } from "@/lib/repositories/neon-usage";
import { fromWire } from "@/lib/neon-usage";

/**
 * #1975 R10 — `POST /api/platform/neon-usage`, where the owner's daily collector sends its snapshots.
 * The service is mocked for the route's branches; the repository is driven with a client double
 * whose `create` throws each adapter's unique-violation code (`P2002` WebSocket, `23505` HTTP).
 */

const recordNeonUsagePush = vi.fn();
vi.mock("@/lib/neon-usage-service", () => ({ recordNeonUsagePush }));

const route = await import("@/app/api/platform/neon-usage/route");

const originalEnv = { ...process.env };
const TOKEN = "ingest-test-token";

const wire = {
  snapshotAt: "2027-01-02T08:00:00.000Z",
  name: "Shoplocal Staging",
  projectId: "bitter-rice-10528239",
  periodStart: "2027-01-01T00:00:00.000Z",
  computeCuSeconds: 4350,
  activeSeconds: 15888,
  endpointCount: 1,
  minCuMilli: 250,
  maxCuMilli: 2000,
  suspendTimeoutSeconds: 300,
};
const two = { snapshots: [wire, { ...wire, projectId: "damp-butterfly-04422747" }] };

function post(token: string | null, body: unknown) {
  return new Request("https://app.test/api/platform/neon-usage", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token === null ? {} : { "x-job-token": token }),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  process.env = { ...originalEnv, NEON_USAGE_INGEST_TOKEN: TOKEN };
  recordNeonUsagePush.mockReset().mockResolvedValue({ written: 2, skipped: 0 });
});
afterEach(() => {
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
});

describe("POST /api/platform/neon-usage (R10)", () => {
  it("503 when NEON_USAGE_INGEST_TOKEN is unset, and writes nothing", async () => {
    delete process.env.NEON_USAGE_INGEST_TOKEN;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await route.POST(post(TOKEN, two))).status).toBe(503);
    expect(recordNeonUsagePush).not.toHaveBeenCalled();
  });

  it("401 with a missing or wrong token, and writes nothing", async () => {
    expect((await route.POST(post(null, two))).status).toBe(401);
    expect((await route.POST(post("wrong-token-value", two))).status).toBe(401);
    expect((await route.POST(post(`${TOKEN}x`, two))).status).toBe(401);
    expect(recordNeonUsagePush).not.toHaveBeenCalled();
  });

  it.each([
    ["a body that isn't JSON", "not json"],
    ["an empty list", { snapshots: [] }],
    ["51 snapshots", { snapshots: Array(51).fill(wire) }],
    ["a negative value", { snapshots: [{ ...wire, computeCuSeconds: -5 }] }],
    ["a missing field", { snapshots: [{ ...wire, periodStart: undefined }] }],
  ])("400 for %s, and writes nothing", async (_label, body) => {
    expect((await route.POST(post(TOKEN, body))).status).toBe(400);
    expect(recordNeonUsagePush).not.toHaveBeenCalled();
  });

  it("200 with the counts for a valid push", async () => {
    const res = await route.POST(post(TOKEN, two));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ written: 2, skipped: 0 });
    expect(recordNeonUsagePush).toHaveBeenCalledWith(two);
  });

  it("GET is not allowed", () => {
    expect(route.GET().status).toBe(405);
  });
});

describe("insertNeonUsageSnapshots (R10: a re-sent push adds nothing)", () => {
  function client(existing: Set<string>, code: string) {
    const create = vi.fn(async ({ data }: { data: { projectId: string; snapshotAt: Date } }) => {
      const key = `${data.projectId}@${data.snapshotAt.toISOString()}`;
      if (existing.has(key)) throw Object.assign(new Error("unique"), { code });
      existing.add(key);
      return data;
    });
    return { prisma: { neonUsageSnapshot: { create } } as never, create };
  }

  it.each(["P2002", "23505"])(
    "writes a first push, then skips the same push (unique code %s)",
    async (code) => {
      const rows = two.snapshots.map(fromWire);
      const { prisma } = client(new Set(), code);
      expect(await insertNeonUsageSnapshots(prisma, rows)).toEqual({ written: 2, skipped: 0 });
      expect(await insertNeonUsageSnapshots(prisma, rows)).toEqual({ written: 0, skipped: 2 });
    },
  );

  it("re-throws any other database error", async () => {
    const create = vi.fn(async () => {
      throw Object.assign(new Error("boom"), { code: "P1001" });
    });
    await expect(
      insertNeonUsageSnapshots({ neonUsageSnapshot: { create } } as never, [fromWire(wire)]),
    ).rejects.toThrow("boom");
  });
});
