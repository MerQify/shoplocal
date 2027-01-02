/**
 * #1969 — serve cookie-less storefront GETs from Cloudflare's edge cache, so crawler traffic stops
 * keeping Neon awake.
 *
 * WHY. Every storefront route is `force-dynamic`, and even a visitor with no cookies reaches Neon
 * on every page (the host → vendor lookup and vendor profile in the storefront layout, plus each
 * page's own reads). Neon suspends only after 5 idle minutes, so ~1.7 crawler requests a minute kept
 * databases awake around the clock with no trading (December 2026: $35.18). Crawlers send no
 * cookies, so a hit here never runs the OpenNext handler, which means no Next, no Prisma and no Neon.
 *
 * WHERE. `worker.ts` (the Worker's `main`) hands every request to `handleWithEdgePageCache`, in front
 * of OpenNext's generated handler. This is not `middleware.ts`/`proxy.ts`, which cannot ship here.
 *
 * SAFETY RULES, each a requirement in `specs/2027-01-01-anonymous-edge-cache/requirements.md`:
 * - Only an ALLOWLIST of public paths is eligible, so a route added later is never cached by default.
 * - Any `Cookie` header at all makes a request ineligible. That is blunter than checking session
 *   cookie names, and so it cannot leak a personalised page however the cookie names change.
 * - An ineligible request gets the handler's Response object untouched.
 * - Only a clean 200 is stored. A streamed `<Suspense>` boundary that failed still answers 200, so
 *   the body is checked for React's error digest marker as well.
 * - The key carries the Worker version id, so a deploy never serves HTML whose `/_next/static`
 *   chunks belonged to the previous build, and nothing depends on the post-deploy purge.
 * - Every cache failure falls open to the live render.
 *
 * The Cache API is per data centre and does not use tiered caching, so the first request in each
 * location still renders live. The saving is measured, not assumed (plan.md).
 */

/** Owner decision at Propose (2027-01-01): an anonymous visitor may see a page up to 10 minutes old. */
export const EDGE_PAGE_CACHE_TTL_SECONDS = 600;

/** Response header naming the outcome for an eligible request. Ineligible responses never carry it. */
export const EDGE_PAGE_CACHE_HEADER = "x-edge-page-cache";

/** Query parameter carrying the Worker version id in the cache key. */
export const CACHE_KEY_VERSION_PARAM = "__epc";

/** What a served hit tells browsers. It is Next's own header for a dynamic render, so browsers
 *  still never store storefront HTML. */
export const SERVED_CACHE_CONTROL = "private, no-cache, no-store, max-age=0, must-revalidate";

/** React's server-error digest marker: present when a streamed boundary failed during render. */
export const ERROR_DIGEST_MARKER = "data-dgst";

const EXACT_PATHS = new Set([
  "/",
  "/search",
  "/terms",
  "/privacy",
  "/whatsapp-offers",
  "/sitemap.xml",
  "/robots.txt",
]);

/** Each matches itself and anything beneath it (`/categories/rice`), never `/categoriesx`. */
const PREFIX_PATHS = ["/categories", "/products", "/bundles", "/help"];

/** Client-side navigation, prefetch and server-action requests vary by these, and Cloudflare's
 *  cache does not key on them. */
const NEXT_ROUTER_HEADERS = [
  "rsc",
  "next-action",
  "next-router-prefetch",
  "next-router-state-tree",
];

const STORABLE_CONTENT_TYPES = ["text/html", "application/xml", "text/xml", "text/plain"];

/** The slice of the Workers `Cache` interface used here, so tests can pass a double. */
export interface PageCache {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}

/** The slice of `ExecutionContext` used here. */
export interface WaitUntilContext {
  waitUntil(promise: Promise<unknown>): void;
}

export function isCacheablePath(pathname: string): boolean {
  if (EXACT_PATHS.has(pathname)) return true;
  return PREFIX_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** R3: every condition must hold. */
export function isEligibleRequest(request: Request, versionId: string | undefined): boolean {
  if (!versionId) return false;
  if (request.method !== "GET") return false;
  if (request.headers.get("cookie")) return false;
  if (request.headers.has("authorization")) return false;
  if (NEXT_ROUTER_HEADERS.some((name) => request.headers.has(name))) return false;
  const url = new URL(request.url);
  if (url.searchParams.has("_rsc")) return false;
  return isCacheablePath(url.pathname);
}

/** R5: the request URL (scheme, host, path, query) plus the Worker version id. */
export function cacheKeyFor(request: Request, versionId: string): string {
  const url = new URL(request.url);
  url.searchParams.append(CACHE_KEY_VERSION_PARAM, versionId);
  return url.toString();
}

/** R8's header-level checks, run before the body is split so a non-storable response costs nothing. */
function mayStore(response: Response): boolean {
  if (response.status !== 200 || response.body === null) return false;
  if (response.headers.has("set-cookie")) return false;
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  return STORABLE_CONTENT_TYPES.some((type) => contentType.startsWith(type));
}

function withOutcome(response: Response, outcome: "HIT" | "MISS", body: BodyInit | null): Response {
  const headers = new Headers(response.headers);
  headers.set(EDGE_PAGE_CACHE_HEADER, outcome);
  if (outcome === "HIT") headers.set("cache-control", SERVED_CACHE_CONTROL);
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

async function storeIfClean(
  cache: PageCache,
  key: string,
  original: Response,
  body: ReadableStream,
): Promise<void> {
  try {
    const text = await new Response(body).text();
    if (text.includes(ERROR_DIGEST_MARKER)) return;
    const headers = new Headers(original.headers);
    headers.delete("set-cookie");
    headers.delete("vary");
    headers.set("cache-control", `public, s-maxage=${EDGE_PAGE_CACHE_TTL_SECONDS}`);
    await cache.put(key, new Response(text, { status: 200, headers }));
  } catch (err) {
    console.warn("[edge-page-cache] put failed, page served live:", err);
  }
}

/**
 * Answers `request` from the edge cache when it is eligible and cached, and otherwise from `handler`.
 * On an eligible miss it stores a clean copy through `ctx.waitUntil`, while the client gets the
 * handler's stream straight away.
 */
export async function handleWithEdgePageCache(
  request: Request,
  handler: () => Promise<Response>,
  cache: PageCache,
  versionId: string | undefined,
  ctx: WaitUntilContext,
): Promise<Response> {
  if (!isEligibleRequest(request, versionId)) return handler();

  const key = cacheKeyFor(request, versionId as string);
  try {
    const cached = await cache.match(key);
    if (cached) return withOutcome(cached, "HIT", cached.body);
  } catch (err) {
    console.warn("[edge-page-cache] match failed, page served live:", err);
  }

  const response = await handler();
  if (!mayStore(response)) return withOutcome(response, "MISS", response.body);

  const [toClient, toStore] = (response.body as ReadableStream).tee();
  ctx.waitUntil(storeIfClean(cache, key, response, toStore));
  return withOutcome(response, "MISS", toClient);
}
