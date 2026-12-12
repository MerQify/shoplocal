# MerQify company name requirements

Tracking issue #1837. Owner instruction 2026-12-12.

- R1. No tracked file outside the exclusions in `plan.md` contains `Merqify` or `MERQIFY`.
- R2. No tracked file outside `prisma/migrations/` contains "MerQify Ltd", "Merqify Ltd" or
  "Merqify Limited" in any case.
- R3. The storefront Terms page says the website runs on ordering software provided by
  "Srikanth Gedela, trading as MerQify", with no "Ltd".
- R4. The platform defaults (`DEFAULT_PLATFORM_NAME`, `DEFAULT_PLATFORM_BRANDING_TERMINOLOGY`) and
  every `PLATFORM_NAME` var read "MerQify".
- R5. Lowercase domains, hostnames, emails, file names, env var names and slugs are unchanged.
- R6. No behaviour changes other than the displayed name.
- R7. A guard test fails if `Merqify`, `MERQIFY` or "MerQify Ltd" is reintroduced.
