import { getJobsEnv, readOptional } from "@/lib/config";
import { timingSafeEqual } from "@/lib/stripe-webhook";
import { clampSince } from "@/lib/alert-checks";
import { getAlertChecksService } from "@/lib/alert-checks-service";

export const dynamic = "force-dynamic";

/**
 * The scheduled alert check (#437, Phase 0 slice 2 of #1931). Invoked by `workers/scheduler` on its
 * 15-minute tick, only when that tick wakes the database anyway; never by a browser.
 *
 * It READS AND RETURNS, nothing else: error rate against its 7-day baseline, and the payment and
 * checkout counts since the scheduler's last successful check. The scheduler decides whether that
 * is worth an email and sends it, because only the scheduler can still send one when this Worker is
 * down. Counts only, so no error message or customer value can reach an email.
 *
 * Guard identical to the other job routes: 503 without a configured token, 401 on a wrong one.
 */

const JOB_TOKEN_HEADER = "x-job-token";

export async function POST(request: Request) {
  // `readOptional` because `getJobsEnv()` throws when the token is absent (#621).
  const JOB_INVOCATION_TOKEN = readOptional(getJobsEnv)?.JOB_INVOCATION_TOKEN;

  if (!JOB_INVOCATION_TOKEN) {
    console.error("alert check invoked but JOB_INVOCATION_TOKEN is unset");
    return Response.json({ error: "Job invocation is not configured" }, { status: 503 });
  }

  const supplied = request.headers.get(JOB_TOKEN_HEADER);
  if (!supplied || !timingSafeEqual(supplied, JOB_INVOCATION_TOKEN)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown = undefined;
  try {
    raw = ((await request.json()) as { since?: unknown } | null)?.since;
  } catch {
    // No body or not JSON: clamped to 24 hours below.
  }

  const now = new Date();
  const result = await getAlertChecksService().check(clampSince(raw, now), now);
  return Response.json(result, { status: 200 });
}

/** POST-only, like the other job routes. */
export function GET() {
  return Response.json({ error: "Method not allowed" }, { status: 405 });
}
