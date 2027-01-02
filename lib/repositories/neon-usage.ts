import type { getPrisma } from "@/lib/db";
import type { NeonUsageSnapshot } from "@/lib/neon-usage";
import { isUniqueViolation } from "./prisma-errors";

/**
 * #1975 — the `NeonUsageSnapshot` table: one Neon project's cumulative figures at one moment, pushed
 * daily by the owner's collector. Platform-wide ops data, so no `vendorId`; the client is an explicit
 * parameter like every repository here (CLAUDE.md, Repository layer).
 *
 * Every write is a singular `create` with no nested writes, which is safe on the HTTP adapter
 * (`getPrisma()`), so no WebSocket client is needed. A duplicate (`projectId`, `snapshotAt`) is a
 * re-sent push, counted as skipped rather than failed; `isUniqueViolation` accepts both adapters'
 * codes (`P2002`/`23505`).
 */

type Prisma = ReturnType<typeof getPrisma>;

export async function insertNeonUsageSnapshots(
  prisma: Prisma,
  snapshots: NeonUsageSnapshot[],
): Promise<{ written: number; skipped: number }> {
  let written = 0;
  let skipped = 0;
  for (const s of snapshots) {
    try {
      await prisma.neonUsageSnapshot.create({ data: { ...s } });
      written++;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      skipped++;
    }
  }
  return { written, skipped };
}

/** Every snapshot taken at or after `since`, oldest first. */
export async function listNeonUsageSnapshotsSince(
  prisma: Prisma,
  since: Date,
): Promise<NeonUsageSnapshot[]> {
  return prisma.neonUsageSnapshot.findMany({
    where: { snapshotAt: { gte: since } },
    orderBy: { snapshotAt: "asc" },
    select: {
      snapshotAt: true,
      name: true,
      projectId: true,
      periodStart: true,
      computeCuSeconds: true,
      activeSeconds: true,
      endpointCount: true,
      minCuMilli: true,
      maxCuMilli: true,
      suspendTimeoutSeconds: true,
    },
  });
}
