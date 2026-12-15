# Daily log

A patient with an active plan records each dose as taken or not taken, and logs glucose readings and symptoms. A dangerous reading shows what to do at once and alerts the caregiver and the pharmacist.

## Sub-features

- `daily-taken` records a dose as taken, with the time.
- `daily-not-taken` records a dose as not taken.
- `daily-check-in` saves a reading or symptoms.
- `daily-red` raises a red alert and locks the form until the patient chooses "I understand".

## How to get to it (user POV)

- Choose "Daily log" in the bottom navigation.
- Choose "Log your doses" or "Log how you feel" on the home page.
- Open `/daily`.

## Driving it with the Playwright MCP

Preconditions:

- Signed in as the demo patient, with the tours skipped.
- `select status, source, taken_at from public.dose_logs` returns no rows. Save that output.

- **Open the log.** Run `await page.goto('http://localhost:3210/')` and `await main.getByRole('link', { name: 'Log your doses' }).click()`. The heading matching `/Today.s doses/` lists eight doses. The heading uses a curly apostrophe.
- **Pick a dose.** Run `const dose = main.locator('section[aria-labelledby="daily-doses-heading"]').getByRole('listitem').filter({ hasText: 'bisoprolol' })`. Save a screenshot.
- **Mark it as taken.** Run `await dose.getByRole('button', { name: 'Taken', exact: true }).click()` and `await dose.getByRole('status').filter({ hasText: 'Taken at' }).waitFor()`. The "Taken" button is now disabled.
- **Confirm it.** Reload and wait for the same status again. `dose_logs` has one row with status `taken` and source `patient`.
- **Change it.** Run `await dose.getByRole('button', { name: 'Not taken' }).click()` and `await dose.getByRole('status').filter({ hasText: 'Not taken' }).waitFor()`. The same row changes to `not-taken` and `taken_at` is empty. There is no second row.
- **Log a low reading.** Run `const form = page.getByRole('region', { name: 'Log glucose and symptoms' })`, `await form.getByRole('spinbutton', { name: 'Meter reading' }).fill('60')`, `await form.getByRole('checkbox', { name: 'Shaking' }).check()`, and `await form.getByRole('button', { name: 'Save check-in' }).click()`. Wait for `page.getByRole('alert', { name: 'Red alert' }).filter({ hasText: 'A red alert was recorded.' })`. The sentence is the alert's text, not its name. "Call 999" appears and "Save check-in" is disabled.
- **Confirm the alert.** `select type, level, status from public.alerts` has a new `glucoseOutOfRange`, `red`, `open` row.
- **Acknowledge.** Run `await page.getByRole('button', { name: 'I understand' }).click()`. The alert closes on the page, and `daily_check_ins.acknowledged_at` is set. The row in `alerts` stays open, because only the pharmacist closes it.

## Gotchas

- `getByRole('button', { name: 'Taken' })` without `exact` also matches "Not taken".
- The doses sit on the real current day, even though home shows a Ramadan date.
- At midnight in Doha, 21:00 UTC, the log moves to the next day and a page that stayed open cannot save. At 00:00 UTC, the nightly reset clears the rows. Do not drive across those times.
- While a red alert is open, the check-in form is disabled. The alert first shows below the doses, inside the check-in section. It moves above the doses only after a reload.
