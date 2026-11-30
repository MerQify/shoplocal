# assistant-launcher test warm-up (validation)

**Run 2026-11-30, in the building session (not independent; owner asked for the fix directly).**

- [x] `npx vitest run tests/assistant-launcher.test.tsx --maxWorkers=1` passes locally, three runs
      in a row (it had failed on every local run before).
- [x] The test fails if the product breaks: with the `isOpen &&` block forced off in
      `AssistantLauncher.tsx`, `Tests 1 failed`. Reverted; `git diff -- components/` empty.
- [x] R2: the diff adds only the `beforeAll` import and block; the `it(...)` body is unchanged.
- [x] `npm run lint`, `typecheck`, `format:check` pass; the diff touches only the test, the slice
      folder, `CHANGELOG.md` and generated KMS files (R3).
- [ ] CI `quality` — confirmed on the PR.
