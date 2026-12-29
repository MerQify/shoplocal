# Themes: the settings form keeps the saved values after Save (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests. Avoid testing the same behaviour multiple times at different levels unless doing so provides additional confidence.
>
> **The Main Principle:**
> - **Build:** Did we build the component correctly?
> - **Validate:** Does the feature work correctly in the real system?
> - **Release:** Is the complete system safe, reliable, and ready for users?

This is a UI-only change to one client component. No database, server action or config changes,
so `npm run preview` isn't needed. The jsdom test is the unit/integration proof, and the staging
check is the real-browser proof: React's reset behaviour in a real browser, with server-rendered
`selected` attributes, is what the issue reported.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Review | Run `grep -n "<form\|onSubmit\|preventDefault\|startTransition\|new FormData" components/staff/ThemeGalleryClient.tsx`. The settings `<form` line must have no `action=`. There must be an `onSubmit` handler that calls `preventDefault()` and passes `new FormData(event.currentTarget)` (or an equivalent name for the event) to `formAction` inside `startTransition`. |
| R2 | Unit + review | Run `grep -n "useActionState" components/staff/ThemeGalleryClient.tsx`. It must still be `useActionState(updateThemeSettings, initialThemeSettingsState)`. R5, R8 and R9's tests are the behavioural proof of the messages and the pending state. |
| R3 | Unit | The test must assert that the `FormData` passed to the mocked `updateThemeSettings` (its second argument) has `activeThemeKey = "modern-grocery"`, `fontPreset = "INTER"` and `heroStyle = "COMPACT_BANNER"`, that it has no entry for the unticked checkbox's name, and that it has `"on"` for a ticked one. |
| R4 | Review | Run `git diff origin/staging --stat -- app components features lib`. The only files listed may be `components/staff/ThemeGalleryClient.tsx` and the generated `app/(admin)/staff/runbook/docs.ts` (its diff must only add this slice's index entry). |
| R5 | Unit | Run `npx vitest run tests/theme-settings-form.test.tsx --maxWorkers=4`. It must pass, with an `it` asserting the font select's `value` is `"INTER"` and the hero select's is `"COMPACT_BANNER"` after `Theme settings saved.` appears. Read the test: it must start from `DM_SANS` / `FULL_BLEED`, and it must use the real `ThemeGalleryClient`, not a copy. |
| R6 | Unit | The same `it`, or one next to it, must assert that a checkbox unticked before the successful submit is still unticked (`checked === false`) afterwards. |
| R7 | Review | Read `build-notes.md` for this slice. It must record a run of the test against the pre-fix component (`git show origin/staging:components/staff/ThemeGalleryClient.tsx`) in which R5's assertion failed, quoting the received value (expected `DM_SANS` or `POPPINS`, not `INTER`). Optional re-check: `git stash` is **not** safe here (other sessions share checkouts). Instead copy the pre-fix file over the component in this slice's worktree, run the test, confirm R5 fails, then `git checkout -- components/staff/ThemeGalleryClient.tsx`. |
| R8 | Unit | The test file must have an `it` where the mocked action returns `{ error: "Could not save.", saved: false, message: null }`, and after `Could not save.` appears in `role="alert"`, both selects show the changed values and the unticked checkbox is still unticked. |
| R9 | Unit | The test file must have an `it` that holds the action's promise open and asserts that the submit button's text is `Saving…` and that it is `disabled`, then resolves the promise. |
| R10 | Docs | Run `grep -n "1952" docs/store-admin-guide/admin-tabs-guide.md`. No line may describe it as an open bug. Read step 7 under the `#1925` sanity check: its expected result must say the dropdowns show Compact and Inter straight after saving. |
| R11 | Docs | Run `npm run sdd:preclear`. It must not report this slice's `## Staging checks` as missing or as having a step without `*Expected:*`. |
| R12 | Docs | Run `git diff origin/staging -- CHANGELOG.md`. It must show an entry naming `#1952`. |
| R13 | Regression | Run `npm run lint`, `npm run typecheck`, `npx vitest run --maxWorkers=4` (on its own, not beside a build), `npm run format:check`, `npm run kms:validate` and `npm run kms:coverage`. All must exit 0. Then `gh pr checks <PR>` must show every check passing. |

## Staging checks

### SC-1: Saving theme settings shows the saved values straight away

- **Covers:** #1952
- **Prerequisites:** an owner or admin staff account for aheed-staging (password from the owner).
  Note the store's current font, hero style and section toggles first, so you can put them back.
- **Automated tests:** `tests/theme-settings-form.test.tsx`

1. Sign in at https://aheed-staging.merqify.com/staff/themes. If **Modern Grocery** isn't the
   active theme, click **Apply theme** on it.
   *Expected:* under the gallery, the settings form shows **Font preset**, **Hero style** and the
   homepage section checkboxes.
2. Change **Font preset** to a different font (for example Poppins to Inter) and **Hero style** to
   a different style (for example Split with promotions to Compact). Untick one section checkbox.
   Click **Save theme settings**. Don't reload.
   *Expected:* "Theme settings saved." appears, and both dropdowns still show the values you just
   picked, matching the hint text under each one. The checkbox you unticked is still unticked.
   **Fail** if either dropdown shows its old value.
3. Reload the page.
   *Expected:* the form shows the same values as in step 2.
4. Open the storefront home page, https://aheed-staging.merqify.com/.
   *Expected:* the hero matches the style you picked, and the body text is in the font you picked.
   If the section you unticked was showing before, it's gone now. (The **Deals strip** only shows
   when the store has live promotions, so unticking it may change nothing you can see.)
5. Back on `/staff/themes`, put the font, hero style, checkboxes and active theme back to what you
   noted, and save.
   *Expected:* "Theme settings saved.", with the dropdowns showing the restored values.
