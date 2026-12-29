---
id: theme-form-keeps-saved-values-plan
title: "Themes: the settings form keeps the saved values after Save (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-29
visibility: internal
summary: "#1952. The /staff/themes settings form submits through onSubmit instead of action=, so React 19's automatic form reset no longer snaps the font and hero dropdowns back to their pre-save values."
tags: [themes, staff, forms, react, phase-0]
related: [2026-12-25-multi-theme-storefronts-plan]
---

# Themes: the settings form keeps the saved values after Save (plan)

**Goal:** after **Save theme settings** on `/staff/themes`, the form shows exactly what was saved,
with no reload. Today the success message appears, but the **Font preset** and **Hero style**
dropdowns jump back to their old values, so an admin would reasonably think the save failed. The
data was always saved correctly; only the display is wrong. Found during `#1925`'s staging checks
(29 Dec 2026, step 7). The owner approved the approach on 29 Dec 2026 (see the comment on `#1952`).

## Starting position (checked 29 Dec 2026, `origin/staging` at `b13b6ad2`)

- **The form.** `components/staff/ThemeGalleryClient.tsx` renders
  `<form action={formAction}>`, where `formAction` comes from
  `useActionState(updateThemeSettings, initialThemeSettingsState)`.
- **The dropdowns are already controlled.** `fontPreset` and `heroStyle` are `useState` values
  seeded from `initialSettings`, and each `<select>` has `value={…}` and an `onChange`. The hint
  `<p>` under each dropdown and the font preview bar read the same state.
- **The section checkboxes are uncontrolled** (`defaultChecked={initialSettings[field.name]}`).
- **The action** (`features/admin/themes.ts`, `updateThemeSettings`) saves, calls
  `revalidatePath("/", "layout")` and `revalidatePath("/staff/themes")`, and returns
  `{ error: null, saved: true, message: "Theme settings saved." }`.

## Why it happens

When a `<form>`'s `action` prop is a function, React 19 calls `form.reset()` once the action's
transition settles. The browser's reset puts each `<select>` back on the option marked
`defaultSelected`, meaning the `selected` attribute from the server-rendered HTML: the values the
page loaded with. If nothing is marked, it goes to the first option. React does not re-apply a
controlled `<select>`'s `value` after a reset unless the component re-renders with a different
value. The state already holds the new value, so nothing re-renders, and the DOM is left on the old
option while the hint text, which reads state, shows the new one. That matches the issue exactly.
Controlled text inputs aren't affected the same way, because React keeps their `value` attribute in
step with the property. The checkboxes weren't seen to revert because `revalidatePath` sends fresh
`initialSettings`, so their `defaultChecked` is already the new value by the time the reset runs.

## Scope (this slice)

- **Submit through `onSubmit`, not `action=`.** The handler calls `event.preventDefault()`, builds
  `new FormData(event.currentTarget)` and calls `formAction(formData)` inside `startTransition`.
  React only resets a form automatically when its `action` prop is a function, so the reset never
  happens. `useActionState` still provides `formState` and `isSaving`, so the pending label, the
  disabled button and the success and error messages behave as now.
- **Side benefit, also required:** a failed save (the action returns `error`) no longer wipes the
  admin's unsaved edits, because nothing resets the form.
- **A component test** (`tests/theme-settings-form.test.tsx`, jsdom) that drives the real
  `ThemeGalleryClient` with the server actions and `next/navigation` mocked. It must fail on the
  pre-fix component, which is the evidence that it exercises the bug rather than passing by
  accident.
- **Docs:** `docs/store-admin-guide/admin-tabs-guide.md` notes `#1952` as an open bug under
  `#1925`'s sanity-check results, and sanity step 7 says "after a reload". Both are updated to say
  the form now shows the saved values straight away.

## Rejected options

- **Remount the form with a `key` that changes on each save.** It works for a successful save, but
  it relies on fresh props arriving in time, and it still wipes the admin's edits when a save
  fails.
- **Restore the select values in a `useEffect` after the reset.** This works against React, depends
  on effect timing, and is fragile.

## Deliberately excluded

- **Other forms with the same pattern.** About 13 other `useActionState` forms have a controlled
  `<select>`, including `StorefrontConfigForm`, `ProductForm` and `PromotionForm`. Whether each is
  affected is the job of `#1956`. This slice changes `ThemeGalleryClient.tsx` only. Copying the
  pattern into a shared hook is also left for `#1956`, which will know how many forms need it.
- **The Apply theme path** (`handleApplyTheme`, `router.refresh()`). It isn't a form submission and
  isn't affected.
- **Re-syncing `fontPreset`/`heroStyle` state when `initialSettings` changes for another reason**
  (for example, another admin saves in a second tab). Out of scope; this is unchanged.
- **No change to the server action** (`features/admin/themes.ts`), `lib/themes/form.ts`, the schema
  or any other file under `lib/`.

## Risk

- **jsdom might not reproduce the reset.** React's automatic reset calls `form.reset()`, which jsdom
  implements, and the test's starting values are chosen so that a reset to either the initial value
  or the first option fails the assertion. If the test still passes on the pre-fix code, Build
  stops and reports back rather than shipping a test that proves nothing (R7).

## Open items carried forward

- `#1956`: check the other forms.
