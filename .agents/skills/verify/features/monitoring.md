# Patient monitoring

A pharmacist sees every patient of the pharmacy with a red, amber, or green state, and closes an alert with a note.

## Sub-features

- `monitor-board` sorts the patients by their most urgent open alert.
- `monitor-close` closes an alert with a required note.

## How to get to it (user POV)

- Choose "Patient monitoring" in the pharmacist navigation.
- Open `/console/monitor`. Signed out, it links to the sign-in on `/console`.

## Driving it with the Playwright MCP

Preconditions:

- Signed in as the demo pharmacist at 1440 by 900, with the tours skipped.
- The demo is in its first state, so Abu Khalid has one open `missedDose` alert.

- **Open the board.** Run `await page.getByRole('navigation', { name: 'Pharmacist navigation' }).getByRole('link', { name: 'Patient monitoring' }).click()`. The list "Patient status" reads 0 "Contact today", 1 "Check in", and 1 "On track". Abu Khalid is first.
- **Open the form.** Run `const row = main.getByRole('listitem').filter({ hasText: 'Dose not taken: Iftar' }).last()` and `await row.locator('summary').click()`.
- **Close the alert.** Run `await row.getByRole('textbox', { name: 'Closure note' }).fill('Called the patient.')` and `await row.getByRole('button', { name: 'Close alert' }).click()`. Abu Khalid changes to "On track" and reads "No open alerts".
- **Confirm it.** `select type, status, closed_at from public.alerts` shows `closed`, and `reflow_private.monitor_close_notes` has the note.

## Gotchas

- The alert row is inside the patient's list item, so a filter on its text matches both. Use `.last()`.
- "Close alert" is both the summary and the button. Use the role `button` to submit.
- Patients who signed up at the demo pharmacy are on the board too, so the counts grow after [sending a case](./send-a-case.md).
