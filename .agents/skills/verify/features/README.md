# Reflow verification map

This folder is the maintained source for verifying what Reflow's users can do. Read this index first, then use the matching file as the recipe.

## Baseline preconditions

- `verify.mjs up` printed `READY http://localhost:3210`, and this run started it.
- `verify.mjs doctor` passes.
- The demo is in its first state. After another drive, run `verify.mjs sql "select reflow_private.restore_demo()"`.
- The browser is a new visitor, as `SKILL.md` shows.
- The tours are done or skipped. The public start page offers a tour on demand. First visits to signed-in Home and the console open a tour that blocks the page.

To skip all tours when the tour is not what you are testing, run this after the new visitor step:

```js
await page.goto('http://localhost:3210/');
await page.evaluate(() => ['welcome', 'patient', 'console'].forEach((id) => localStorage.setItem('reflow.tour.' + id, 'complete')));
```

## Driving conventions

- Every recipe is the body of the `browser_run_code_unsafe` function in `SKILL.md`, so `page` and `main` exist.
- Prefer roles and visible names. The names here are the English ones. For Arabic, use ids such as `#new-plan-heading` and `#review-progress`.
- After a click that saves, wait for the text that proves the save. Do not use a fixed delay.
- The recipes sign in with "Try the demo" when the role has that button.

## Proof and skip reporting

- Create the evidence folder first and put every file of the drive in it.
- Name the feature ID and the entry point that you used.
- If you skip an entry point, say so. Another path does not cover it.

## Known noise

- While signed out, the console logs 401 for `/api/monitor` and `/api/notifications`.
- A hydration error about `caret-color: transparent` on the inputs comes from a screenshot without `caret: 'initial'` that ran before React was ready. Playwright sets that style, not the app. Its "1 Issue" toast blocks clicks at the bottom left. Load the page again without a screenshot to confirm it and to clear the toast.
- Any other console error is a finding.
- The round "Rendering" or "N" badge at the bottom left is the Next.js dev badge.

## Features

- [Demo sign-in and home](./demo-home.md) covers the start page, the tours, the next dose, and signing out.
- [Daily log](./daily-log.md) covers recording doses, check-ins, and red alerts.
- [Send a case](./send-a-case.md) covers sign-up, profile, medicines, and health questions.
- [Review and accept a plan](./plan-review.md) covers the pharmacist's review and the patient's acceptance.
- [Caregiver](./caregiver.md) covers shared plans, alerts, and invitations.
- [Patient monitoring](./monitoring.md) covers the pharmacist's board and closing alerts.

Not mapped yet: AI reading of boxes without a barcode, band pairing on `/devices`, push notifications, Ramadan reports, `/console/demo`, and "Revise plan".
