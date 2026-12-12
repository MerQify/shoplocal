# Privacy policy disclosures: requirements

Tracking issue #1844. The page is `app/(storefront)/privacy/page.tsx`.

- R1. Section 1 is headed "1. Who We Are and How to Contact Us". It says the store (the vendor's
  name) is the controller of the personal data collected through the site.
- R2. Section 1 renders each of these only when its field is set:
  - the company number
  - the registered office, or else the store address (`location`)
  - the contact email, as a `mailto:` link

  No vendor name, address or email is written into code.
- R3. Section 1 names the platform provider from the one constant
  `PLATFORM_LEGAL_PROVIDER = "Srikanth Gedela, trading as MerQify"`. It says the provider runs the
  software and processes data on the store's behalf. The Terms page uses the same constant, and its
  rendered text is unchanged.
- R4. Section 3 states a lawful basis for each use: contract, legal obligation (six-year sales
  records), legitimate interests, and consent. Marketing appears under consent only when
  `marketingConsentEnabled`; the referral cookie always appears there.
- R5. Section 6 lists the rights to restriction, objection, data portability and withdrawing
  consent. It says how to make a request: the contact email when set, otherwise the account page. It
  says requests are answered within one month.
- R6. Section 6 gives the right to complain to the Information Commissioner's Office, with a link to
  https://ico.org.uk/make-a-complaint/ and the helpline 0303 123 1113.
- R7. A new section "7. Who Receives Your Data" names Stripe, Cloudflare, Neon, the staff messaging
  service and the platform provider, with what each receives. It also says data may be processed
  outside the UK (including the United States) under the safeguards UK law requires.
- R8. "Last updated" reads "12 December 2026".
- R9. Sections 2, 4 and 5 are unchanged. The existing privacy tests pass unmodified.
