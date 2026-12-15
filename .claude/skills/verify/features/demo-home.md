# Demo sign-in and home

A visitor opens Reflow, can choose a short tour, and signs in to a fictional patient with one tap. The home page then shows the next dose. The patient can sign out from Profile.

## Sub-features

- `home-start` shows the start page to a signed-out visitor.
- `home-tour` offers the welcome tour on demand and shows the patient tour once.
- `home-demo` signs in to the demo patient.
- `home-next-dose` shows the next dose and the time left.
- `home-sign-out` ends the session and returns to the start page.

## How to get to it (user POV)

- Open `/` signed out and choose "Try the demo".
- Open `/profile` signed out and choose "Try the demo".
- Choose the "Reflow" logo, or "Home" in the bottom navigation, when signed in.
- Choose the link "Show me the tour again" on `/profile`. It opens home, and the tour starts there.
- Choose "Sign out" at the bottom of `/profile`.

## Driving it with the Playwright MCP

Preconditions:

- A new visitor at 412 by 915. A finished tour from an earlier run makes the tour steps fail.

- **Open the start page.** Run `await page.goto('http://localhost:3210/')`. The heading "Plan your Ramadan medicines with your pharmacist" appears.
- **Try the welcome tour.** Verify the page has no open dialog, then run `await main.getByRole('button', { name: 'Take a tour' }).click()`. Run `await page.getByRole('dialog', { name: 'Welcome to Reflow' }).getByRole('button', { name: 'Skip' }).click()`. The dialog closes.
- **Sign in.** Run `await main.getByRole('button', { name: 'Try the demo' }).click()` and `await page.waitForURL('**/profile')`. "Age (years)" shows 62.
- **Open home.** Run `await page.getByRole('banner').getByRole('link', { name: 'Reflow' }).click()`. A tour dialog "Your next dose" opens. Skip it.
- **Read the next dose.** Run `const next = page.locator('[data-tour="next-dose"]')`, `await next.getByRole('paragraph').filter({ hasText: /^in / }).waitFor()`, and `await next.ariaSnapshot()`. It lists medicines, a clock time, and "in … h … min".
- **Reload.** Run `await page.reload()`. The next dose is still there and no tour opens.
- **Replay the tour.** Open `/profile` and run `await main.getByRole('link', { name: 'Show me the tour again' }).click()`. Home opens with the dialog "Your next dose". Skip it.
- **Sign out.** Open `/profile` and run `await main.getByRole('button', { name: 'Sign out' }).click()` and `await page.waitForURL('**/en')`. The start page heading and "Try the demo" are back, and `page.context().cookies()` has no `reflow-access-token`. The `reflow.tour.*` keys stay, so the tours do not open again.

## Gotchas

- The demo sign-in goes to `/profile`, not to home. `/profile` has no bottom navigation.
- The next dose reads "Loading your plan…" until the browser has the server's time.
- The signed-in patient tour opens a moment after the page. A click before that can work, and the same click a second later waits forever because the page is inert.
- Home shows a Ramadan date in February 2027. Demo patients follow a fictional timetable, so this is not a clock bug.
