---
name: verify
description: Runs the Reflow web app (patient app, pharmacist console, caregiver page) on a throwaway local Supabase and drives it in a browser to prove a change works. Use after changing anything in web/, rules/, shared/, or supabase/, before you claim that a screen, server action, plan rule, or migration works, and whenever a task says to verify, drive, or screenshot Reflow.
---

# Verify Reflow

Reflow is one Next.js app in `web/` with a Supabase database. Everyone signs in on `/sign-in`. Patients then use `/`, pharmacists use `/console`, caregivers use `/caregiver`, and an administrator uses `/console/access`. This skill starts that app against an empty database, loads the fictional demo, and drives it with the Playwright MCP browser tools.

The firmware in `firmware/` is not covered. Use `pio test -e native` there.

## Never do this

- **Do not run `npm run dev`, `next start`, or `tools/load-demo.mjs` yourself to verify.** `web/.env.local` can hold the keys of the hosted production project, and all three read it. `verify.mjs up` replaces every name in that file.
- **Do not drive any port other than 3210.** A server on 3000 or 3100 belongs to the user and can be connected to production.
- **Do not run `next build` while the user has a `next start` running.** Both use `web/.next`. `next dev` writes to `web/.next/dev`, so this skill is safe next to it.
- **Do not pass `--remote` to the Supabase CLI.** The repo folder is linked to production.

## Launch

Run from the repo root:

```bash
node .claude/skills/verify/verify.mjs up
```

It needs Docker (`docker desktop start`), the Supabase CLI, and `web/node_modules`. It takes about a minute when the Supabase images are on the machine, and much longer the first time. Give the command a 10 minute timeout.

`up` does this:

1. It copies `supabase/migrations` to `.verify/run/` and starts a Supabase project named `ReflowVerify` on ports 55420 to 55422. The user's own `Reflow` project is not touched.
2. It applies every migration and loads `supabase/seed/demo.json`.
3. It starts `next dev` on `http://localhost:3210` and runs the doctor.

The app is ready when the last line is `READY http://localhost:3210`. Ready means that the demo patient signed in and `/daily` showed their doses.

`next dev` picks up edits in `web/` without a restart. After a change in `supabase/`, `rules/`, or `shared/`, run `down` and then `up`.

Doses, plans and reminders without internet need the production build, because the service worker saves pages only from one. This builds `web/` with the local keys and serves it on the same port:

```bash
node .claude/skills/verify/verify.mjs web build
```

After an edit in `web/`, run it again. `web stop` takes the website away and leaves the database running, which is what a phone without internet sees. `web start` brings it back. The rule about `next build` above applies here too.

Only one run can exist per machine, because the ports and the project name are fixed. If `up` says that a run exists, do not drive it unless you started it. If it says that another checkout owns the database, it names that checkout. A run whose dev server is gone still holds its stopped containers until someone runs `down` in that checkout, so ask the user before you do.

## Doctor

```bash
node .claude/skills/verify/verify.mjs doctor
```

Run it before the first drive and after anything surprising. It exits with code 1 if a check fails. It checks the following:

- The web server is ours and is on port 3210. The line says whether it is `next dev` or the production build.
- The database has every migration in the repo.
- The demo rows exist.
- The app reads the local database. It signs in to the local database and opens `/daily` with that token. The hosted project would refuse the token.

The server log is `.verify/run/web.log`.

## Drive

Load the browser tools with ToolSearch: `select:mcp__plugin_playwright_playwright__browser_run_code_unsafe,mcp__plugin_playwright_playwright__browser_resize,mcp__plugin_playwright_playwright__browser_snapshot,mcp__plugin_playwright_playwright__browser_take_screenshot,mcp__plugin_playwright_playwright__browser_console_messages,mcp__plugin_playwright_playwright__browser_close`.

Read [the feature map](features/README.md), then follow the file of the feature you changed. Each recipe is the body of a `browser_run_code_unsafe` call:

```js
async (page) => {
  page.setDefaultTimeout(60000); // The first visit to a route compiles it.
  const main = page.locator('main');
  // recipe steps
  return await main.ariaSnapshot();
}
```

Start every run as a new visitor. The MCP browser keeps its cookies and local storage after `browser_close`, so the last run's session and finished tours are still there:

