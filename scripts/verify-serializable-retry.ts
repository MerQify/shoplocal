import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { parseEnvFile } from "./lib/env-file";
import { assertNotDeployedDatabase } from "./lib/protected-hosts";
import {
  isSerializationConflict,
  withSerializableRetry,
} from "../lib/repositories/serializable-retry";

/**
 * Prove the serialization-conflict code the REAL checkout adapter raises (#1949, R11).
 *
 * Run: `npx tsx scripts/verify-serializable-retry.ts --env-file secrets/merqify-dev.vars`
 *
 * `placeOrder` runs on `getPrismaWs()`, which is `PrismaNeon` (WebSocket). CLAUDE.md's rule is that
 * an `error.code` check is verified against the adapter the code really uses, because the HTTP and
 * WebSocket adapters can report one Postgres error under different codes (`#232`'s script tested
 * the other adapter and passed). So this builds the same `PrismaNeon` client and:
 *
 * 1. opens two `Serializable` interactive transactions that both read one `VendorConfig` row,
 *    then both update it: the first commits, and Postgres aborts the second (SQLSTATE 40001)
 * 2. checks `isSerializationConflict` accepts the code the adapter actually raised
 * 3. causes a second live conflict whose losing side runs inside
 *    `withSerializableRetry(prisma).$transaction`, the exact call `placeOrder` makes on a real
 *    client: its first attempt must lose and its retry must commit (2 attempts)
 *
 * **Model operations, not raw SQL, on purpose.** `placeOrder` conflicts inside `order.create`
 * and friends, which Prisma reports as `P2034`. A conflict inside `$executeRaw` is wrapped as
 * `P2010` ("raw query failed") instead, and this script's first version proved the wrong thing by
 * using a raw scratch table (29 Dec 2026).
 *
 * The update writes back the value already stored (`showTrustStrip`), so nothing changes. It still
 * refuses every deployed database (`assertNotDeployedDatabase`), staging included. Point it at a
 * dev database or a throwaway branch.
 */

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

type Deferred = { promise: Promise<void>; resolve: () => void };
function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

async function main(): Promise<number> {
  const envFile = arg("--env-file");
  if (!envFile || !existsSync(envFile)) {
    console.error("--env-file <file> is required and must exist (e.g. secrets/merqify-dev.vars)");
    return 2;
  }
  const url = parseEnvFile(envFile).DIRECT_URL;
  const { host } = assertNotDeployedDatabase(url); // throws on a deployed database
  console.log(`Target: ${host} (not a deployed database)`);

  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url! }) });
  const serializable = {
    isolationLevel: "Serializable" as const,
    maxWait: 10_000,
    timeout: 20_000,
  };
  let ok = true;
  const check = (label: string, pass: boolean, detail = "") => {
    console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? `: ${detail}` : ""}`);
    if (!pass) ok = false;
  };

  try {
    const row = await prisma.vendorConfig.findFirst({ select: { id: true, showTrustStrip: true } });
    if (!row) throw new Error("no VendorConfig row to contend on");
    const same = { showTrustStrip: row.showTrustStrip };

    // Two transactions that both read, then both write, the same row.
    const bothRead = [deferred(), deferred()];
    const firstCommitted = deferred();
    const run = (i: 0 | 1) =>
      prisma.$transaction(async (tx) => {
        await tx.vendorConfig.findUnique({ where: { id: row.id } });
        bothRead[i].resolve();
        await Promise.all(bothRead.map((d) => d.promise));
        if (i === 1) await firstCommitted.promise;
        await tx.vendorConfig.update({ where: { id: row.id }, data: same });
      }, serializable);

    const first = run(0).then(() => firstCommitted.resolve());
    const second = run(1).then(
      () => null,
      (e: unknown) => e,
    );
    await first;
    const lost = await second;

    const code = (lost as { code?: unknown } | null)?.code;
    console.log(`The losing transaction's error code (PrismaNeon WebSocket): ${String(code)}`);
    check("a real serialization conflict was raised", lost !== null);
    check(
      "isSerializationConflict accepts the real code",
      isSerializationConflict(lost),
      String(code),
    );

    // The losing side again, through the helper: it must commit now that nothing contends.
    // A LIVE conflict, with the losing side inside withSerializableRetry on the REAL client: the
    // exact call placeOrder makes. Its first attempt must lose, and the retry must commit.
    const read2 = [deferred(), deferred()];
    const winnerCommitted = deferred();
    let attempts = 0;
    const winner = prisma
      .$transaction(async (tx) => {
        await tx.vendorConfig.findUnique({ where: { id: row.id } });
        read2[0].resolve();
        await read2[1].promise;
        await tx.vendorConfig.update({ where: { id: row.id }, data: same });
      }, serializable)
      .then(() => winnerCommitted.resolve());
    const loser = withSerializableRetry(prisma, {
      label: "verify-1949",
      warn: (line) => console.log(line),
    }).$transaction(async (tx) => {
      attempts += 1;
      await tx.vendorConfig.findUnique({ where: { id: row.id } });
      read2[1].resolve();
      await read2[0].promise;
      await winnerCommitted.promise;
      await tx.vendorConfig.update({ where: { id: row.id }, data: same });
    }, serializable);
    await winner;
    await loser;
    check(
      "withSerializableRetry retried a live conflict and committed",
      attempts === 2,
      `attempts = ${attempts}`,
    );
  } catch (e) {
    check("probe ran", false, e instanceof Error ? e.message.slice(0, 200) : String(e));
  } finally {
    await prisma.$disconnect();
  }
  console.log(ok ? "ALL CHECKS PASSED" : "SOME CHECKS FAILED");
  return ok ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(2);
  },
);
