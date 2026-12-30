---
id: rollback-restore-rehearsal-plan
title: "Rollback and Neon restore, rehearsed and timed on staging (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-29
visibility: internal
summary: Phase 0 slice 4 (#438). Two scripts, a Worker rollback over Cloudflare's API and a non-destructive Neon point-in-time branch, rehearsed and timed on both staging cells, plus the runbook that says when to roll back, restore, or do neither.
tags: [operations, rollback, neon, cloudflare, phase-0]
related: [operator-runbook, env-setup, staging-e2e-suite-plan, critical-alerting-plan]
---

# Rollback and Neon restore, rehearsed and timed on staging (plan)

**Goal:** if a production deploy goes bad, what happens next is a procedure that has already been
carried out and timed, not something improvised. This is slice 4, the last slice of the Phase 0
safety net (`#1931`). `#438` says the slice is done when "an application rollback has been performed
against a real deployed environment and the procedure records what actually happened". On 26 Dec
`#1931` added a Neon restore rehearsed on a branch, and set the application rollback target at
**under 15 minutes**.

## Starting position (checked 29 Dec 2026)

- **No rollback procedure exists.** `operator-runbook.md` mentions rollback only in passing, in
  the add-only migration check: the old code has to keep working on the new schema, "and again after
  any code rollback".
- **There are four app Workers, one for each cell and environment** (`wrangler.toml`):
  - `aheed-store-staging`, which serves `aheed-staging.merqify.com` and
    `srimart-staging.merqify.com`, on Neon endpoint `ep-damp-snow`
  - `afc-store-staging`, which serves `staging.aheedfoodcentre.co.uk`, on `ep-shiny-thunder`
  - `aheed-store-production`
  - `afc-store-production`
  Both staging Workers reported `commit 33030b3` with `db.ok: true` on 29 Dec.
- **Every deploy adds versions.** `deploy-staging.yml` runs `wrangler secret put` twice, then
  `wrangler deploy --var GIT_COMMIT_SHA:<sha>`, so one deploy makes several Worker versions. "The
  previous version" therefore means **the version the previous deployment served**, not the
  second-newest version.
  On a versioned Worker, `wrangler secret put` most likely also creates a deployment, which copies
  the latest code and vars. If so, the deployment just before the current one serves the
  **previous release's code with the current secrets**, and rolling back to it would keep today's
  secrets. This is unconfirmed. The first `--status` run in Build is what confirms or refutes it,
  and R17 records the answer.
- **A staging merge during the rehearsal would replace the rolled-back version.** The rehearsal
  runs when no staging PR is merging, and R15's after-state check notices if one did.
- **`/api/health` reports `commit`** from the `GIT_COMMIT_SHA` var, which is stored per version.
  That makes it the proof that a rollback took effect.
- **`wrangler` cannot reach the Cloudflare API from the owner's machine**, while `curl` can, with
  occasional `curl: (35)` resets. `scripts/query-worker-logs.ts` (#246) already handles this: it
  spawns `curl`, passes the token on stdin and retries. This slice follows the same pattern.
- **Local Cloudflare credentials:**
  - `secrets/merqify-staging.vars` holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` for the
    ShopLocal cell.
  - `secrets/afc-staging.vars` holds the same keys for the AFC cell.
- **Neon keys (owner decision, 29 Dec, `#438` comment 8188063882):**
  - `secrets/neon-staging.vars` holds two **project-scoped** keys, checked read-only on 29 Dec:
    - `NEON_API_KEY_SHOPLOCAL_STAGING` for project `bitter-rice-10528239` (`ep-damp-snow`)
    - `NEON_API_KEY_AFC_STAGING` for project `damp-butterfly-04422747` (`ep-shiny-thunder`)
  - Neon refuses each key outside its own project.
  - The production keys are in `secrets/neon-production.vars`, which only the owner uses.
- **The database URLs for the read-only proof queries:**
  - ShopLocal: `secrets/merqify-staging.vars`, `DIRECT_URL`
  - AFC: `secrets/afc-staging.vars`, `AFC_DIRECT_URL`
- **`Session` has `createdAt`**, and the post-deploy e2e suite signs in on every staging host on
  every deploy. So each staging database has a recent row to prove a point-in-time branch against.

## Scope (this slice)

1. **`scripts/worker-rollback.ts`** takes `--worker <name>` and one of three modes:
   - **`status`** is read-only. It lists the current deployment and the previous one, with each
     version's `GIT_COMMIT_SHA` and secret names, never values.
   - **`rollback`** creates a deployment of the previous deployment's version at 100%. It then
     polls the Worker's health URL until `commit` matches that version's SHA, and prints the
     elapsed times.
   - **`forward --to <version-id>`** does the same for a version you name. That's how the
     rehearsal returns each Worker to where it started.

   **Which Workers and credentials it accepts:** it takes only the four app Workers, each paired
   with exactly one vars file. Both staging Workers are rehearsed here. The production pairs exist
   so the runbook's production steps use the same tool, but they run only from the owner's own
   terminal as `! …` commands, and are never run in this slice. Credentials come only from the
   paired file, never from `process.env`. The token goes to `curl` on stdin and is never printed.

2. **`scripts/neon-restore-rehearsal.ts --target shoplocal|afc`** works only on the two staging
   projects. Their IDs, key names and database URL keys are written into the script. It:
   1. reads the newest `Session` row on the parent database, read-only
   2. chooses `T` = that row's `createdAt` minus 60 seconds, and checks `T` is inside the project's
      history window
   3. creates a branch named `rehearsal-438-<target>-<utc stamp>` from the default branch at `T`,
      with a read-only compute endpoint
   4. proves the branch holds the past: that row is absent, and no `Session` row has
      `createdAt > T`
   5. deletes the branch, and always deletes it, even after a failure

   **What it never does:** call a restore or reset endpoint, write to the parent, or delete a
   branch it didn't create in the same run.

   **Output:** it times every step and prints a summary.

3. **The rehearsal itself:**
   - **Each staging Worker:** run `status`, then `rollback`, then `forward` back to the starting
     version. Record the times, the health results and what happened to secrets.
   - **Each staging database:** run one Neon rehearsal.

4. **A new runbook section in `operator-runbook.md`, "Rollback and restore (#438)"**, covering:
   - a decision table for rolling back the application, restoring the database, or fixing forward
   - what a failed migration looks like and what to do about it
   - the production steps, written as owner commands
   - the timings measured in the rehearsal
   - a "Last run" line

5. **`env-setup.md`** documents the two Neon vars files, and which scripts read which file.

## Deliberately excluded

- **Rehearsing on production.** Production gets documented owner steps only. A production
  rollback or restore needs the owner's go-ahead and their terminal, and a rehearsal there would
  carry risk this slice doesn't need to take.
- **A real failed migration.** Breaking a migration on staging on purpose would leave staging
  half-migrated, and the add-only check (#1932) now refuses destructive migrations anyway. The
  runbook documents the failure path from the deploy workflow's actual order: build, then migrate,
  then deploy. When `migrate deploy` fails, the deploy step never runs, so the old Worker keeps
  serving.
- **Restoring a database in place**, through Neon's restore or reset-from-parent on a live branch.
  It's documented, as the owner's decision, but not run.
- **The scheduler and inbound-email Workers.** The runbook says the same procedure applies to
  them. They aren't rehearsed.
- **Raising the production history window.** That's an owner step on `#1931`. The runbook records
  each project's current window as measured.
- **A CI or `workflow_dispatch` version of either script.** A dispatch workflow only runs once it's
  on `main`, and the owner chose local scripts.
- **Refactoring `scripts/query-worker-logs.ts`** to share the new curl helper. It isn't touched.

## Open items carried forward

- **Owner step 3 of #440:** make `staging-e2e / suite` a required check on `protect-main`. It's
  unrelated to this slice but still owed.
- **`#1949`:** the serializable-conflict blank page, which is waiting for `/propose`.
- **Whether the staging deploy token can create deployments.** It has been shown to have
  `Workers Scripts: Edit`, because it PATCHes settings. If `POST …/deployments` is refused, Build
  stops and widening the token becomes an owner step. It isn't worked around.
