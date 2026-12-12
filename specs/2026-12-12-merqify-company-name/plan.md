---
id: merqify-company-name
title: MerQify company name consistency
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-12
visibility: internal
summary: Write the company name as "MerQify" everywhere, never with a limited-company suffix while registration is pending.
tags: [branding, legal]
---

# Plan

Owner instruction, 2026-12-12 (#1837): the company name is always **MerQify**. Company registration
is in progress, so "MerQify Ltd" must never appear. The live Terms page currently says "ordering
software provided by Merqify Ltd", which is inaccurate.

## Approach

A case-sensitive text replacement over tracked files, with explicit exclusions, then a guard test.

1. `MerQify Ltd`, `Merqify Ltd`, `Merqify Limited` → `MerQify`.
2. `Merqify` → `MerQify` and `MERQIFY` → `MerQify`.
3. Lowercase `merqify` is untouched. It only appears in domains, hostnames, emails, file names and
   slugs (`merqify.com`, `merqify-production.vars`), where changing case would break things or
   change nothing.

## Exclusions

- `prisma/migrations/**`: applied migrations; a comment edit changes the checksum.
- Literal external handles: Telegram `@Merqify_alerts_bot`, Cloudflare account label
  `Merqifyhub@gmail.com's Account`.
- `tests/neon-migration-plan.test.ts`'s `Demo-Customer@MERQIFY.com`: a case-insensitivity input for
  an email domain.
- Generated files (`app/(admin)/staff/runbook/docs.ts`, KMS indexes) are regenerated from their
  sources rather than hand-edited.

## Runtime effect

- `lib/platform-defaults.ts` defaults and `PLATFORM_NAME` in `wrangler.toml` and the KMS site's
  `wrangler.toml` change, so footers, emails and Stripe descriptions read "MerQify" after deploy.
- `Vendor.platformBrandingTerminology` is per-vendor data and may hold "Levelled Up by Merqify". The
  code change does not alter stored values. A separate, owner-approved data update per cell database
  replaces `Merqify` with `MerQify` in that column only.

## Out of scope

Renaming domains, Workers, buckets, secrets, env var names, Telegram bots or dashboard accounts.
