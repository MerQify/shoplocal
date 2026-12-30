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
 * 4. (#1958) forces a conflict at COMMIT with write skew on two `VendorConfig` rows, prints the
 *    error's `name`, `code` and `cause.originalCode` and whether the commit threw it, checks the
 *    helper accepts it, then repeats the skew with the losing side inside `withSerializableRetry`.
 *    Steps 1-3 only ever see `P2034`; at COMMIT Prisma throws the raw `DriverAdapterError` with the
 *    SQLSTATE in `cause.originalCode`, the shape that escaped #1949's retry on staging.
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

    // #1958 — a conflict raised at COMMIT. Write skew on two rows: T1 reads A, T2 reads B, T1
    // writes B, T2 writes A, T1 commits, then T2 commits. Postgres sees the read/write cycle and
    // aborts T2, normally at its COMMIT, which Prisma reports as a raw DriverAdapterError.
    const pair = await prisma.vendorConfig.findMany({
      select: { id: true, showTrustStrip: true },
      orderBy: { id: "asc" },
      take: 2,
    });
    if (pair.length < 2) throw new Error("the commit-time check needs two VendorConfig rows");
    const [a, b] = pair;
    const keep = (r: (typeof pair)[number]) => ({ showTrustStrip: r.showTrustStrip });

    // Runs one side of the skew. `bodyDone` is set once every statement has run, so an error
    // after it came from the commit.
    const skew = (sync: { read: Deferred[]; wrote: Deferred[]; firstCommitted: Deferred }) => ({
      first: async (tx: Pick<PrismaClient, "vendorConfig">) => {
        await tx.vendorConfig.findUnique({ where: { id: a.id } });
        sync.read[0].resolve();
        await sync.read[1].promise;
        await tx.vendorConfig.update({ where: { id: b.id }, data: keep(b) });
        sync.wrote[0].resolve();
        await sync.wrote[1].promise;
      },
      second: async (tx: Pick<PrismaClient, "vendorConfig">, state: { bodyDone: boolean }) => {
        state.bodyDone = false;
        await tx.vendorConfig.findUnique({ where: { id: b.id } });
        sync.read[1].resolve();
        await sync.read[0].promise;
        await tx.vendorConfig.update({ where: { id: a.id }, data: keep(a) });
        sync.wrote[1].resolve();
        await sync.wrote[0].promise;
        await sync.firstCommitted.promise;
        state.bodyDone = true;
      },
    });
    const newSync = () => ({
      read: [deferred(), deferred()],
      wrote: [deferred(), deferred()],
      firstCommitted: deferred(),
    });

    const s1 = newSync();
    const sides1 = skew(s1);
    const state1 = { bodyDone: false };
    const t1 = prisma
      .$transaction((tx) => sides1.first(tx), serializable)
      .then(() => s1.firstCommitted.resolve());
    const t2 = prisma
      .$transaction((tx) => sides1.second(tx, state1), serializable)
      .then(
        () => null,
        (e: unknown) => e,
      );
    await t1;
    const commitLost = await t2;
    const shape = commitLost as {
      name?: unknown;
      code?: unknown;
      cause?: { originalCode?: unknown };
    } | null;
    const atCommit = commitLost !== null && state1.bodyDone;
    console.log(
      `Commit-time case (PrismaNeon WebSocket): name=${String(shape?.name)} code=${String(shape?.code)} ` +
        `cause.originalCode=${String(shape?.cause?.originalCode)} thrown by ${atCommit ? "the commit" : "a statement"}`,
    );
    if (commitLost !== null && !atCommit) console.log("commit-time shape NOT reproduced");
    check("a real write-skew conflict was raised", commitLost !== null);
    check(
      "isSerializationConflict accepts the write-skew error",
      isSerializationConflict(commitLost),
    );

    // The same skew with the losing side inside withSerializableRetry: attempt 1 must lose and
    // attempt 2, with nothing left to contend with, must commit.
    const s2 = newSync();
    const sides2 = skew(s2);
    const state2 = { bodyDone: false };
    let skewAttempts = 0;
    const w2 = prisma
      .$transaction((tx) => sides2.first(tx), serializable)
      .then(() => s2.firstCommitted.resolve());
    const l2 = withSerializableRetry(prisma, {
      label: "verify-1958",
      warn: (line) => console.log(line),
    }).$transaction(async (tx) => {
      skewAttempts += 1;
      await sides2.second(tx, state2);
    }, serializable);
    await w2;
    await l2;
    check(
      "withSerializableRetry retried a write-skew conflict and committed",
      skewAttempts === 2,
      `attempts = ${skewAttempts}`,
    );
  } catch (e) {
    check("probe ran", false, e instanceof Error ? e.message.slice(0, 200) : String(e));
  } finally {
    // After a conflict at COMMIT, `$disconnect()` never settles on this adapter (observed at #1958,
    // 30 Dec 2026): the pool apparently keeps that attempt's connection. Bounded, so the script
    // still reports and exits; `main()`'s caller calls `process.exit`, which closes the socket.
    const closed = await Promise.race([
      prisma.$disconnect().then(() => true),
      new Promise<boolean>((r) => setTimeout(() => r(false), 5_000)),
    ]);
    if (!closed) console.log("note: $disconnect() did not finish within 5 s; exiting anyway");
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
