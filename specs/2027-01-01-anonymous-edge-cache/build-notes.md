# Edge-cache anonymous storefront pages (build notes)

Written at the end of Build (2027-01-01), before the Clear. Worktree
`E:\GitRepositories\shoplocal-wt-1969`, branch `feature/1969-anonymous-edge-cache`, cut from
`origin/staging` at `109b661c`. Spec commit `01f59010`. The worktree has its **own**
`npm ci` and `db:generate`, so no junction to the main checkout's `node_modules`.

## What changed and why

- **`lib/edge-page-cache.ts` (new).** All the logic, as plain functions with the handler, cache,
  version id and `ctx` passed in (R1, design for testability):
  - `isEligibleRequest` and `isCacheablePath` (R3).
  - `cacheKeyFor` (R5).
  - `handleWithEdgePageCache`, which covers hit (R6), miss (R7), the store decision (R8/R9) and
    fail-open (R10).
  - Exported constants: `EDGE_PAGE_CACHE_TTL_SECONDS = 600`, `EDGE_PAGE_CACHE_HEADER`,
    `CACHE_KEY_VERSION_PARAM` (`__epc`), `SERVED_CACHE_CONTROL` and `ERROR_DIGEST_MARKER`
    (`data-dgst`).

  Header-level storability (status 200, no `Set-Cookie`, content type) is checked **before** the
  body is tee'd, so a non-storable response costs nothing extra. Only a potentially storable one is
  split: the client gets one branch at once, and `storeIfClean` reads the other in full inside
  `ctx.waitUntil`, checks it for `data-dgst`, and `put`s a copy with `public, s-maxage=600` and no
  `Set-Cookie`/`Vary`.
- **`worker.ts` (new, repo root).** This is the Worker `main`. It imports `./.open-next/worker.js`
  and delegates `fetch` to `handleWithEdgePageCache(request, () => nextWorker.fetch(request, env, ctx), edgeCache, env.CF_VERSION_METADATA?.id, ctx)`.
  It contains no `if`, no header reads and no cache method calls (R1).
- **`wrangler.toml`.**
  - `main = "worker.ts"`, with a comment.
  - `[version_metadata] binding = "CF_VERSION_METADATA"` at the top level, plus
    `[env.<x>.version_metadata]` for staging, production, afc-staging and afc-production (R2). Each
    env table sits after that env's `JOB_SIGNALS` KV block and before the comment that belongs to
    its `vars` table. The production one was first dropped between a comment and `[env.production.vars]`;
    I moved it.
- **`app/robots.ts`.** `/search` added to `DISALLOWED_PATHS`, with a comment (R11).
- **Tests.**
  - `tests/edge-page-cache.test.ts` (new): 47 cases covering R3–R10, including a streaming case
    that would deadlock if the wrapper buffered the body first.
  - `tests/edge-page-cache-config.test.ts` (new): R1 `main`, and R2's five tables.
  - `tests/robots.test.ts`: a new case for `/search`.
- **Docs (R12).**
  - `specs/architecture.md` §3.4: the "NOT edge-cached today" bullet is replaced by the current
    rule, including the explicit TTL-not-write-invalidated exception, and #876 is kept as history.
    Version bumped to 1.51.0.
  - `docs/developer-portal/runtime-pitfalls.md`: the "exists nowhere in this repo" claim is
    corrected, and a new bullet covers Cache API refusals (413 on no-store, Set-Cookie never cached,
    per data centre, no purge-by-URL for custom keys). Version 1.7.0.
  - `docs/staff-playbook/staff-tabs-guide.md` Catalogue section: a "When shoppers see a change"
    paragraph (10 minutes for not-signed-in visitors). Version 2.39.0.
- **Handoff.** `docs/model-handoff.md` In-Flight Work gains a `#1969` entry, covering the bill, the
  new `main`, the AFC route risk, the open owner actions and the follow-ups. Version 1.186.0.
- **Gate 4.** `CHANGELOG.md` `[Unreleased]` entry.
- **Deferred items filed** (board: P10, Backlog): `#1970`, purge on staff edit (needs a Worker
  purge token), and `#1971`, collapsing `getAvailableFacets`' 8 flag COUNT probes.

**Evidence gathered in Build** (not a substitute for Validate):

