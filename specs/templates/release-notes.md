---
id: release-{{date}}-{{toShort}}
title: "Release {{date}}: staging {{toShort}}"
audience: [dev]
type: doc
status: draft
version: "{{date}}"
updated: {{date}}
visibility: internal
summary: Release notes, staging checks and sign-off record for promoting staging {{toShort}} to production.
tags: [release]
from: "{{fromShort}}"
to: "{{toShort}}"
promotion: ""
release-issue: ""
---

<!--
  Release notes template (gate 5, specs/sdd-workflow.md → Release). `npm run release:notes` fills
  the {{…}} fields and marks everything it cannot judge `TODO(release)`; a person or the assistant
  finishes those, and `npm run release:notes -- --check <file>` refuses the file until none remain.
  Model: releases/2026-12-07-0038093.md (the pilot, #1807). Never write a secret value in this
  file: name accounts by role and say where the owner keeps the password.
-->

# Release notes: {{date}}, staging `{{toShort}}`

| | |
|---|---|
| Release range | `{{fromShort}}` (production today, from `/api/health`) to `{{toShort}}` (staging) |
| Full change list | {{compare}} |
| Promotion PR | filled in when opened (front-matter `promotion`) |
| Release issue | filled in when opened (front-matter `release-issue`) |
| Goes to | aheed.merqify.com and srimart.merqify.com (`deploy`), www.aheedfoodcentre.co.uk (`deploy-afc`) |

## 1. Release summary

{{summary}}

## 2. Resolved issues

| Issue | PR / commit | What changed | Why |
|---|---|---|---|
{{resolvedIssues}}

## 3. Manual sanity checks (summary)

| Check | Issue | What a person verifies on staging |
|---|---|---|
{{checksSummary}}

## 4. Step-by-step testing instructions

Use a **private (incognito) browser window**, so no earlier sign-in interferes. Do the checks in
order. Every step has an *Expected:* result: if what you see differs, the check fails.

{{checksSteps}}

## 5. Unit test references

All paths exist at `{{toShort}}`.

| Issue | Behaviour | Test |
|---|---|---|
{{testRefs}}

## 6. Regression testing

Existing behaviour that this release could affect, and how it is covered:

| Area | Why it could be affected | Covered by |
|---|---|---|
{{regression}}

## 7. Test data and prerequisites

| Needed for | What | Where it comes from |
|---|---|---|
{{testData}}

## 8. Known issues and limitations

{{knownIssues}}

## 9. Impact assessment

| | |
|---|---|
{{impact}}

## 10. Deployment and rollback

{{deployment}}

## 11. Evidence and sign-off

Testers: tick a box when the check passes, and add a comment to the release issue with the date,
your name, the result and a screenshot. For a failure, describe what you saw and don't tick.

{{evidence}}

| Check | Result | Tester | Date | Evidence |
|---|---|---|---|---|

**Approval.** The owner approves the production run started by merging the promotion PR →
**Review deployments** → `production-release`, and pastes the release issue's link in the approval
comment. That approval is the sign-off.

## Traceability

| Requirement | Issue | Code | Automated tests | Staging checks | Evidence | Approval |
|---|---|---|---|---|---|---|
{{traceability}}
