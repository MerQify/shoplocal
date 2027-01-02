# Edge-cache anonymous storefront pages (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests. Avoid testing the same behaviour multiple times at different levels unless doing so provides additional confidence.
>
> **The Main Principle:**
> - **Build:** Did we build the component correctly?
> - **Validate:** Does the feature work correctly in the real system?
> - **Release:** Is the complete system safe, reliable, and ready for users?

## Testing Areas

Every feature should have appropriate **Unit** and **Integration** testing, followed by relevant validation testing. Broader testing mainly happens before release. However, testing is risk-based: features involving auth, payments, UI changes, performance-sensitive APIs, databases, or external dependencies require additional relevant testing earlier.

1. **Unit Testing**: `tests/edge-page-cache.test.ts` (the pure wrapper with a handler double, a cache double and a `ctx` double), `tests/robots.test.ts`, and `tests/edge-page-cache-config.test.ts` (`wrangler.toml`).
2. **Integration Testing**: `npm run preview` (a real `workerd` with a real Cache API implementation), followed by the real staging deploy.
3. **System / End-to-End Testing**: SC-1 on staging.
4. **Regression & Acceptance Testing**: the full Vitest suite, the build, and a signed-in journey on staging (SC-2).
5. **Performance & Resilience Testing**: fail-open cases in the unit suite (R10). The Neon saving is measured after production (plan.md, open items), not here.
6. **Security & Accessibility Testing**: the ineligibility cases (R3/R4) are the security surface, because a personalised or staff page must never be stored. There are no UI changes.

**Shell note (Windows Git Bash):** never use `curl -o /dev/null`, because Git Bash rewrites the path and reports HTTP `000` (CLAUDE.md). Pipe instead: `curl -sS -i <url> | grep -iE '^(HTTP|x-edge-page-cache|cache-control)'`. Use `GET`, never `curl -I`: `HEAD` is deliberately not eligible.

