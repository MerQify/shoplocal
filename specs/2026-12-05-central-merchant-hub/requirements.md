# Central merchant hub

Approved scope: public hub on an explicitly configured platform host, two unlinked demo cards,
and applications reviewed by existing platform administrators. Store admins have no review access.

- Publish the public page only on the configured hub host. Serve it outside the tenant layouts.
- Keep the review queue in the existing platform admin panel and reuse Better Auth.
- Store applications independently of vendors. Accept required business, applicant, email,
  category and description fields, plus optional telephone and website.
- Respond with an on-screen receipt after persistence. Use a unique normalised business and email
  key and return the same receipt for a duplicate. Rate-limit public submissions per IP.
- Only Pending can become Approved or Rejected. Record the reviewing user and timestamp in the
  same transaction. Submit and decision actions must enforce their own server boundaries.
- Verify host gating, validation, retries, role separation, decision races and audit persistence.
- DNS, route bindings, migration, TLS and end-to-end staging validation precede any production release.
