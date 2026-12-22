# Public pages

Anyone can read Help, Privacy, and About without an account. A wrong address shows a translated page with a way back.

## Sub-features

- `public-help`, `public-privacy`, and `public-about` explain the service.
- `public-footer` links to them from the start page, the console, and the account pages.
- `public-title` gives every page its own title and a picture for shared links.
- `public-missing` answers a wrong address with status 404.

## How to get to it (user POV)

- Choose a link in the footer of the start page, `/sign-in`, `/profile`, `/caregiver`, or a console page.
- Open `/help`, `/privacy`, or `/about`.
- Open an address that has no page, such as `/nope`.

## Driving it with the Playwright MCP

Preconditions: none. Check both languages at 412 by 915.

- **Read the pages.** Open each of the three pages, then the same path under `/ar`. Each one has one `h1`, and `await page.title()` ends in "| Reflow" or "| ريفلو".
- **Use the footer.** On `/`, run `await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click()`. "Privacy" opens.
- **Open a wrong address.** Run `const response = await page.goto('http://localhost:3210/nope')`. `response.status()` is 404 and the heading reads "We can’t find this page". `/ar/nope` shows the Arabic page with the same status.
- **Go back.** Click "Back to home". The start page opens, or the home page of the role that is signed in.

## Gotchas

- `/privacy` lists what Reflow stores, who sees it, and which services it uses. When a change stores something new or sends data to a new service, update the page in both languages in `web/lib/shell/site-copy.ts`.
- The tab bar of the patient app replaces the footer on Home, Plan, Daily log, and Band.
