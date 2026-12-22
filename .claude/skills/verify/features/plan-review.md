# Review and accept a plan

A pharmacist works through a patient's case until nothing is left to do, and approves the plan. The patient sees the times only after that, and the plan starts when they accept it.

## Sub-features

- `review-queue` lists the cases that wait.
- `review-identify` confirms a medicine that the patient entered.
- `review-sign` approves the fasting advice and each dose.
- `review-left-out` asks the pharmacist to check medicines that the new plan would stop.
- `review-approve` approves the plan.
- `review-accept` lets the patient accept it.

## How to get to it (user POV)

- Sign in as a pharmacist and choose a patient in the queue. The search box and the filter buttons shorten a long queue.
- Choose "Review queue" in the console menu.
- As the patient, open `/plan`. The home page links to the new plan only when the patient already has an active plan, so Umm Yousef sees no link there.

## Driving it with the Playwright MCP

Preconditions:

- The demo is in its first state, so Umm Yousef's version has status `draft` in `plan_versions`.
- 1440 by 900 for the pharmacist and 412 by 915 for the patient, with the tours skipped.

- **Open the case.** Run `await page.goto('http://localhost:3210/sign-in')`, click "Pharmacist", and run `await main.getByRole('link', { name: /Umm Yousef/ }).click()`. `#review-progress` reads "Left to do: 4" and "Approve plan" is disabled.
- **Approve the fasting advice.** Click "Approve this fasting advice". `#review-progress` reads "Left to do: 3".
- **Open a medicine.** Run `const list = main.locator('section[aria-labelledby="review-medicines-heading"]')`. Click a medicine's header button only if its `aria-expanded` is not `true`, because a second click closes it.
- **Identify the unknown medicine.** Open `/^Unknown medicine/`. Atorvastatin is already selected. Run `await list.getByRole('radio', { name: 'I asked the patient' }).check()` and click "Save medicine". Wait for `list.getByRole('button', { name: /^atorvastatin.*Done$/ })`.
- **Approve gliclazide.** Open `/^Gliclazide/`, click "Approve dose", and wait for `list.getByRole('button', { name: /^Gliclazide.*Done$/ })`.
- **Approve metformin.** Open `/^Metformin/`, click "Approve all doses", and wait for `list.getByRole('button', { name: /^Metformin.*Done$/ })`. `#review-progress` reads "Everything is checked".
- **Approve the plan.** Click "Approve plan". The page reads "Plan approved" and "Approved by Demo Pharmacist · Licence demo-licence". The version has status `approved`, and `pharmacist_name` and `approved_at` are set.
- **Sign in as the patient.** Click "Sign out" in the navigation "Console navigation". Sign in as `review@reflow.test` with the form on `/sign-in`.
- **Accept the plan.** Open `/plan`. Run `await main.getByRole('button', { name: 'Accept this plan' }).click()` and `await page.locator('#new-plan-heading').waitFor({ state: 'detached' })`. The version has status `active` and `accepted_at` is set.

## Gotchas

- Wait for "Done" on one medicine before you act on the next. An earlier click sends an old revision, and the page answers "Someone changed this case while you had it open." That answer is correct behavior.
- After "Save medicine", atorvastatin is done, although its card still offers "Approve dose".
- A sign-up case can also be in the queue. Choose the patient by name, not by position.
- "Medicines this plan would stop" appears only when the patient has an active plan and the new request leaves out one of its medicines. "Approve plan" stays disabled until the pharmacist ticks the box. To see it, send a change from the demo patient with one medicine removed. The approval sends the list that was on screen. If the patient's current medicines changed since then, the server answers "Someone changed this case while you had it open." The database does not check the list.
