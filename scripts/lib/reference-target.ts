/**
 * Is a URL usable as the reference database's WRITE target? (#1123)
 *
 * `UK_LOCATION_REF_DIRECT_URL` is what `ref:migrate` and the monthly sync write through. In
 * October 2026 it named a read replica, and nothing noticed: a sync that finds both datasets
 * unchanged writes nothing, so the scheduled run stays green until the first month a dataset
 * actually changes. This is the static half of the guard — the live half (`pg_is_in_recovery()`)
 * is in `scripts/check-reference-write-target.ts`.
 *
 * Pure so the refusals are unit-tested rather than demonstrated against a real database.
 *
 * Only the direct URL is judged. The pooled `UK_LOCATION_REF_DATABASE_URL` may legitimately name a
 * different endpoint, a replica included — the runtime only reads.
 */
export type ReferenceWriteVerdict = { ok: true; host: string } | { ok: false; reason: string };

export function checkReferenceWriteUrl(url: string | undefined): ReferenceWriteVerdict {
  if (url === undefined || url.trim() === "") {
    return { ok: false, reason: "UK_LOCATION_REF_DIRECT_URL is not set" };
  }
  let host: string;
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return { ok: false, reason: "UK_LOCATION_REF_DIRECT_URL is not a valid URL" };
  }
  if (host === "") {
    return { ok: false, reason: "UK_LOCATION_REF_DIRECT_URL has no host" };
  }
  if (/-pooler(?=\.|$)/.test(host)) {
    return {
      ok: false,
      reason:
        `UK_LOCATION_REF_DIRECT_URL names a pooled host (${host}). Migrations and the bulk ` +
        "import need the direct URL: the same host without -pooler.",
    };
  }
  return { ok: true, host };
}
