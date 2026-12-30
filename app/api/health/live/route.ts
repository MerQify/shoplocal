import { NextResponse } from "next/server";
import { readEnv } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * Liveness only (#437 R1): does this Worker answer at all. The scheduler's 4-minute site check
 * requests it on every production host, round the clock.
 *
 * IT MUST NEVER REACH A DATABASE. `/api/health` queries Neon, and Neon stays awake five minutes after
 * any query, so probing that every 4 minutes would keep the database awake all day (the cost #1324
 * removed). `tests/health-live.test.ts` walks this file's imports and fails on `@/lib/db`,
 * `@prisma/client` or `@/lib/reference`. The real database check stays on `/api/health`, called by
 * the scheduler only when the database is being woken anyway.
 */
export function GET() {
  return NextResponse.json({ status: "ok", commit: readEnv("GIT_COMMIT_SHA") ?? null });
}
