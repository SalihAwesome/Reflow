---
name: verify
description: Runs the Reflow web app (patient app, pharmacist console, caregiver page) on a throwaway local Supabase and drives it in a browser to prove a change works. Use after changing anything in web/, rules/, shared/, or supabase/, before you claim that a screen, server action, plan rule, or migration works, and whenever a task says to verify, drive, or screenshot Reflow.
---

# Verify Reflow

Reflow is one Next.js app in `web/` with a Supabase database. Patients use `/`, pharmacists use `/console`, and caregivers use `/caregiver`. This skill starts that app against an empty database, loads the fictional demo, and drives it with the Playwright MCP browser tools.

The firmware in `firmware/` is not covered. Use `pio test -e native` there.

## Never do this

- **Do not run `npm run dev`, `next start`, or `tools/load-demo.mjs` yourself to verify.** `web/.env.local` can hold the keys of the hosted production project, and all three read it. `verify.mjs up` replaces every name in that file.
- **Do not drive any port other than 3210.** A server on 3000 or 3100 belongs to the user and can be connected to production.
- **Do not run `next build` while the user has a `next start` running.** Both use `web/.next`. `next dev` writes to `web/.next/dev`, so this skill is safe next to it.
- **Do not pass `--remote` to the Supabase CLI.** The repo folder is linked to production.

## Launch

Run from the repo root:

```bash
node .agents/skills/verify/verify.mjs up
```

It needs Docker (`docker desktop start`), the Supabase CLI, and `web/node_modules`. It takes about a minute when the Supabase images are on the machine, and much longer the first time. Give the command a 10 minute timeout.

`up` does this:

1. It copies `supabase/migrations` to `.verify/run/` and starts a Supabase project named `ReflowVerify` on ports 55420 to 55422. The user's own `Reflow` project is not touched.
2. It applies every migration and loads `supabase/seed/demo.json`.
3. It starts `next dev` on `http://localhost:3210` and runs the doctor.

The app is ready when the last line is `READY http://localhost:3210`. Ready means that the demo patient signed in and `/daily` showed their doses.

`next dev` picks up edits in `web/` without a restart. After a change in `supabase/`, `rules/`, or `shared/`, run `down` and then `up`.

Only one run can exist per machine, because the ports and the project name are fixed. If `up` says that a run exists, do not drive it unless you started it. If it says that another checkout owns the database, it names that checkout. A run whose dev server is gone still holds its stopped containers until someone runs `down` in that checkout, so ask the user before you do.

## Doctor

```bash
node .agents/skills/verify/verify.mjs doctor
```

Run it before the first drive and after anything surprising. It exits with code 1 if a check fails. It checks the following:

- The dev server is ours and is on port 3210.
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
  for (const name of ['reflow-access-token', 'reflow-language']) await page.context().clearCookies({ name });
  await page.goto('http://localhost:3210/');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();
}
```

Accounts. The password of each one is `reflow-verify`.

| Email | Who | How a user signs in |
|---|---|---|
| `patient@reflow.test` | Abu Khalid, active plan | "Try the demo" on `/` or `/profile` |
| `review@reflow.test` | Umm Yousef, waits for review | The form on `/profile` |
| `pharmacist@reflow.test` | Demo Pharmacist | "Try the demo" on `/console` |
| `caregiver@reflow.test` | Demo Caregiver | "Try the demo" on `/caregiver` |

One browser holds one session. To change person, click "Sign out" on `/profile` or in the console sidebar. It ends only this session and goes to the start page, `/en` or `/ar`. `/caregiver` has no "Sign out" button, so there run `await page.context().clearCookies({ name: 'reflow-access-token' })`.

After you sign in with the form on `/profile`, wait for `main.getByRole('button', { name: 'Sign out' })` before you leave the page. "Manage caregiver access" also shows when signed out, so waiting for it proves nothing.

Use a viewport of 412 by 915 for patient and caregiver screens and 1440 by 900 for the console. Arabic has the same paths under `/ar`. Check it for every screen you changed.

Read the database with:

```bash
node .agents/skills/verify/verify.mjs sql "select type, level, status from public.alerts"
```

Put the demo back to its first state between drives:

```bash
node .agents/skills/verify/verify.mjs sql "select reflow_private.restore_demo()"
```

## Evidence

```bash
node .agents/skills/verify/verify.mjs evidence daily-log
```

This prints the absolute path of a new folder in `.verify/evidence/` and saves the commit and the uncommitted diff in it as `code.txt`. Git ignores `.verify/`. Use the absolute path in `page.screenshot({ path, caret: 'initial' })` and in `setInputFiles`. A relative path starts at the folder where the browser server started, which is not always the repo root. Without `caret: 'initial'`, Playwright sets `caret-color: transparent` on the inputs. A screenshot taken before React loads then causes a hydration error, and the Next.js "1 Issue" toast covers the bottom left of the page, including "Sign out" on `/profile`.

A proof has all of these:

- A screenshot or ARIA snapshot before the action and one after it. A picture of the final screen alone proves nothing about the action.
- The SQL rows that the action changed, before and after, with the query.
- The state after a page reload, so that it comes from the server.
- The real path. Click what a user clicks. Use `sql` to read and to call `restore_demo()`, never to create the result that you are proving.

Report a step that you could not reach as not verified, with the reason. Nothing here proves a production build. For that, CI runs `npm run build` and `npm run test:bundle`.

## Cleanup

```bash
node .agents/skills/verify/verify.mjs down
```

Close the browser with `browser_close`, then run this, also after a failed `up`. It stops the dev server that `up` started, deletes the `ReflowVerify` containers and volumes, and deletes `.verify/run`. It keeps `.verify/evidence`. Check that your evidence folder is still there.

Leave Docker Desktop running unless you started it.

## Limits

- A box photo with a barcode works, because the browser reads the code. Reading a box without a barcode needs `FIREWORKS_API_KEY`, which `up` leaves empty unless your shell sets it.
- Push notifications need VAPID keys, so the "Enable" buttons cannot finish.
- `/console/demo` needs an admin account, and the demo has none. `restore_demo()` is the function behind its reset button.
- The band page needs Web Bluetooth and a band.
