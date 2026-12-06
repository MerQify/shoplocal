# Merchant hub validation

- Public intake tests cover required fields, unsupported URLs, exact host gating, repeat submissions,
  rate-limit refusal and the standalone demo entries.
- Admin tests cover signed-out and forbidden callers, approved and rejected decisions, invalid
  states, competing decisions, authenticated review and use of the actual signed-in reviewer.
- A disposable PostgreSQL 17 container applied the migration. The unique key rejected a repeat
  application. Concurrent approval and rejection yielded one terminal status and one matching
  audit record with a reviewer and timestamp. The container was removed afterwards.
- The production hub hostname was unresolved at preflight. Existing Aheed and SriMart storefront
  URLs returned HTTP 200. Neither site, domain, configuration nor deployed database was changed.
- Release validation still requires an isolated platform staging database and host, a browser
  round trip through submission and admin review, HTTPS and login checks, and deployment approval.
