---
id: privacy-policy-disclosures
title: Privacy policy disclosures UK GDPR requires
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-12
visibility: internal
summary: Add the controller's identity and contact, lawful bases, recipients, international transfers, the full rights list and the ICO complaint route to the storefront privacy policy, all from vendor data.
tags: [legal, privacy, storefront]
---

# Plan

Issue #1844. Found in the AFC go-live check on 12 Dec 2026. The owner asked for every gap to be
fixed using the assistant's recommendations (approval in chat, same day). This is not legal advice,
so the owner should have the final wording reviewed.

The live `/privacy` page omits several things UK GDPR Articles 13 and 14 require:
- who the controller is and how to contact them
- the right to complain to the ICO
- the lawful basis for each use of data
- who receives the data
- transfers outside the UK
- the rights of restriction, objection and portability

Its "Last updated" date is also stale.

## Approach

- **Section 1 becomes "Who We Are and How to Contact Us".**
  - It keeps the UK GDPR/PECR sentence.
  - It names the store as controller, then adds its company number, its registered office (or else
    its store address) and its contact email.
  - All of these come from `VendorProfile`, the same fields the footer already shows. Each sentence
    part renders only when its field is set, so a store with no email gets no broken sentence.
  - It names the platform provider ("Srikanth Gedela, trading as MerQify") as processing data on the
    store's behalf.
  - The provider's legal name becomes one constant in `lib/platform-defaults.ts`, which the Terms
    page uses too, so the two pages cannot drift.
- **Section 3 gains a "Why we are allowed to use it" paragraph**, covering four lawful bases:
  - contract: orders, accounts
  - legal obligation: six-year sales records
  - consent: marketing, the referral cookie. Marketing is named only when the store asks for
    marketing consent.
  - legitimate interests: abuse protection, search and help-assistant records, staff alerts
- **Section 6 gains:**
  - the rights to restrict, object, port, and withdraw consent
  - how to make a request: the store's email, or the account page when there is no email
  - the one-month response time
  - the ICO complaint route: ico.org.uk, helpline 0303 123 1113
- **A new section 7, "Who Receives Your Data", lists:**
  - Stripe
  - Cloudflare: hosting, email, image storage, and the shopping-list AI
  - Neon: database
  - the store's staff messaging service, which gets order details only
  - the platform provider

  It then covers transfers outside the UK and their safeguards.
- **"Last updated" becomes 12 December 2026.**
- **Sections 2, 4 and 5 are unchanged.** Their headings and numbering stay, so
  `tests/privacy-cookies-section.test.tsx` and `tests/privacy-retention-section.test.tsx` keep
  pinning them.

## Out of scope

- The ICO data protection fee registration. That is the client's owner, not code.
- A per-vendor custom privacy text field.
- Naming WhatsApp as a recipient. A shopper who contacts the store on WhatsApp chooses that service
  themselves, and the help assistant already says so.