---

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | `grep -n '^main' wrangler.toml` prints exactly `main = "worker.ts"`. `grep -nE '^\s*main\s*=' wrangler.toml` prints that single line only (no env override). `worker.ts` exists at the root. Read it: its `fetch` body is one call into `lib/edge-page-cache.ts` passing the handler, `caches.default`, `env.CF_VERSION_METADATA?.id` and `ctx`. **Fail** on any `if`, header read, or `caches` method call in `worker.ts`. |
| R2  | Unit | `grep -n 'version_metadata' -A1 wrangler.toml` shows five tables (top level, `env.staging`, `env.production`, `env.afc-staging`, `env.afc-production`), each followed by `binding = "CF_VERSION_METADATA"`. `npx vitest run --maxWorkers=4 tests/edge-page-cache-config.test.ts` exits 0. Then delete one env's table locally and confirm the test fails; restore it. |
| R3  | Unit | `npx vitest run --maxWorkers=4 tests/edge-page-cache.test.ts` exits 0. Read the file: there is a case failing each of a–f on its own (including `HEAD`, a `Cookie: a=b` request, an `Authorization` request, each of the four router headers, a `?_rsc=` URL, `/categoriesx`, `/staff`, `/api/health`, `/account`, `/cart`, `/checkout`, `/login`, and an empty version id), plus one case per allowlisted path in R3e that passes. **Fail** if any listed case is absent. |
| R4  | Unit | In the same file, an ineligible-request case asserts `toBe` (object identity) on the handler's `Response`, and zero calls to both `match` and `put` on the cache double. |
| R5  | Unit | In the same file, a key case builds keys for (host A, path P, query Q, version V) and variants changing each of host, path, query and version. It asserts 5 distinct strings, that each contains `__epc=` plus its version, and that the same inputs built twice give equal strings. |
| R6  | Unit | A hit case: the cache double's `match` returns a stored response. The assertions: the handler double was called 0 times, `x-edge-page-cache` is `HIT`, and `cache-control` is exactly `private, no-cache, no-store, max-age=0, must-revalidate`. |
| R7  | Unit | A miss case: the handler is called exactly once, `x-edge-page-cache` is `MISS`, and status, body text and `cache-control` equal the handler's. |
| R8  | Unit | Cases where the handler answers 404, 200 with `Set-Cookie`, 200 `application/json`, and 200 `text/html` whose body contains `data-dgst`: after awaiting every promise passed to the `ctx.waitUntil` double, `put` was called 0 times. Then 200 `text/html; charset=utf-8` with a clean body: `put` was called once, with the R5 key. |
| R9  | Unit | In the accepted R8 case, the response given to `put` has `cache-control` `public, s-maxage=600`, and no `set-cookie` or `vary`. `grep -n 'EDGE_PAGE_CACHE_TTL_SECONDS' lib/edge-page-cache.ts` shows one `export const ... = 600` and the value is not repeated as a literal elsewhere in the file. Streaming: read the miss path and confirm the client response body is a `tee()` branch (or equivalent stream split) and the wrapper does not `await` `text()`/`arrayBuffer()` of the client branch before returning. **Fail** if the whole body is buffered first. |
| R10 | Unit | A case whose `match` throws, and a case whose `put` rejects. Both resolve to the handler's body, the first with `x-edge-page-cache: MISS`. A `console.warn` spy records one call starting with `[edge-page-cache]` in each. Vitest reports no unhandled rejection. |
| R11 | Unit | `grep -n 'DISALLOWED_PATHS' app/robots.ts` shows `"/search"` in the array. `npx vitest run --maxWorkers=4 tests/robots.test.ts` exits 0, and the file asserts `/search` is in the indexable-environment `disallow`. |
| R12 | Unit | `grep -n 'Storefront HTML is NOT edge-cached today' specs/architecture.md` finds it only as history, if at all (not as the current rule). The §3.4 Caching list has a bullet naming `lib/edge-page-cache.ts`, the 600-second TTL, the `__epc` version key and fail-open behaviour. `grep -n 'edge-page-cache' docs/developer-portal/runtime-pitfalls.md` matches, and the sentence "neither of which exists anywhere in this repo" is gone. `grep -n -i '10 minutes' docs/staff-playbook/staff-tabs-guide.md` finds the not-signed-in sentence. Then `npm run kms:assemble:internal` and a Next build in `kms/site-internal` both exit 0. |
| R13 | E2E | After the staging deploy that carries this slice, read a category URL from `https://aheed-staging.merqify.com/sitemap.xml`, or use `/categories` if the sitemap is empty (staging is non-indexable). Run `curl -sS -i <url> \| grep -iE '^(HTTP\|x-edge-page-cache)'` twice in a row. The first shows `200` and `MISS` (or `HIT` if already warm), and the second shows `HIT`. Then `curl -sS -i -H 'Cookie: probe=1' <url> \| grep -ic '^x-edge-page-cache'` prints `0`. And `curl -sS -i https://aheed-staging.merqify.com/staff \| grep -ic '^x-edge-page-cache'` prints `0`. Repeat the two-curl pair against `https://staging.aheedfoodcentre.co.uk/categories`: the second must show `HIT`. **`MISS` twice there fails R13** (the AFC cell is a zone route). **If either host answers with a redirect to `cloudflareaccess.com`**, staging has been put behind Cloudflare Access: record "R13 BLOCKED by Access" and ask the owner for a service token. Do not mark it passed. **Local pre-check (not the decider):** `npm run preview`, then the same two curls against `http://localhost:8787/categories`. If the second is not `HIT` there, record "preview: UNVERIFIED (binding or cache absent in wrangler dev)" and let staging decide. |
| R14 | Unit | `git diff --name-only origin/staging...HEAD` lists no `middleware.ts` or `proxy.ts`, and `git diff origin/staging...HEAD \| grep -c "runtime = \"edge\""` prints `0`. |
| R15 | Unit | `git diff origin/staging...HEAD -- CHANGELOG.md` shows an entry citing `#1969`. |
| R16 | Unit | CI on the PR is green. Locally: `npm run lint`, `npm run typecheck`, `npm run format:check` and `npm run build` each exit 0, and then, alone, `npx vitest run --maxWorkers=4` exits 0. |

## Staging checks

What a person who did not build this slice does on **staging**, before the release reaches
production (gate 5, `specs/sdd-workflow.md` → Release).

### SC-1: anonymous pages come from the cache, signed-in pages do not

- **Covers:** #1969
- **Prerequisites:** a terminal with `curl`, and a private browser window.
- **Automated tests:** `tests/edge-page-cache.test.ts`, `tests/robots.test.ts`

1. Run `curl -sS -i https://aheed-staging.merqify.com/categories | grep -i x-edge-page-cache` twice.
   *Expected:* the second run prints `x-edge-page-cache: HIT`. **Fail** if neither run prints the header.
2. Run `curl -sS -i -H 'Cookie: probe=1' https://aheed-staging.merqify.com/categories | grep -ic x-edge-page-cache`.
   *Expected:* `0` (a visitor with any cookie always gets the live page).
3. Repeat step 1 with `https://staging.aheedfoodcentre.co.uk/categories`.
   *Expected:* the second run prints `x-edge-page-cache: HIT`. **Fail** if both print `MISS`: the
   live Aheed site uses the same kind of hosting, so it would get no saving.
4. Run `curl -sS https://aheed-staging.merqify.com/robots.txt`.
   *Expected:* `Disallow: /` (staging stays non-indexable; production gains `Disallow: /search`).

### SC-2: a staff change shows immediately to staff and within 10 minutes to everyone else

