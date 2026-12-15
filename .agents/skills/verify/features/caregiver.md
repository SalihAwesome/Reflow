# Caregiver

A patient shares their accepted plan with someone they trust. That person sees the doses and the alerts, and cannot change anything.

## Sub-features

- `care-doses` shows a linked patient's doses, read-only.
- `care-alerts` lists the alerts, the most urgent first.
- `care-invite` creates an invitation link.
- `care-accept` links the caregiver to the patient.
- `care-remove` ends the access.

## How to get to it (user POV)

- Open `/caregiver` and choose "Try the demo".
- Choose "Manage caregiver access" on `/profile`.
- Open an invitation link.
- Choose "View alerts" to open `/alerts`.

## Driving it with the Playwright MCP

Preconditions:

- The demo is in its first state, so the demo caregiver follows Abu Khalid and one amber alert is open.
- To invite from Umm Yousef, run [the plan review](./plan-review.md) first if you also want to see her doses. Without it, the caregiver sees her name and no plan.

- **See the plan.** Signed out, run `await page.goto('http://localhost:3210/caregiver')` and click "Try the demo". The region "Abu Khalid" reads "Read-only access" and lists Suhoor, Iftar, and Night with times.
- **See the alerts.** Open `/alerts`. "Dose not taken: Iftar" is listed for Abu Khalid. If you ran [the daily log](./daily-log.md) since the last reset, its red alert is above it.
- **Create an invitation.** Clear the session cookie, sign in on `/profile` as `review@reflow.test`, and wait for the button "Sign out". Open `/caregiver` and click "Create invitation link". Run `const link = await main.locator('input[readonly]').inputValue()`.
- **Open it as the caregiver.** Clear the session cookie. Run `await page.goto('about:blank')` and `await page.goto(link)`. "You received an invitation" appears. Click "Try the demo". "Patient Umm Yousef" appears.
- **Accept it.** Click "Accept invitation". A status reads "Invitation accepted" and an "Umm Yousef" region appears. `caregiver_links` has a second row.
- **Remove it.** Sign in as `review@reflow.test`, wait for the button "Sign out", open `/caregiver`, and click "Remove access" next to Demo Caregiver. The row in `caregiver_links` stays and gets a `revoked_at` time. Sign in as the caregiver again: the "Umm Yousef" region is gone.

## Gotchas

- The invitation is in the URL hash. Going from `/caregiver` straight to the link does not reload the page, so nothing appears. Open `about:blank` first, as a new tab would.
- A new invitation replaces the last one, and each link works once.
- When someone is signed in, the sign-in form is inside "Sign in with another account".
- `/caregiver` has no "Sign out" button. The recipe clears the session cookie instead.
- `restore_demo()` deletes open invitations and the demo caregiver's other links.
