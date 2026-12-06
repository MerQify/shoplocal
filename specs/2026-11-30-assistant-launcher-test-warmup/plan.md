---
id: assistant-launcher-test-warmup
title: "assistant-launcher test: warm the lazy chunk before timing (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-11-30
visibility: internal
summary: "Fixes #1796. tests/assistant-launcher.test.tsx times out locally because the first lazy import of HelpAssistant transforms cold for longer than its 5 s budget; a beforeAll warms the chunk so the test measures opening and closing only. Test-only."
tags: [tests, assistant, p10]
related: ["#1796", "#1060", "#1014"]
---

# assistant-launcher test: warm the lazy chunk before timing (plan)

**Goal:** `tests/assistant-launcher.test.tsx` fails on every local Windows run (`Test timed out in
5000ms`, `Unable to find role="dialog"`), alone and on an idle machine, while passing in CI.
`AssistantLauncherProvider` lazy-loads `HelpAssistant` (#1060); under vitest the first dynamic
import transforms that module graph cold, which takes longer than the test's 5 s budget here.

**Approach:** a `beforeAll` imports `@/components/assistant/HelpAssistant` with its own 60 s hook
timeout, so the module is in vitest's cache before the test starts. The test body is unchanged: no
dialog before the click, a dialog after it, focus back on the opener after Close.

**Not chosen:** raising the test's own timeout. It would also pass, but would let a slow open in
the product hide inside a generous budget, and the warm-up states the cause where it lives.

No product code changes.
