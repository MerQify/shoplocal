# MerQify company name validation

Tracking issue #1837. Criteria follow `requirements.md`.

- [x] R1/R2/R7: `tests/company-name.test.ts` passes, and fails when a `Merqify` line is added.
- [x] R3: `tests/terms-page.test.tsx` asserts "MerQify" and no "Ltd".
- [x] R4: `tests/platform-branding-terminology.test.ts` and `tests/config-platform-branding.test.ts`
  assert "MerQify".
- [x] R5: `git diff` shows no change to a lowercase `merqify` token, and none under `prisma/migrations/`.
- [x] R6: `npm run lint`, `typecheck`, `format:check`, `kms:validate`, `kms:check-generated`;
  `npx vitest run --maxWorkers=4` passes; the KMS internal site builds.

## Staging checks (after the staging merge and the staging data update)

1. Open https://aheed-staging.merqify.com/terms. *Expected:* "...ordering software provided by
   Srikanth Gedela, trading as MerQify." with no "Ltd".
2. Scroll to the footer on any page. *Expected:* "Levelled Up by MerQify" (or the vendor's own text),
   never "Merqify".

## Result

All criteria passed at `025f28d8` (PR #1838; validated in the same session that built it, not
independent). Staging checks passed on all three staging hosts on 12 Dec 2026. Promoted to production
by PR #1841 (`0448d365`); on 12 Dec 2026 www.aheedfoodcentre.co.uk, aheed.merqify.com and
srimart.merqify.com report `0448d36` and show the Terms wording and the "Levelled Up by MerQify" footer.
