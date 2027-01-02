---
id: 2027-01-01-anonymous-edge-cache-plan
title: "Edge-cache anonymous storefront pages so crawlers stop keeping Neon awake (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2027-01-01
visibility: internal
summary: "#1969. A Worker-level Cache API wrapper serves cookie-less storefront GETs from Cloudflare's edge for 10 minutes, keyed by host, URL and Worker version, so crawler traffic stops waking Neon. robots.txt also disallows /search."
tags: [cloudflare, cache, neon, cost, seo, p10]
related: [2026-11-18-deploy-cache-purge-and-skew, 2026-10-28-event-gated-jobs, 2026-10-05-p955-996-994-crawlability]
---

# Edge-cache anonymous storefront pages (plan)

Closes #1969. Requirements: `requirements.md`. Checks: `validation.md`.

## Why this exists

The December 2026 Neon bill was **$35.18 with no trading**. That is about 332 CU-hours at Launch's
$0.106/CU-hour, roughly two databases at 0.25 CU that almost never suspended. Cloudflare's AI Crawl
Control showed about **17.7k allowed crawler requests in 7 days** (about 1.7 a minute; GPTBot, BingBot,
Meta-ExternalAgent, Baidu, Googlebot and others). Neon suspends only after 5 minutes idle
(`NEON_SUSPEND_AFTER_MS`, `lib/job-signal-keys.ts`), so a request more often than that keeps a
database awake all the time.

Every storefront route is `force-dynamic`. A visitor with **no cookies** still reaches Neon on every
page: the host → vendor lookup (`lib/tenant.ts`, `getCurrentVendorIdOrNull`) and the vendor profile
(`lib/vendor-service.ts`, `getCurrentVendorProfile`) run in `app/(storefront)/layout.tsx`, the
category and search pages add `getAvailableFacets()`'s 14 parallel queries
(`lib/repositories/products.ts`), and the homepage, product pages and `/sitemap.xml` add their own
reads. The cart costs nothing for such a visitor (`lib/cart-summary.ts` returns empty with no cookie).

Crawlers send no cookies, so they are exactly this visitor. Blocking them is not enough: Bing and
Google alone come to about one request every 2 minutes, and the owner wants both for search and AI
search.

## Approach (owner-chosen at Propose, 2027-01-01)

**Serve cookie-less storefront `GET`s from Cloudflare's edge cache for 10 minutes, using the Workers
Cache API (`caches.default`) in a thin wrapper around the OpenNext handler.** On a cache hit the
OpenNext handler never runs, so neither does Next nor Prisma, and Neon is not contacted.

- **Where:** `wrangler.toml`'s `main` changes from `.open-next/worker.js` to a new repo-root entry
  `worker.ts`. It imports OpenNext's generated worker and wraps its `fetch`. All logic lives in
  `lib/edge-page-cache.ts` as plain functions that take the handler, the cache, the version id and
  `ctx` as parameters, so they can be unit-tested with doubles and `worker.ts` stays delegation only.
  This is **not** `middleware.ts`/`proxy.ts` (CLAUDE.md forbids both). The wrapper runs before
  Next, in the same place OpenNext's own image and skew handling run.
- **Which requests:** `GET`, no `Cookie` header, no `Authorization` header, no Next router or
  server-action headers (`RSC`, `Next-Action`, `Next-Router-Prefetch`, `Next-Router-State-Tree`), no
  `_rsc` query parameter, and a path on a short **allowlist** of public catalogue and content pages.
  An allowlist, not a denylist, so a route added later (staff, API, auth) is never cached by
  default. "No Cookie header at all" is deliberately blunter than "no session cookie". It cannot
  leak a personalised page however cookie names change. Crawlers send no cookies, and a human who
  has any cookie (consent, delivery postcode, cart) simply gets the live page as today.
