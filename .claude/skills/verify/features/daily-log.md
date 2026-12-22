# Daily log

A patient with an active plan records each dose as taken or not taken, can undo it, and logs glucose readings and symptoms. The history page shows the last 30 days and prints as a report. A dangerous reading shows what to do at once and alerts the caregiver and the pharmacist.

## Sub-features

- `daily-taken` records a dose as taken, with the time.
- `daily-not-taken` records a dose as not taken.
- `daily-undo` removes a record.
- `daily-check-in` saves a reading or symptoms.
- `daily-red` raises a red alert and locks the form until the patient chooses "I understand".
- `daily-history` shows and prints the last 30 days.

## How to get to it (user POV)

- Choose "Daily log" in the bottom navigation.
- Choose "Log your doses" or "Log how you feel" on the home page.
- Open `/daily`. Choose "See your last 30 days" there, or open `/daily/history`.

## Driving it with the Playwright MCP

Preconditions:

- Signed in as the demo patient, with the tours skipped.
- `select status, source, taken_at from public.dose_logs` returns no rows. Save that output.

- **Open the log.** Run `await page.goto('http://localhost:3210/')` and `await main.getByRole('link', { name: 'Log your doses' }).click()`. The heading matching `/Today.s doses/` lists eight doses. The heading uses a curly apostrophe.
- **Pick a dose.** Run `const dose = main.locator('section[aria-labelledby="daily-doses-heading"]').getByRole('listitem').filter({ hasText: 'Bisoprolol' })`. It is due at iftar. Save a screenshot.
- **Mark it as taken.** Before its time, the row has one button. Run `await dose.getByRole('button', { name: 'I took this early' }).click()` and `await dose.getByRole('button', { name: 'Yes, I took it' }).click()`. After its time, run `await dose.getByRole('button', { name: 'Taken', exact: true }).click()` instead. Then run `await dose.getByRole('status').filter({ hasText: 'Taken at' }).waitFor()`.
- **Confirm it.** Reload and wait for the same status again. `dose_logs` has one row with status `taken` and source `patient`.
- **Undo it.** Run `await dose.getByRole('button', { name: 'Undo' }).click()`. The first buttons come back, and `dose_logs` has no row.
- **Mark one as not taken.** Use a dose whose time has come, such as the Suhoor row of Metformin after 04:10. Click "Not taken". The status reads "Not taken", and the row has status `not-taken` and an empty `taken_at`.
- **Log a low reading.** Run `const form = page.getByRole('region', { name: 'Log glucose and symptoms' })`, `await form.getByRole('spinbutton', { name: 'Meter reading' }).fill('60')`, `await form.getByRole('checkbox', { name: 'Shaking' }).check()`, and `await form.getByRole('button', { name: 'Save check-in' }).click()`. Wait for `page.getByRole('alert', { name: 'Red alert' }).filter({ hasText: 'A red alert was recorded.' })`. The sentence is the alert's text, not its name. "Call 999" appears and "Save check-in" is disabled.
- **Confirm the alert.** `select type, level, status from public.alerts` has a new `glucoseOutOfRange`, `red`, `open` row.
- **Acknowledge.** Run `await page.getByRole('button', { name: 'I understand' }).click()`. The alert closes on the page, and `daily_check_ins.acknowledged_at` is set. The row in `alerts` stays open, because only the pharmacist closes it.
- **Open the history.** Run `await main.getByRole('link', { name: 'See your last 30 days' }).click()`. "Your history" lists the reading of 60 below the low limit and today's doses. "Print or save as PDF" opens the print dialog of the browser, so do not click it in a script. To see the report, run `await page.emulateMedia({ media: 'print' })` and save a screenshot.

## Gotchas

- `getByRole('button', { name: 'Taken' })` without `exact` also matches "Not taken".
- A recorded dose has "Undo" while its time to record is open. After that, the button reads "Change" and asks for taken or not taken, because the pharmacy already has an alert about the dose.
- The doses sit on the real current day, even though home shows a Ramadan date.
- At midnight in Doha, 21:00 UTC, the log moves to the next day and a page that stayed open cannot save. At 00:00 UTC, the nightly reset clears the rows. Do not drive across those times.
- While a red alert is open, the check-in form is disabled. The alert first shows below the doses, inside the check-in section. It moves above the doses only after a reload.
