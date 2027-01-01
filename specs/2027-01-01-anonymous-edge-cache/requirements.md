# Edge-cache anonymous storefront pages (requirements / acceptance criteria)

Closes #1969. Crawler traffic keeps Neon awake because every storefront request queries the
database, even for a visitor with no cookies. This slice adds a thin Worker entry that serves
cookie-less `GET`s for an allowlist of public storefront paths from the Workers Cache API for 600
seconds. The cache key is the request URL plus the Worker version id, and on a hit the OpenNext
handler (and so Prisma and Neon) does not run. It also disallows `/search` in `robots.txt`.
`plan.md` carries the reasoning, the owner's choices (edge page cache; 10-minute TTL) and what is
excluded.

Terms used below:
- **the handler** is the `fetch` of OpenNext's generated `.open-next/worker.js` default export.
- **eligible request** is a request that satisfies every condition in R3.
- **the header** is the response header `x-edge-page-cache`.

R1. `wrangler.toml` has top-level `main = "worker.ts"`, no `[env.*]` table sets `main`, and
    `worker.ts` exists at the repository root. Its default export's `fetch(request, env, ctx)`
    calls a function exported by `lib/edge-page-cache.ts`, passing the handler, `caches.default`,
    `env.CF_VERSION_METADATA?.id` and `ctx`. `worker.ts` contains no other request logic: no
    `if` on the request, no header reads, no cache calls.

R2. `wrangler.toml` declares `[version_metadata]` with `binding = "CF_VERSION_METADATA"` at the top
    level, and `[env.staging.version_metadata]`, `[env.production.version_metadata]`,
    `[env.afc-staging.version_metadata]` and `[env.afc-production.version_metadata]` each with the
    same binding name. `tests/edge-page-cache-config.test.ts` reads `wrangler.toml` and fails if
    any of the five is missing, or if `main` is not `"worker.ts"`.

R3. A request is eligible if and only if **all** of these hold. The eligibility function is
    exported from `lib/edge-page-cache.ts`, and `tests/edge-page-cache.test.ts` has at least one
    case that fails each condition (a–f) individually and one that passes all of them:
    a. the method is `GET` (so `HEAD` and `POST` are not eligible);
    b. there is no `Cookie` header, or it is the empty string;
    c. there is no `Authorization` header;
    d. none of the headers `RSC`, `Next-Action`, `Next-Router-Prefetch`, `Next-Router-State-Tree`
       is present, and the URL has no `_rsc` query parameter;
    e. the path is exactly one of `/`, `/search`, `/terms`, `/privacy`, `/whatsapp-offers`,
       `/sitemap.xml`, `/robots.txt`, **or** equals or starts with `P + "/"` for P in
       `/categories`, `/products`, `/bundles`, `/help`. (So `/categoriesx`, `/staff`, `/api/...`,
       `/account`, `/cart`, `/checkout`, `/login` are not eligible.);
    f. the version id passed in is a non-empty string.

R4. For an ineligible request, the wrapper returns **the same `Response` object** the handler
    returned: no header added, no cache read, no cache write. A unit test asserts object identity
    and zero calls on the cache double.

R5. The cache key for an eligible request is the request URL with one query parameter appended,
    `__epc=<version id>`, keeping its scheme, host, path and existing query. A unit test asserts
    that two requests differing only in host, only in path, only in query, or only in version id
    produce four different keys, and that identical inputs produce identical keys.

R6. **Hit:** for an eligible request whose key `cache.match` finds, the wrapper returns that
    response without calling the handler (the unit test asserts zero handler calls). The response
    has the header `HIT`, and its `Cache-Control` is exactly
    `private, no-cache, no-store, max-age=0, must-revalidate`.

R7. **Miss:** for an eligible request with no cached entry, the handler is called exactly once.
    The client response has the header `MISS`, the handler's status and body unchanged, and the
    handler's `Cache-Control` unchanged.

R8. On a miss, a copy is stored (`cache.put` under the R5 key, scheduled through `ctx.waitUntil`)
    **only if** the status is 200, there is no `Set-Cookie` header, the `Content-Type` starts with
    `text/html`, `application/xml`, `text/xml` or `text/plain`, and the full body does not contain
    the substring `data-dgst`. Otherwise `cache.put` is not called. `tests/edge-page-cache.test.ts`
    has a case for each of the five rejection reasons (non-200, `Set-Cookie`, other content type,
    `data-dgst` in the body, and one accepted case).

R9. The stored copy has `Cache-Control: public, s-maxage=600` and no `Set-Cookie` or `Vary` header.
    The `600` comes from one exported constant in `lib/edge-page-cache.ts` (`EDGE_PAGE_CACHE_TTL_SECONDS`).
    The client-side body on a miss is delivered from a tee of the handler's stream (the wrapper
    does not `await` the full body before returning).

R10. If `cache.match` or `cache.put` throws or rejects, the request is still answered by the
     handler's response, and one `console.warn` starting with `[edge-page-cache]` is logged. A unit
     test covers a throwing `match` (the result is the handler's body with the header `MISS`) and a
     rejecting `put` (no unhandled rejection; the client response is unaffected).

R11. `app/robots.ts`'s `DISALLOWED_PATHS` includes `"/search"`, and `tests/robots.test.ts` asserts
     that the indexable-environment output disallows `/search`.

R12. Documentation reflects the new standing behaviour:
     - `specs/architecture.md` §3.4 "Caching" replaces the bullet beginning "**Storefront HTML is
       NOT edge-cached today**" with the current rule: which requests are cached, the TTL, the
       version-keyed cache key, the fail-open behaviour, and where the code lives. It says
       explicitly that this cache is bounded by its TTL and **not** invalidated on write, as an
       exception to the section's closing "tag-based invalidation on write" bullet. It keeps the
       #876 measurement as history.
     - `docs/developer-portal/runtime-pitfalls.md`'s "Cloudflare edge caching of Worker routes"
       section no longer claims the Cache API "exists nowhere in this repo", and names
       `lib/edge-page-cache.ts`.
     - `docs/staff-playbook/staff-tabs-guide.md` tells staff that shoppers who are not signed in
       may see a catalogue change up to 10 minutes later, while a signed-in view is immediate.

R13. On staging, after the slice's deploy:
     - on `aheed-staging.merqify.com` (a Custom Domain), two consecutive cookie-less `GET`s of one
       category page return the header `MISS` then `HIT`;
     - the same `GET` sent with a `Cookie` header returns no header;
     - `/staff` returns no header;
     - on `staging.aheedfoodcentre.co.uk` (a zone **route**, where Cloudflare's docs do not say
       whether the Cache API functions), the same cookie-less pair also returns `MISS` then `HIT`.
       This cell mirrors the live trading site `www.aheedfoodcentre.co.uk`, so a result of `MISS`
       twice is a **failure** of this slice, not a known limit.

R14. No `middleware.ts`, `proxy.ts` or `export const runtime = "edge"` is added anywhere by this
     slice.

R15. `CHANGELOG.md` updated (Gate 4).

R16. `lint`, `typecheck`, `test`, `format:check` all remain green after this slice, and
     `npm run build` exits 0.
