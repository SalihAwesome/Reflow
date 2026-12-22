# Send a case

A new patient creates an account, gives their details and consent, lists their medicines, and answers health questions. The case then waits at the pharmacy. A patient who already has a plan sends a change the same way.

## Sub-features

- `case-sign-up` creates a patient account.
- `case-profile` saves age, weight, sex, pharmacy, and consent.
- `case-photo` finds a medicine from the barcode in a box photo.
- `case-search` finds a medicine by name.
- `case-health` assesses the fasting risk from the answers.
- `case-submit` sends the case and shows what was sent.
- `case-change` starts from the medicines of the active plan.

## How to get to it (user POV)

- Choose "Get started" on `/` signed out.
- Open `/sign-in` and choose "Create an account".
- As a patient with a plan, open `/scan`.
- A patient with an account continues on `/scan` and then `/health`.

## Driving it with the Playwright MCP

Preconditions:

- Signed out, at 412 by 915, with the tours skipped.
- No account uses `verify-patient@example.test`. `restore_demo()` does not delete sign-ups, so use a new address for a second drive.

- **Sign up.** Run `await page.goto('http://localhost:3210/')` and `await main.getByRole('link', { name: 'Get started' }).click()`. "A patient" is already chosen. Fill "Name", "Email", and "Password" (8 characters or more, with `{ exact: true }`), then click the button "Create an account". `/profile` opens with "Age (years)".
- **Save the profile.** Fill "Age (years)" with 45 and "Weight (kg)" with 80. Run `await main.getByRole('combobox', { name: 'Sex' }).selectOption('male')` and `await main.getByRole('combobox', { name: 'Pharmacy' }).selectOption({ label: 'Reflow Demo Pharmacy' })`. Click "Continue". The heading changes to "Your consent".
- **Give consent.** Run `await main.getByRole('checkbox', { name: /^I agree/ }).check()` and `await main.getByRole('radio', { name: 'Delete after pharmacist approval' }).check()`. Click "Save and continue". The heading changes to "Profile saved".
- **Add a medicine from a photo.** Click the link "Scan medicines" and wait for the button "Take a photo". Run `await page.locator('input[type=file]').setInputFiles('<repo>/data/boxes/chartwell-metformin.jpg')` with the absolute path of the repo. "Is this your medicine?" appears with Metformin. Fill "Strength printed on the box" with `500 mg` and "How many times a day do you take it?" with `3`. Click "Yes, this is my medicine".
- **Or add it by name.** Click "Search by name" on the scan page. Run `await main.getByRole('searchbox', { name: 'Medicine name' }).fill('metformin')` and click the button "Metformin". Fill in the same two fields and confirm. "Medicines you added" lists Metformin.
- **Open the questions.** Click the link "Continue to health questions" and wait for `**/health`.
- **Answer them.** A man gets 13 questions and a woman gets 14. This loop picks the last answer of each question and "None of these" for the red flags. The heading "Diabetes fasting risk" then appears.

  ```js
  for (let last = false; !last;) {
    const group = main.getByRole('group').first();
    const legend = await group.locator('legend').innerText();
    last = legend.includes('Choose all that apply');
    await (last ? group.getByRole('checkbox', { name: 'None of these' }) : group.getByRole('radio').last()).check();
    await main.getByRole('button').last().click();
    if (!last) await main.getByText(legend, { exact: true }).waitFor({ state: 'detached' });
  }
  ```

- **Send the case.** Click "Send to my pharmacy". A status reads "Your case was sent to your pharmacy."
- **Confirm it.** Click "See what you sent". `/draft` reads "Waiting for pharmacist" and shows no times and no doses. In the database, the patient has a `plan_versions` row with status `draft`.
- **Second view.** Click "Sign out" on `/profile`, then sign in as the demo pharmacist at 1440 by 900. The queue lists the new patient.
- **Send a change.** Sign in as the demo patient and open `/scan`. "Medicines you added" lists the five medicines of the active plan, so the patient removes or adds only what changed.

## Gotchas

- `/profile` shows a summary when the details are complete. Click "Edit details" to change them.
- Use a photo from `data/boxes/`. Its barcode is enough. Without `FIREWORKS_API_KEY`, a photo without a barcode opens the search with "We couldn’t identify this medicine from the photo."
- After such a photo, a medicine that you pick by name keeps the photo, and `/draft` lists it as "Medicine sent for identification".
- Each question replaces the last one with an animation. Read the legend again before you answer.
- Each "I don't know" makes the result "Risk assessment incomplete". That is correct.
