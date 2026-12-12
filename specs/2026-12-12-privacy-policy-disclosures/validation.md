# Privacy policy disclosures: validation

Tracking issue #1844. Criteria follow `requirements.md`.

- [x] R1–R3, R5–R8: `tests/privacy-disclosures.test.tsx` covers these with a full and an empty
  vendor profile. It also checks that the platform name comes from the constant.
- [x] R3: `tests/terms-page.test.tsx` still passes, with the Terms wording unchanged.
- [x] R4: the lawful-basis paragraph is tested with marketing on and off.
- [x] R9: `tests/privacy-cookies-section.test.tsx` and `tests/privacy-retention-section.test.tsx`
  pass unmodified.
- [x] `npm run lint`, `typecheck` and `format:check` pass. `npx vitest run --maxWorkers=4` passes.
  `kms:validate` and `kms:check-generated` pass, and the KMS site builds.

## Result

All criteria above passed on 12 Dec 2026: the full suite is 546 files / 7681 tests green with
`--maxWorkers=4`. Validated in the same session that built it, so it is not independent. The staging
checks below are still to run.

## Staging checks (after the staging merge)

1. Open https://staging.aheedfoodcentre.co.uk/privacy.
   *Expected:*
   - Section 1 names the store as controller, with its company number, registered office and email.
   - Section 6 ends with the ICO complaint route.
   - Section 7 lists who receives data.
   - "Last updated: 12 December 2026".
2. Open https://srimart-staging.merqify.com/privacy.
   *Expected:* SriMart's own details, or no detail sentence where SriMart has none set. Aheed's
   details never appear.

## Staging result

Both checks passed on 12 Dec 2026 at `872be86` (PR #1846). staging.aheedfoodcentre.co.uk shows
Aheed Food Centre's company number, registered office and email. srimart-staging.merqify.com shows
SriMart with no detail sentences and the account-page route. aheed-staging.merqify.com shows its
stored `[YOUR EMAIL]` placeholder; that is staging data, and no production store has one.
