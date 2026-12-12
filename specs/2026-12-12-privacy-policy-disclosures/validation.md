# Privacy policy disclosures: validation

Tracking issue #1844. Criteria follow `requirements.md`.

- [ ] R1–R3, R5–R8: `tests/privacy-disclosures.test.tsx` covers these with a full and an empty
  vendor profile. It also checks that the platform name comes from the constant.
- [ ] R3: `tests/terms-page.test.tsx` still passes, with the Terms wording unchanged.
- [ ] R4: the lawful-basis paragraph is tested with marketing on and off.
- [ ] R9: `tests/privacy-cookies-section.test.tsx` and `tests/privacy-retention-section.test.tsx`
  pass unmodified.
- [ ] `npm run lint`, `typecheck` and `format:check` pass. `npx vitest run --maxWorkers=4` passes.
  `kms:validate` and `kms:check-generated` pass, and the KMS site builds.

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
