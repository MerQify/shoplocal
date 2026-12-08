## Summary
Closes #

## SDD gates
- [ ] Gate 1 — Propose: proposal approved
- [ ] Gate 2 — Spec: `specs/<date-feature>/requirements.md` committed before code
- [ ] Gate 3 — Validate: `lint`, `typecheck`, `test`, and `validation.md` criteria pass
- [ ] Gate 4 — Changelog: `CHANGELOG.md` updated on this branch
- [ ] Staging checks: the slice's `validation.md` has a `## Staging checks` section a person can follow

<!--
  Promotion (staging → main) only — delete otherwise. Gate 5, specs/sdd-workflow.md → Release.
-->
- [ ] Gate 5 — Release: `releases/<file>.md` passes `npm run release:notes -- --check`
- [ ] Release issue: # — staging checks ticked, with evidence
- [ ] The owner approves the production run with the release issue linked

## Labels
- Phase: `phase:P_` · Gate: `gate:_`

## Notes
<!-- what changed, and anything a reviewer must know -->
