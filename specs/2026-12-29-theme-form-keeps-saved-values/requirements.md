# Themes: the settings form keeps the saved values after Save (requirements / acceptance criteria)

This closes `#1952`. On `/staff/themes`, after **Save theme settings** succeeds, the **Font preset**
and **Hero style** dropdowns snap back to their pre-save values, though the new values are saved.
The cause is React 19's automatic reset of a `<form action={fn}>`. After this change the form
submits through `onSubmit`, so no reset happens and the form shows what was saved. The reasoning,
and the options not chosen, are in `plan.md`.

"The component" below means `components/staff/ThemeGalleryClient.tsx`. "The test" means
`tests/theme-settings-form.test.tsx`.

## The component

R1. **The settings `<form>` in the component has no `action` prop and has an `onSubmit` handler.**
The handler calls `event.preventDefault()`, then calls the `formAction` from `useActionState`
with `new FormData(event.currentTarget)`, inside `startTransition` from React (the hook's or the
module's).

R2. **`useActionState(updateThemeSettings, initialThemeSettingsState)` stays the source of
`formState` and `isSaving`.** While a save is pending, the submit button is disabled and reads
`Saving…`. After a successful save, the `role="status"` message shows the action's `message`.
After a failed save, the `role="alert"` message shows the action's `error`.

R3. **The form posts the same fields as before:** `activeThemeKey` (hidden), `fontPreset`,
`heroStyle` when the active theme reads it, and each section checkbox the active theme reads, by
the same `name`s. The test asserts the `FormData` the mocked action receives.

R4. **The only source file changed is the component.** `git diff origin/staging --stat` lists no
other file under `app/`, `components/`, `features/` or `lib/`, apart from
`app/(admin)/staff/runbook/docs.ts`, which `npm run kms:build-index` regenerates when this
slice's `plan.md` is added.

## Behaviour (proved by the test)

The test renders the component with the `modern-grocery` theme active (it reads `fontPreset`,
`heroStyle` and the three section toggles), starting from `fontPreset: "DM_SANS"`,
`heroStyle: "FULL_BLEED"` and every section toggle `true`. Neither starting value is the first
option in its list, so a reset to the initial value or to the first option both fail the
assertions.

R5. **After a successful save, the dropdowns show the saved values.** The test sets Font preset to
`INTER` and Hero style to `COMPACT_BANNER`, submits, and waits for `Theme settings saved.`. Then the
font `<select>`'s `value` is `"INTER"` and the hero `<select>`'s `value` is `"COMPACT_BANNER"`.

R6. **After a successful save, an unticked checkbox stays unticked.** In the same flow, one section
checkbox is unticked before submitting, and it is still unticked after the success message.

R7. **The test fails on the pre-fix component.** Build runs the test against the component from
`origin/staging` (with the test file in place) and records in `build-notes.md` that R5's assertion
fails there, with the received value. If R5 passes on the pre-fix code, Build stops and reports
back instead of continuing.

R8. **After a failed save, the admin's edits stay.** With the action mocked to return
`{ error: "Could not save.", saved: false, message: null }`, the test changes both dropdowns and
unticks a checkbox, then submits. After `Could not save.` appears in the `role="alert"` element,
both dropdowns still show the changed values and the checkbox is still unticked.

R9. **While the save is pending, the button reads `Saving…` and is disabled.** The test holds the
mocked action's promise open and asserts this before resolving it.

## Docs and staging

R10. **`docs/store-admin-guide/admin-tabs-guide.md`** no longer describes `#1952` as an open bug.
Its `#1925` sanity-check results say `#1952` is fixed, and sanity step 7's expected result no
longer depends on a reload: straight after saving, the dropdowns show Compact and Inter, and after
a reload the storefront shows them.

R11. **`validation.md` has a `## Staging checks` section** with an SC step that saves new font and
hero values on `aheed-staging` and expects the dropdowns to show them without a reload.
`npm run sdd:preclear` passes that section.

R12. `CHANGELOG.md` updated (Gate 4), naming `#1952`.

R13. `lint`, `typecheck`, `test` (`npx vitest run --maxWorkers=4`) and `format:check` all remain
green after this slice, and so do `kms:validate` and `kms:coverage`.
