# assistant-launcher test warm-up (validation)

- [ ] `npx vitest run tests/assistant-launcher.test.tsx --maxWorkers=1` passes locally, three runs
      in a row.
- [ ] The test fails if the product breaks: with `HelpAssistant` temporarily not rendered (the
      `isOpen &&` block removed), the test fails on the dialog assertion. Change reverted.
- [ ] R2: `git diff` shows the `it(...)` body unchanged.
- [ ] `npm run lint`, `typecheck`, `format:check` pass; `git diff --stat origin/staging` touches only
      the test, the slice folder, `CHANGELOG.md` and generated KMS files (R3).
- [ ] CI `quality` passes.
