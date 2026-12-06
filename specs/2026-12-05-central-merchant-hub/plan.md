---
id: central-merchant-hub
title: "Central merchant hub and audited application review (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-06
visibility: internal
summary: "Closes #1799. An opt-in public merchant hub on a configured platform host, two demo cards (FoodLocal, MartLocal), stored applications kept apart from vendors, and platform-admin approve or reject with an audited decision."
tags: [merchant-hub, platform-admin, shoplocal, p10]
related: ["#1799", "#1800"]
---

# Central merchant hub and audited application review (plan)

**Goal:** `#1799`. Businesses apply to open a ShopLocal store through a public hub page, and
platform admins review the applications in the existing platform panel. Scope and acceptance:
`requirements.md` and `validation.md` in this folder.

**Shape:** the public page is served only on the host named by the hub configuration
(`lib/merchant-hub-host.ts`), outside the tenant layouts. Applications live in their own tables
(migration `20261205180000_merchant_hub`), not on `Vendor`. The review queue is
`/staff/platform/merchant-applications`, listed in the platform menu only when the hub is enabled
(`platformNavItems`).

**Release constraint (from `#1799`):** a `staging` merge also deploys and migrates the dedicated
AFC cell. Do not merge to `staging` until a platform-only staging rollout is possible: after
Aheed's deploys move to `MerQify/aheedfoodcentre` and ShopLocal's `deploy-afc` job is removed.

**Demo names:** FoodLocal and MartLocal (MerQify MQ-ADR-015). Earlier drafts used "MerQFoods" and
"FoodsLocal".
