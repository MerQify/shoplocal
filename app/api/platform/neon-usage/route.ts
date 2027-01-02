import { getNeonUsageEnv, readOptional } from "@/lib/config";
import { timingSafeEqual } from "@/lib/stripe-webhook";
import { neonUsagePushSchema } from "@/lib/neon-usage";
import { recordNeonUsagePush } from "@/lib/neon-usage-service";

export const dynamic = "force-dynamic";

/**
 * #1975 — where the owner's daily Neon usage collector (`scripts/neon-usage-report.ts`) sends its
 * snapshots. Only figures arrive here, never a Neon key: the keys stay on the owner's machine
 * (env-setup.md, "Neon API keys"), and Platform admin → Costs reads the rows this writes.
 *
 * Guarded like the job routes: 503 without a configured token, 401 on a wrong one. The token is its
 * own, `NEON_USAGE_INGEST_TOKEN`, not `JOB_INVOCATION_TOKEN`, so the copy in an unattended task on the
 * owner's machine can add usage rows and nothing else. A re-sent push adds nothing (`skipped`).
 */

const TOKEN_HEADER = "x-job-token";

export async function POST(request: Request) {
  const token = readOptional(getNeonUsageEnv)?.NEON_USAGE_INGEST_TOKEN;
  if (!token) {
    console.error("neon usage push received but NEON_USAGE_INGEST_TOKEN is unset");
    return Response.json({ error: "Neon usage ingest is not configured" }, { status: 503 });
  }

  const supplied = request.headers.get(TOKEN_HEADER);
  if (!supplied || !timingSafeEqual(supplied, token)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const parsed = neonUsagePushSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid snapshots", issues: parsed.error.issues.slice(0, 5) },
      { status: 400 },
    );
  }

  const result = await recordNeonUsagePush(parsed.data);
  return Response.json(result, { status: 200 });
}

/** POST-only, like the job routes. */
export function GET() {
  return Response.json({ error: "Method not allowed" }, { status: 405 });
}
