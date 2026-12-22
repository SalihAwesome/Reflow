# Patient monitoring

A pharmacist sees every patient of the pharmacy with a red, amber, or green state, closes an alert with a note, and opens the patient's dose record.

## Sub-features

- `monitor-board` sorts the patients by their most urgent open alert.
- `monitor-close` closes an alert with a required note.
- `monitor-filter` finds a patient by name or by state.
- `monitor-record` shows what a patient recorded in the last 7 days.

## How to get to it (user POV)

- Choose "Monitoring" in the console menu.
- Open `/console/monitor`. Signed out, it goes to `/sign-in` and comes back after the sign-in.
- Choose "Dose record" next to a patient.

## Driving it with the Playwright MCP

Preconditions:

- Signed in as the demo pharmacist at 1440 by 900, with the tours skipped.
- The demo is in its first state, so Abu Khalid has one open `missedDose` alert.

- **Open the board.** Run `await page.getByRole('navigation', { name: 'Console navigation' }).getByRole('link', { name: 'Monitoring' }).click()`. The buttons in the group "Patient status" read "All 2", "Contact today 0", "Check in 1", "On track 0", and "No active plan 1". Abu Khalid is first.
- **Filter the board.** Click "No active plan 1". Only Umm Yousef stays. Click "All 2".
- **Open the form.** Run `const row = main.getByRole('listitem').filter({ hasText: 'Dose not taken: Iftar' }).last()` and `await row.locator('summary').click()`.
- **Close the alert.** Run `await row.getByRole('textbox', { name: 'Closure note' }).fill('Called the patient.')` and `await row.getByRole('button', { name: 'Close alert' }).click()`. Abu Khalid changes to "On track" and reads "No open alerts". The alert moves to the summary "Closed alerts" with the note, so do not wait for its text to disappear.
- **Confirm it.** `select type, status, closed_at from public.alerts` shows `closed`, and `reflow_private.monitor_close_notes` has the note.
- **Open the record.** Click the link "Dose record" next to Abu Khalid. A page with the heading "Abu Khalid" opens. It shows the sections "Doses", "Glucose readings", and "Day by day", or "This patient recorded nothing in the last 7 days."

## Gotchas

- The alert row is inside the patient's list item, so a filter on its text matches both. Use `.last()`.
- "Close alert" is both the summary and the button. Use the role `button` to submit.
- Patients who signed up at the demo pharmacy are on the board too, so the counts grow after [sending a case](./send-a-case.md).
- Anyone can open the demo pharmacist, so that account opens the dose record of the demo patients only. For a sign-up it reads "This account cannot open this record."