| Check | Result |
|---|---|
| `npx opennextjs-cloudflare build` | exit 0 |
| `npx wrangler deploy --dry-run --env staging --outdir %TEMP%/dry-1969` | exit 0; lists `env.CF_VERSION_METADATA  Worker Version Metadata`; the bundled `worker.js` contains `x-edge-page-cache` and `__epc` |
| `npm run typecheck`, with and without `.open-next` present | exit 0 both times |
| `npm run lint` and `npm run format:check` | exit 0 |
| `npx vitest run --maxWorkers=4`, run alone | 586 files passed (7 skipped), 8473 tests passed (11 skipped) |
| `kms:validate`, `kms:build-index`, `kms:coverage` | 0 failing; baseline matches |
| `npm run kms:assemble:internal`, then `npx next build` in `kms/site-internal` | 464 docs copied; site build exit 0 |

`npm run preview` was **not** run in Build. R13's local pre-check and the staging checks are
Validate's.

## Decisions taken during the build

- **`// @ts-ignore` on the `.open-next/worker.js` import**, not `@ts-expect-error`. `allowJs` is on,
  so once a local build exists the import resolves, and an `@ts-expect-error` would itself fail
  typecheck as unused. Before a build (CI's typecheck) the file is absent. `@ts-ignore` is correct in
  both states, and both were run. ESLint here doesn't enable `ban-ts-comment`.
- **`caches` cast in `worker.ts`:** `(caches as unknown as { default: PageCache }).default`.
  tsconfig's `dom` lib types the global `caches` as the browser `CacheStorage`, which has no
  `default` (typecheck error TS2339). The cast narrows it to the module's own `PageCache` interface
  and is a property read, not a cache call, so R1's "no cache calls in `worker.ts`" holds.
- **Relative imports in `worker.ts`** (`./lib/edge-page-cache`), not `@/`, so wrangler's esbuild
  doesn't depend on tsconfig path resolution.
- **Empty `Cookie` header counts as no cookie** (R3b says "absent or the empty string"). A test
  covers it.
- **`/terms/extra` is ineligible.** Exact paths match exactly. Only the four prefix paths match
  beneath themselves.
- **A hit is rebuilt as a new `Response`** (cached headers may be immutable), with the header set
  to `HIT` and `Cache-Control` set to `SERVED_CACHE_CONTROL`. The stored `s-maxage` therefore never
  reaches a browser.
- **The Durable Object re-exports of OpenNext's worker** (`DOQueueHandler` and others) are not
  re-exported by `worker.ts`. `wrangler.toml` binds no Durable Object, and the dry-run accepted the
  bundle.

## Deviations from the spec

None.

## Known-shaky areas

- **R13 on the AFC cell (zone routes).** Cloudflare documents the Cache API on Custom Domains only.
  `staging.aheedfoodcentre.co.uk/*` is a route. If it never HITs, the live Aheed site gets no saving,
  and the spec counts that as a failure of the slice. Check this one first on staging.
- **`CF_VERSION_METADATA` under `npm run preview`** is undocumented. If `wrangler dev` provides no
  id, every request is ineligible locally (fail open, no header), and the preview pre-check reads
  UNVERIFIED. That is expected by the spec; staging decides.
- **`data-dgst` as the failed-boundary marker** is covered by a fixture only. It has never been
  observed in a real failing staging response. React 19 emits it for a Suspense boundary that errors
  on the server. If a real Neon failure renders some other marker, a broken page could be cached for
  10 minutes. To probe on preview, make the database unreachable and request `/` or a category with
  no cookie: the response must not be stored (the next request is still `MISS`, not `HIT`).
- **`cache.put` accepting the stored copy** rests on the docs: it honours `s-maxage`, and it refuses
  `private`/`no-store` with a 413 that the promise does not surface. A silent refusal shows only as
  `MISS` on every repeat, so R13's two-request check is the real proof.
- **Staleness across vendors is by key only.** Each host is its own key. A vendor whose storefront
  answers on two hosts caches each host separately, which is correct but halves the hit rate for
  that vendor.
- **Tests run on Node's `Request`/`Response`**, not workerd's. Header immutability and `tee()`
  behave slightly differently in workerd. The preview and staging runs are the real check.
