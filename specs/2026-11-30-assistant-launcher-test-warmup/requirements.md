# assistant-launcher test warm-up (requirements)

- **R1** `tests/assistant-launcher.test.tsx` has a `beforeAll` that imports
  `@/components/assistant/HelpAssistant`, with a hook timeout of at least 30 s and a comment naming
  #1796 and the cause.
- **R2** The test body keeps its assertions unchanged: no dialog before the click, a dialog found
  within 5 s after it, no dialog after Close, focus returns to the opener.
- **R3** No file outside `tests/` and this slice's docs changes; `CHANGELOG.md` has a `#1796`
  entry.