- **Covers:** #1969
- **Prerequisites:** the demo staff (owner) account for aheed-staging (password from the owner).
- **Automated tests:** none (this is the cache's real TTL)

1. In a private window (no cookies), open one product page on https://aheed-staging.merqify.com
   and note its price. Sign in as staff in a normal window and change that product's price.
   *Expected:* the signed-in window's product page shows the new price straight away.
2. Reload the private window's product page.
   *Expected:* it may still show the old price, but it shows the new one within 10 minutes of the
   first private-window visit. **Fail** if it still shows the old price after 11 minutes. Put the
   price back afterwards.

## Validation results: 2 Jan 2027

Run in the session that built the slice (Opus 5.5, under the owner's below-60% rule), so it is
**not independent**. Every row was re-run, not taken from the build notes.

| Req | Result | Evidence |
|-----|--------|----------|
| R1 | Pass | `main = "worker.ts"` is the only `main` line. `worker.ts`'s `fetch` is one call into `handleWithEdgePageCache`, with no `if`, header read or cache method call. |
| R2 | Pass | Five `version_metadata` tables, each with `binding = "CF_VERSION_METADATA"`. Mutation: deleting `[env.afc-staging.version_metadata]` (table count 5 → 4) made the config test fail, 1 of 6. The file was restored and the tree is clean. |
| R3–R10 | Pass | Every case this table lists is in `tests/edge-page-cache.test.ts` and passes. R5 asserts `__epc=<version>` on 2 of the 5 keys; the other 3 share the same version. The client branch is a `tee()`, and the streaming test returns before the body finishes. |
| R11 | Pass | `"/search"` is in `DISALLOWED_PATHS`, and the test passes. |
| R12 | Pass | The §3.4 bullet names the file, the 600 s TTL, `__epc` and fail-open; #876 is kept as history. The pitfalls claim is gone. The staff guide has the 10-minute sentence. `kms:assemble:internal` and the `kms/site-internal` build exit 0. |
| R13 | Pass (Ship) | **Preview pre-check:** a real `workerd` with the binding (`local`) gave `/robots.txt` `MISS` then `HIT`; a cookie got no header; `/staff` got no header; a database-down 500 was not stored. **Staging:** see the ship record below. |
| R14 | Pass | No `middleware.ts` or `proxy.ts`. The one `runtime = "edge"` line in the diff is R14's own text in this spec. |
| R15 | Pass | The `CHANGELOG.md` `[Unreleased]` entry cites `#1969`. |
| R16 | Pass | Locally, lint, format, typecheck and build exit 0. Vitest `--maxWorkers=4` had 2 failures in untouched files (`halal-claims`, `image-library-client`), both slow timeouts, and both pass when re-run. CI's `quality` (full vitest on Linux) passed on PR #1972. |

**Beyond the rows:**
- **Cross-vendor poisoning:** tenant resolution reads `Host`, which is also the key's host, so a
  page can't be cached under another vendor's key.
- **Forged headers:** `x-forwarded-proto` reaches only a signed-in user's referral URL, never an
  anonymous render.
- **Per-request values:** there is no CSP nonce, so no per-request value is shared.
- **`data-dgst` is still unproven:** a real streamed failure that answers 200 could not be
  reproduced. A fully-down database gives a 500, which is not stored.

## Ship record: 2 Jan 2027

- **PR #1972** into `staging`, squash-merged as `bb76d4da` at 08:02:37Z. CI passed `quality`,
  `kms` and `docs-gates`.
- **`deploy-staging` run 53269659922** passed `quality`, `kms`, `deploy`, `deploy-afc` and
  `e2e / suite` (**19 passed, 0 flaky**). `/api/health` on aheed-staging and
  staging.aheedfoodcentre.co.uk reports `bb76d4d`, with `db.ok` `true` and the reference database
  reachable, with its sources listed.
- **R13: Pass.**
  - `/categories`, cookie-less, gave `MISS` → `HIT` → `HIT` on `staging.aheedfoodcentre.co.uk` (the
    zone route) and on `aheed-staging.merqify.com`, and `MISS` → `HIT` on
    `srimart-staging.merqify.com`.
  - `/products/punjabi-samosa` on AFC gave `MISS` → `HIT`.
  - `-H 'Cookie: probe=1'` returned no header. `/staff` returned `307` to `/login` with no header.
  - A `HIT` body ends in `</html>`, has no `data-dgst`, and shows the same `<title>` as the live
    render. On AFC it was the same byte size (357,375).
  - Several requests failed with `curl: (35) Recv failure: Connection was reset`. This was local
    network noise, and each passed on retry.
- **SC-1:** steps 1–4 are the checks above, and they pass. **SC-2 (owner, staff sign-in): not run.**
- The board moved to **In Review**. The post-ship guide is on `#1969` and in the operator runbook,
  "Anonymous edge page cache (#1969)".
