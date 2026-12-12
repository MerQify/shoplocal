# MerQify company name validation

Tracking issue #1837. Criteria follow `requirements.md`.

- [ ] R1/R2/R7: `tests/company-name.test.ts` passes, and fails when a `Merqify` line is added.
- [ ] R3: `tests/terms-page.test.tsx` asserts "MerQify" and no "Ltd".
- [ ] R4: `tests/platform-branding-terminology.test.ts` and `tests/config-platform-branding.test.ts`
  assert "MerQify".
- [ ] R5: `git diff` shows no change to a lowercase `merqify` token, and none under `prisma/migrations/`.
- [ ] R6: `npm run lint`, `typecheck`, `format:check`, `kms:validate`, `kms:check-generated`;
  `npx vitest run --maxWorkers=4` passes; the KMS internal site builds.

## Staging checks (after the staging merge and the staging data update)

1. Open https://aheed-staging.merqify.com/terms. *Expected:* "...ordering software provided by
   MerQify." with no "Ltd".
2. Scroll to the footer on any page. *Expected:* "Levelled Up by MerQify" (or the vendor's own text),
   never "Merqify".