- **Which responses are stored:** status 200, no `Set-Cookie`, an HTML/XML/plain-text content type,
  and a body without React's server-error digest marker (`data-dgst`). That marker check matters
  because the header and homepage stream through `<Suspense>`
  (`components/layout/Header.tsx`, `StorefrontChrome.tsx`, `ClassicHomePage.tsx`), so a database
  failure inside a boundary still answers **200**. Without the check, one Neon blip would be cached
  as the page for 10 minutes. The client response is streamed (the body is tee'd), and the
  store-or-not decision runs in `ctx.waitUntil` once the copy has been read in full, so
  time-to-first-byte does not change on a miss.
- **Cache key:** the request URL (same host, so each vendor and cell stays separate per ADR-004)
  plus a `__epc=<Worker version id>` query parameter. The version id comes from a new
  `CF_VERSION_METADATA` binding. A deploy therefore never serves a page rendered by the previous
  build, whose `/_next/static` chunk names no longer exist. It also does not depend on the
  post-deploy purge (#1644/#1664), which is best-effort by design. A rollback returns to its own
  version's entries, which match its own assets. If the binding is missing, the request bypasses
  the cache, so it fails open to today's behaviour.
- **TTL:** **600 seconds** (owner choice). The stored copy carries `Cache-Control: public,
  s-maxage=600` so `cache.put` accepts it (Next's own `private, no-store` would be refused with a
  413 that `put()` does not surface). A served hit is sent with Next's original
  `private, no-cache, no-store, max-age=0, must-revalidate`, so browsers and other caches still
  don't store storefront HTML.
- **Observability:** an eligible request's response carries `x-edge-page-cache: HIT` or `MISS`. An
  ineligible request's response is returned untouched (no header), so staff, API and auth responses
  are byte-for-byte what they are today.
- **Fails open:** any exception from `caches.default` is logged with `[edge-page-cache]` and the
  request is served live.

Also in scope: `app/robots.ts` adds `/search` to `DISALLOWED_PATHS`. `/search` is already absent
from the sitemap (`app/sitemap.ts`), but crawlers still walk its filter combinations, and each one
is a fresh cache key.

## What shoppers and staff will notice

- A visitor with no cookies may see a price, stock badge or offer **up to 10 minutes old**. Adding
  to the cart, the cart and checkout always read live (they are cookie-bearing or `POST`), so
  nothing can be bought at a stale price or past its stock.
- Staff, and any signed-in shopper, always see live pages (they carry cookies). A staff member who
  checks a change in a **private window** may see the old page for up to 10 minutes. The staff
  playbook says so (R12).

## Known limits (stated, not solved)

- **The Cache API is per data centre and does not use tiered cache** (Cloudflare docs, 2027-01-01).
  The first request in each location still renders live and wakes Neon. How much this saves has
  to be **measured after ship** (Neon CU-hours per day, and the HIT/MISS ratio in Worker logs),
  not assumed.
- **The AFC cell is served through zone routes** (`staging.aheedfoodcentre.co.uk/*`,
  `www.aheedfoodcentre.co.uk/*`), not Custom Domains. Cloudflare documents the Cache API as
  functional on Custom Domains but says nothing about routes. The live trading site is on a route,
  so R13 checks the AFC staging cell separately and treats "never HIT" as a failure, not a limit.
- Purge-by-URL cannot clear a custom-keyed entry. Purge-everything and purge-by-host can, and
  the version key makes a purge unnecessary after a deploy anyway.

## Deliberately excluded

- **Purge on each staff edit.** It needs a Cloudflare purge token inside the running Worker (a new
  secret the owner would create). The 10-minute TTL bounds staleness instead. Follow-up if the
  owner wants instant updates.
- **A KV cache of each database read.** Considered and rejected at Propose: there is a long tail of
  reads on the anonymous path, and missing any one still wakes Neon.
- **Cloudflare Cache Rules / tiered caching.** Dashboard configuration outside the repo and its
  tests. Tiered caching would need a `fetch()`-to-origin design that this Worker-as-origin setup
  does not have.
- **Reworking `getAvailableFacets()`** (merging the 8 flag counts into one). Still worth doing, but
  it reduces cost per miss, not the number of misses.
- **Caching RSC (client-navigation) requests.** They vary by router-state headers, which
  Cloudflare's cache does not key on. Crawlers fetch HTML, not RSC.
- **Owner dashboard actions** (listed in #1969): Neon usage by project, scale-to-zero and 0.25 CU
  minimum, blocking AI training crawlers, Cloudflare Access on staging.

## Open items carried forward

- **Measurement after production.** The owner compares Neon CU-hours per day for the week before
  and after promotion. This goes in the post-ship sanity-check guide. It is not a Gate-3 criterion,
  because staging traffic cannot show it.
- `CF_VERSION_METADATA`'s value under `npm run preview` (`wrangler dev`) is not documented. If it
  is absent there, the preview check in `validation.md` records UNVERIFIED and staging decides.
