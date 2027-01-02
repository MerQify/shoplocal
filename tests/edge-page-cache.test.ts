import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_KEY_VERSION_PARAM,
  EDGE_PAGE_CACHE_HEADER,
  EDGE_PAGE_CACHE_TTL_SECONDS,
  SERVED_CACHE_CONTROL,
  cacheKeyFor,
  handleWithEdgePageCache,
  isEligibleRequest,
  type PageCache,
} from "@/lib/edge-page-cache";

/**
 * #1969 — the anonymous edge page cache, against doubles for the OpenNext handler, the Workers
 * cache and `ctx.waitUntil`. Requirement numbers: specs/2027-01-01-anonymous-edge-cache/.
 */

const ORIGIN = "https://aheed-staging.merqify.com";
const VERSION = "v-123";
const NEXT_CACHE_CONTROL = "private, no-cache, no-store, max-age=0, must-revalidate";

function req(path: string, init: RequestInit = {}, origin = ORIGIN): Request {
  return new Request(`${origin}${path}`, init);
}

function html(body = "<html><body>page</body></html>", init: ResponseInit = {}): Response {
  return new Response(body, {
    status: 200,
    ...init,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": NEXT_CACHE_CONTROL,
      vary: "RSC, Next-Router-State-Tree",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

function doubles(stored?: Response) {
  const cache = {
    match: vi.fn<PageCache["match"]>(async () => stored),
    put: vi.fn<PageCache["put"]>(async () => undefined),
  };
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: vi.fn((p: Promise<unknown>) => void pending.push(p)) };
  const settle = () => Promise.all(pending);
  return { cache, ctx, settle };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isEligibleRequest (R3)", () => {
  it.each([
    "/",
    "/search",
    "/terms",
    "/privacy",
    "/whatsapp-offers",
    "/sitemap.xml",
    "/robots.txt",
    "/categories",
    "/categories/rice",
    "/products",
    "/products/basmati-5kg",
    "/bundles",
    "/bundles/family-pack",
    "/help",
    "/help/delivery",
  ])("a cookie-less GET of %s is eligible", (path) => {
    expect(isEligibleRequest(req(path), VERSION)).toBe(true);
  });

  it("a: HEAD and POST are not eligible", () => {
    expect(isEligibleRequest(req("/", { method: "HEAD" }), VERSION)).toBe(false);
    expect(isEligibleRequest(req("/", { method: "POST" }), VERSION)).toBe(false);
  });

  it("b: any Cookie header makes a request ineligible", () => {
    expect(isEligibleRequest(req("/", { headers: { cookie: "a=b" } }), VERSION)).toBe(false);
  });

  it("b: an empty Cookie header does not", () => {
    expect(isEligibleRequest(req("/", { headers: { cookie: "" } }), VERSION)).toBe(true);
  });

  it("c: an Authorization header makes a request ineligible", () => {
    expect(isEligibleRequest(req("/", { headers: { authorization: "Basic eA==" } }), VERSION)).toBe(
      false,
    );
  });

  it.each(["RSC", "Next-Action", "Next-Router-Prefetch", "Next-Router-State-Tree"])(
    "d: the %s header makes a request ineligible",
    (name) => {
      expect(
        isEligibleRequest(req("/categories/rice", { headers: { [name]: "1" } }), VERSION),
      ).toBe(false);
    },
  );

  it("d: an _rsc query parameter makes a request ineligible", () => {
    expect(isEligibleRequest(req("/categories/rice?_rsc=abc"), VERSION)).toBe(false);
  });

  it.each([
    "/categoriesx",
    "/staff",
    "/staff/products",
    "/api/health",
    "/account",
    "/cart",
    "/checkout",
    "/login",
    "/orders/lookup",
    "/terms/extra",
  ])("e: %s is not on the allowlist", (path) => {
    expect(isEligibleRequest(req(path), VERSION)).toBe(false);
  });

  it("f: a missing or empty version id makes every request ineligible", () => {
    expect(isEligibleRequest(req("/"), undefined)).toBe(false);
    expect(isEligibleRequest(req("/"), "")).toBe(false);
  });
});

describe("cacheKeyFor (R5)", () => {
  it("separates host, path, query and version, and is stable", () => {
    const keys = [
      cacheKeyFor(req("/categories/rice?sort=price"), VERSION),
      cacheKeyFor(
        req("/categories/rice?sort=price", {}, "https://srimart-staging.merqify.com"),
        VERSION,
      ),
      cacheKeyFor(req("/categories/tea?sort=price"), VERSION),
      cacheKeyFor(req("/categories/rice?sort=newest"), VERSION),
      cacheKeyFor(req("/categories/rice?sort=price"), "v-456"),
    ];
    expect(new Set(keys).size).toBe(5);
    expect(keys[0]).toContain(`${CACHE_KEY_VERSION_PARAM}=${VERSION}`);
    expect(keys[4]).toContain(`${CACHE_KEY_VERSION_PARAM}=v-456`);
    expect(cacheKeyFor(req("/categories/rice?sort=price"), VERSION)).toBe(keys[0]);
  });
});

describe("handleWithEdgePageCache", () => {
  it("R4: returns the handler's own Response for an ineligible request, touching no cache", async () => {
    const { cache, ctx } = doubles();
    const live = html();
    const result = await handleWithEdgePageCache(
      req("/staff"),
      async () => live,
      cache,
      VERSION,
      ctx,
    );
    expect(result).toBe(live);
    expect(cache.match).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
    expect(result.headers.has(EDGE_PAGE_CACHE_HEADER)).toBe(false);
  });

  it("R6: serves a hit without calling the handler, marked HIT and not browser-cacheable", async () => {
    const stored = new Response("<html>cached</html>", {
      headers: { "content-type": "text/html", "cache-control": "public, s-maxage=600" },
    });
    const { cache, ctx } = doubles(stored);
    const handler = vi.fn(async () => html());
    const result = await handleWithEdgePageCache(
      req("/categories/rice"),
      handler,
      cache,
      VERSION,
      ctx,
    );
    expect(handler).not.toHaveBeenCalled();
    expect(result.headers.get(EDGE_PAGE_CACHE_HEADER)).toBe("HIT");
    expect(result.headers.get("cache-control")).toBe(SERVED_CACHE_CONTROL);
    expect(await result.text()).toBe("<html>cached</html>");
    expect(cache.match).toHaveBeenCalledWith(cacheKeyFor(req("/categories/rice"), VERSION));
  });

  it("R7: a miss calls the handler once and passes its status, body and Cache-Control through", async () => {
    const { cache, ctx, settle } = doubles();
    const handler = vi.fn(async () => html("<html>live</html>"));
    const result = await handleWithEdgePageCache(
      req("/categories/rice"),
      handler,
      cache,
      VERSION,
      ctx,
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(result.status).toBe(200);
    expect(result.headers.get(EDGE_PAGE_CACHE_HEADER)).toBe("MISS");
    expect(result.headers.get("cache-control")).toBe(NEXT_CACHE_CONTROL);
    expect(await result.text()).toBe("<html>live</html>");
    await settle();
  });

  it.each([
    ["a non-200 status", () => html("<html>gone</html>", { status: 404 })],
    ["a Set-Cookie header", () => html(undefined, { headers: { "set-cookie": "store_cart=x" } })],
    [
      "a non-page content type",
      () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }),
    ],
    [
      "React's error digest in the body",
      () => html('<html><template data-dgst="123"></template></html>'),
    ],
  ])("R8: does not store a response with %s", async (_label, make) => {
    const { cache, ctx, settle } = doubles();
    const result = await handleWithEdgePageCache(
      req("/categories/rice"),
      async () => make(),
      cache,
      VERSION,
      ctx,
    );
    await result.text();
    await settle();
    expect(cache.put).not.toHaveBeenCalled();
    expect(result.headers.get(EDGE_PAGE_CACHE_HEADER)).toBe("MISS");
  });

  it("R8/R9: stores a clean page under the versioned key, edge-cacheable with no Set-Cookie or Vary", async () => {
    const { cache, ctx, settle } = doubles();
    const result = await handleWithEdgePageCache(
      req("/categories/rice"),
      async () => html("<html>clean</html>"),
      cache,
      VERSION,
      ctx,
    );
    expect(await result.text()).toBe("<html>clean</html>");
    await settle();
    expect(cache.put).toHaveBeenCalledTimes(1);
    const [key, copy] = cache.put.mock.calls[0];
    expect(key).toBe(cacheKeyFor(req("/categories/rice"), VERSION));
    expect(copy.headers.get("cache-control")).toBe(
      `public, s-maxage=${EDGE_PAGE_CACHE_TTL_SECONDS}`,
    );
    expect(EDGE_PAGE_CACHE_TTL_SECONDS).toBe(600);
    expect(copy.headers.has("set-cookie")).toBe(false);
    expect(copy.headers.has("vary")).toBe(false);
    expect(await copy.text()).toBe("<html>clean</html>");
  });

  it("R9: returns before the handler's body has finished streaming", async () => {
    const { cache, ctx, settle } = doubles();
    let finish: () => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("<html>first"));
        finish = () => {
          controller.enqueue(new TextEncoder().encode(" last</html>"));
          controller.close();
        };
      },
    });
    const result = await handleWithEdgePageCache(
      req("/categories/rice"),
      async () => new Response(body, { status: 200, headers: { "content-type": "text/html" } }),
      cache,
      VERSION,
      ctx,
    );
    expect(result.headers.get(EDGE_PAGE_CACHE_HEADER)).toBe("MISS");
    finish();
    expect(await result.text()).toBe("<html>first last</html>");
    await settle();
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  it("R10: a throwing match falls open to the live page, with one warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { cache, ctx, settle } = doubles();
    cache.match.mockRejectedValueOnce(new Error("cache down"));
    const result = await handleWithEdgePageCache(
      req("/categories/rice"),
      async () => html("<html>live</html>"),
      cache,
      VERSION,
      ctx,
    );
    expect(await result.text()).toBe("<html>live</html>");
    expect(result.headers.get(EDGE_PAGE_CACHE_HEADER)).toBe("MISS");
    await settle();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toMatch(/^\[edge-page-cache\]/);
  });

  it("R10: a rejecting put leaves the client response intact, with one warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { cache, ctx, settle } = doubles();
    cache.put.mockRejectedValueOnce(new Error("put refused"));
    const result = await handleWithEdgePageCache(
      req("/categories/rice"),
      async () => html("<html>live</html>"),
      cache,
      VERSION,
      ctx,
    );
    expect(await result.text()).toBe("<html>live</html>");
    await expect(settle()).resolves.toBeDefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toMatch(/^\[edge-page-cache\]/);
  });
});
