import { spawnSync } from "node:child_process";

/**
 * JSON over `curl`, with retries, for the operations scripts (#438, R4).
 *
 * ## Why curl and not fetch
 *
 * From the dev machine, Node's `fetch` to `api.cloudflare.com` is reset (`ECONNRESET`). That is why
 * `wrangler` fails here. `curl` gets through, though it has occasional resets of its own
 * (`curl: (35)`) on Cloudflare's and Neon's APIs alike. `scripts/query-worker-logs.ts` (#246) found
 * this first and keeps its own copy. #438 left that script alone, so only the two #438 scripts use
 * this one.
 *
 * ## Secrets
 *
 * A bearer token never goes in `curl`'s argument list, where a process listing or an error message
 * could show it. It is written to stdin as a `-K -` config line. Nothing here prints a request
 * header.
 *
 * ## Retries
 *
 * Only a transport failure is retried: a non-zero `curl` exit, or no HTTP status at all. An HTTP
 * error status comes back to the caller, because the server did answer, and retrying a refusal
 * gains nothing. A caller whose POST must not run twice passes `retry: "before-send"`: only the
 * failures where curl never sent the request are retried (`BEFORE_SEND_CODES`), and anything else
 * comes back as a `TransportError` for the caller to recover on its own terms (see
 * `neon-restore-rehearsal.ts`, "create the branch"). A TLS reset (`35`) is the common one here.
 */

export type CurlResult = { code: number; stdout: string; stderr: string };
export type CurlRunner = (args: string[], stdin: string) => CurlResult;

/** One attempt plus up to three retries (R4). */
export const MAX_ATTEMPTS = 4;
export const RETRY_DELAY_MS = 2_000;
const CURL_TIMEOUT_S = "30";

/** curl exits where the request never left: could not resolve (6), could not connect (7), TLS handshake failed (35). */
export const BEFORE_SEND_CODES: ReadonlySet<number> = new Set([6, 7, 35]);

export const defaultCurlRunner: CurlRunner = (args, stdin) => {
  const r = spawnSync("curl", args, {
    input: stdin,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return { code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
};

export type HttpMethod = "GET" | "POST" | "DELETE";

export type JsonRequest = {
  method: HttpMethod;
  url: string;
  /** Sent as `Authorization: Bearer …` through stdin, never as an argument. */
  token?: string;
  /**
   * Sends `token` in this header instead of `Authorization: Bearer`, still through stdin (#1975: the
   * platform's job-style routes read `x-job-token`).
   */
  tokenHeader?: string;
  body?: unknown;
  /** Default true. `false` makes exactly one attempt; `"before-send"` retries only `BEFORE_SEND_CODES`. */
  retry?: boolean | "before-send";
};

export type JsonResponse = { status: number; json: unknown; text: string };

export type CurlDeps = { runner: CurlRunner; sleep: (ms: number) => Promise<void> };

export class TransportError extends Error {
  constructor(
    readonly attempts: number,
    readonly curlCode: number,
  ) {
    super(`transport failed after ${attempts} attempt(s) (last curl exit code ${curlCode})`);
  }
}

/** Builds the argument list and stdin for one call. Exported so tests can inspect them. */
export function buildCurlCall(req: JsonRequest): { args: string[]; stdin: string } {
  // `-i` puts the status line and headers before the body. `-w '%{http_code}'` would be simpler,
  // but under Git Bash it fails with `curl: (43)` (CLAUDE.md, "Windows shell").
  const args = ["-sS", "-i", "--max-time", CURL_TIMEOUT_S, "-X", req.method];
  let stdin = "";
  if (req.token !== undefined) {
    const escaped = req.token.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const header = req.tokenHeader
      ? `${req.tokenHeader}: ${escaped}`
      : `Authorization: Bearer ${escaped}`;
    stdin = `header = "${header}"\n`;
    args.push("-K", "-");
  }
  args.push("-H", "Accept: application/json");
  if (req.body !== undefined)
    args.push("-H", "Content-Type: application/json", "--data-raw", JSON.stringify(req.body));
  args.push(req.url);
  return { args, stdin };
}

/**
 * Splits `curl -i` output into the final status and the body. Interim responses (`100 Continue`)
 * each carry their own header block, so header blocks are peeled off while the text still starts
 * with `HTTP/`. No status line counts as a transport failure.
 */
export function splitStatus(stdout: string): { text: string; status: number } | null {
  let rest = stdout;
  let status: number | null = null;
  while (rest.startsWith("HTTP/")) {
    const m = /^HTTP\/[\d.]+\s+(\d{3})/.exec(rest);
    if (!m) return null;
    status = Number(m[1]);
    const end = rest.search(/\r?\n\r?\n/);
    if (end < 0) return { text: "", status };
    rest = rest.slice(end).replace(/^\r?\n\r?\n/, "");
  }
  return status === null ? null : { text: rest, status };
}

export async function curlJson(deps: CurlDeps, req: JsonRequest): Promise<JsonResponse> {
  const { args, stdin } = buildCurlCall(req);
  const attempts = req.retry === false ? 1 : MAX_ATTEMPTS;
  let made = 0;
  let lastCode = 0;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    made = attempt;
    const r = deps.runner(args, stdin);
    const split = r.code === 0 ? splitStatus(r.stdout) : null;
    if (split) {
      let json: unknown = null;
      try {
        json = split.text.trim() === "" ? null : JSON.parse(split.text);
      } catch {
        json = null;
      }
      return { status: split.status, json, text: split.text };
    }
    lastCode = r.code;
    if (req.retry === "before-send" && !BEFORE_SEND_CODES.has(r.code)) break;
    if (attempt < attempts) await deps.sleep(RETRY_DELAY_MS);
  }
  throw new TransportError(made, lastCode);
}
