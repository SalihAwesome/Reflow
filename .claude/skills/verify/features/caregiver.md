# Caregiver

A patient shares their accepted plan with someone they trust. That person sees the plan, which doses are recorded today, and the alerts. They cannot change anything and do not see glucose readings.

## Sub-features

- `care-doses` shows a linked patient's doses and what is recorded, read-only.
- `care-alerts` lists the alerts, the most urgent first.
- `care-invite` creates an invitation link.
- `care-accept` links the caregiver to the patient.
- `care-remove` ends the access.

## How to get to it (user POV)

- Choose "Caregiver" under "Try the demo" on `/`, `/sign-in`, or `/caregiver`.
- Choose "Manage caregiver access" on `/profile`.
- Open an invitation link. A caregiver without an account chooses "Create a caregiver account" there and returns to the invitation.
- Choose "View alerts" to open `/alerts`.

## Driving it with the Playwright MCP

Preconditions:

- The demo is in its first state, so the demo caregiver follows Abu Khalid and one amber alert is open.
- To invite from Umm Yousef, run [the plan review](./plan-review.md) first if you also want to see doses there. Without it, the caregiver sees the name and no plan.

- **See the plan.** Signed out, run `await page.goto('http://localhost:3210/caregiver')` and click "Caregiver". The region "Abu Khalid" reads "Read-only access" and lists Suhoor, Iftar, and Night with times. A dose whose time has come reads "Not recorded" until the patient records it.
- **See the alerts.** Open `/alerts`. "Dose not taken: Iftar" is listed for Abu Khalid. If you ran [the daily log](./daily-log.md) since the last reset, its red alert is above it.
- **Create an invitation.** Click "Sign out", then sign in as `review@reflow.test` with the form on `/sign-in`. Open `/caregiver` and click "Create invitation link". Run `const link = await main.locator('input[readonly]').inputValue()`.
- **Open it as the caregiver.** Click "Sign out". Run `await page.goto('about:blank')` and `await page.goto(link)`. "You received an invitation" appears. Click "Caregiver". "Patient Umm Yousef" appears.
- **Accept it.** Click "Accept invitation". A status reads "Invitation accepted" and an "Umm Yousef" region appears. `caregiver_links` has a second row.
- **Remove it.** Sign in as `review@reflow.test`, open `/caregiver`, and click "Remove access" next to Demo Caregiver. The row in `caregiver_links` stays and gets a `revoked_at` time. Sign in as the caregiver again: the "Umm Yousef" region is gone.

## Gotchas

- The invitation is in the URL hash. Going from `/caregiver` straight to the link does not reload the page, so nothing appears. Open `about:blank` first, as a new tab would.
- A new invitation replaces the last one, and each link works once.
- When a patient, a pharmacist, or an administrator is signed in, the invitation page offers "Sign out and use another account". The invitation stays in the browser tab.
- `restore_demo()` deletes open invitations and the demo caregiver's other links.
