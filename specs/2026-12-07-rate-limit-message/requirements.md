# Rate-limit refusal message requirements

Tracking issue #1808. Owner approved the fix on 2026-12-07.

- A request refused by the authentication limit (#1769) tells the person to wait and try again, on
  every auth form that displays `error.message`: sign-in, sign-up, password reset, reset and
  verification email.
- The message is store-neutral and never suggests the email or password is wrong.
- The response carries `Retry-After: 60`.
- "No store resolved" and "limit reached" still return the identical response (#469).
