---
id: rate-limit-refusal-message
title: Rate-limit refusal message
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-07
visibility: internal
summary: Give the shared authentication refusal a readable message and a Retry-After header.
tags: [authentication, security]
---

# Plan

The auth client copies a refusal's JSON body onto its error object, so a body with no `message`
leaves `error.message` undefined and each form shows its own fallback. The sign-in form's fallback
is "Sign in failed. Check your email and password.", which a rate-limited person with the right
password reads as a wrong password.

Add `message` (exported as `RATE_LIMIT_REFUSAL_MESSAGE`) and `Retry-After: 60` to
`rateLimitRefusalResponse()` in `lib/auth.ts`. Both refusal reasons already call it, so they stay
identical. No form changes.
