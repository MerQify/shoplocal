# Privacy policy disclosures: build notes

Tracking issue #1844. Built 12 Dec 2026 (AFC go-live day) in the worktree
`E:\GitRepositories\shoplocal-wt-privacy`, branch `fix/privacy-policy-disclosures`.

## What changed

- `app/(storefront)/privacy/page.tsx`:
  - **Section 1** is now "Who We Are and How to Contact Us". It covers the controller, the company
    number, the registered office (or else the store address), a `mailto:` contact and the platform
    provider.
  - **Section 3** gains "Why we are allowed to use it", giving the lawful bases.
  - **Section 6** gains "Your other rights" and "Complaints" (ICO).
  - **New section 7**, "Who Receives Your Data", lists the recipients and covers transfers.
  - "Last updated" is now 12 December 2026.
- `lib/platform-defaults.ts`: `PLATFORM_LEGAL_PROVIDER`. `app/(storefront)/terms/page.tsx` renders
  from it, and its text is unchanged.
- `tests/privacy-disclosures.test.tsx`: R1–R8, with a full, an address-only and a bare profile, and
  marketing on and off.
- `tests/company-name.test.ts`: a 30 s timeout. Under the full suite on this machine it took 7–20 s
  and failed the 5 s default. That is a timeout, not a finding; it passes alone.

## Facts checked before writing the copy

- **Stripe** gets no shopper email or name from us. `lib/payments.ts` sends the order number, total,
  vendor name and branding. Stripe Checkout collects the email and card on its own page. The copy
  says exactly that.
- **Neon** is in London: the host for all three production databases is `aws eu-west-2`, read from
  `secrets/*.vars` (host only).
- **Email** defaults to Cloudflare Email Service (`lib/config.ts`, #104). The shopping-list AI is
  Cloudflare Workers AI (`lib/list-normalisation.ts`). Staff alerts go through Telegram
  (`lib/order-alert/channels.ts`).
- **No trackers or analytics** load on the live `/privacy` page, checked 12 Dec 2026.
- **Live AFC data:** the store's company number, registered office and `info@` email are already
  set (the footer shows them), so section 1 is complete on day one.

## Decisions

- **Telegram is described as "a messaging service".** That matches the wording section 3 already
  used (#1390, #1435), and the channel may change (#1424 adds WhatsApp). It receives no contact
  details.
- **WhatsApp is not listed as a recipient.** A shopper who contacts the store there chooses that
  service themselves.
- **Not legal advice.** The owner should have the final wording reviewed.

## Deviations from the spec

None.