```js
async (page) => {
  for (const name of ['reflow-access-token', 'reflow-refresh-token', 'reflow-language']) await page.context().clearCookies({ name });
  await page.goto('http://localhost:3210/');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();
}
```

Accounts. The password of each one is `reflow-verify`.

| Email | Who | How a user signs in | Opens |
|---|---|---|---|
| `patient@reflow.test` | Abu Khalid, active plan | "Patient" under "Try the demo" on `/` or `/sign-in` | `/` |
| `review@reflow.test` | Umm Yousef, waits for review | The form on `/sign-in` | `/` |
| `pharmacist@reflow.test` | Demo Pharmacist | "Pharmacist" under "Try the demo" | `/console` |
| `caregiver@reflow.test` | Demo Caregiver | "Caregiver" under "Try the demo" | `/caregiver` |

Sign in with the form like this. "Show password" also matches the label "Password", so `exact` is necessary:

```js
await page.goto('http://localhost:3210/sign-in');
await main.getByLabel('Email').fill('review@reflow.test');
await main.getByLabel('Password', { exact: true }).fill('reflow-verify');
await main.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForURL((url) => !url.pathname.endsWith('/sign-in'));
```

One browser holds one session. To change person, click "Sign out" on `/profile`, on `/caregiver`, or in the console menu. It ends only this session and goes to the start page, `/en` or `/ar`. If you clear cookies instead, clear `reflow-refresh-token` too. With that cookie, the app signs the same person in again.

The demo has no administrator, and no screen creates one. For `/console/access` and `/console/demo`, [create a local administrator](./features/accounts.md) first.

Use a viewport of 412 by 915 for patient and caregiver screens and 1440 by 900 for the console. Arabic has the same paths under `/ar`. Check it for every screen you changed.

Read the database with:

```bash
node .claude/skills/verify/verify.mjs sql "select type, level, status from public.alerts"
```

Put the demo back to its first state between drives:

```bash
node .claude/skills/verify/verify.mjs sql "select reflow_private.restore_demo()"
```

## Evidence

```bash
node .claude/skills/verify/verify.mjs evidence daily-log
```

This prints the absolute path of a new folder in `.verify/evidence/` and saves the commit and the uncommitted diff in it as `code.txt`. Git ignores `.verify/`. Use the absolute path in `page.screenshot({ path, caret: 'initial' })` and in `setInputFiles`. A relative path starts at the folder where the browser server started, which is not always the repo root. Without `caret: 'initial'`, Playwright sets `caret-color: transparent` on the inputs. A screenshot taken before React loads then causes a hydration error, and the Next.js "1 Issue" toast covers the bottom left of the page, including "Sign out" on `/profile`.

A proof has all of these:

- A screenshot or ARIA snapshot before the action and one after it. A picture of the final screen alone proves nothing about the action.
- The SQL rows that the action changed, before and after, with the query.
- The state after a page reload, so that it comes from the server.
- The real path. Click what a user clicks. Use `sql` to read and to call `restore_demo()`, never to create the result that you are proving.

Report a step that you could not reach as not verified, with the reason. A drive on `next dev` does not prove a production build. Use `web build` for that.

## Cleanup

```bash
node .claude/skills/verify/verify.mjs down
```

Close the browser with `browser_close`, then run this, also after a failed `up`. It stops the web server that `up` started, deletes the `ReflowVerify` containers and volumes, and deletes `.verify/run`. It keeps `.verify/evidence`. Check that your evidence folder is still there.

Leave Docker Desktop running unless you started it.

## Limits

- A box photo with a barcode works, because the browser reads the code. Reading a box without a barcode needs `FIREWORKS_API_KEY`, which `up` leaves empty unless your shell sets it.
- Push notifications need VAPID keys, so the "Enable" buttons cannot finish.
- The demo has no administrator. [Accounts](./features/accounts.md) shows how to create a local one. `restore_demo()` is the function behind the reset button on `/console/demo`.
- `up` starts without a mail server and without `REFLOW_PASSWORD_RESET_ORIGIN`, so "Forgot your password?" does not appear. Set `REFLOW_PASSWORD_RESET_ORIGIN=http://localhost:3210` in your shell before `up` to see the page. No mail arrives.
- The band page needs Web Bluetooth and a band.
