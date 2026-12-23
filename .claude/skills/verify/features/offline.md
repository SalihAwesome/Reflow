# Without internet

A patient who opened Reflow once with internet can open it without. The saved plan, the daily log and the reminders of an open app work. A recorded dose waits on the phone and reaches the pharmacy later with the time of the tap.

## Sub-features

- `offline-open` opens home, plan, daily log and fasting help without a server.
- `offline-dose` keeps a recorded dose and sends it when the server is back.
- `offline-alert` closes a missed-dose alert that was raised while the phone was offline.
- `offline-reminder` rings a dose while the app is open.
- `offline-wipe` removes the saved plan at sign-out.

## How to get to it (user POV)

- Open the installed app in flight mode.
- Lose the connection while Reflow is open, then choose a tab or mark a dose.

## Driving it with the Playwright MCP

Preconditions:

- `verify.mjs web build` printed `READY`. Pages are not saved in `next dev`.
- The service worker and its caches are gone. After the new visitor step, run `await page.evaluate(async () => { for (const key of await caches.keys()) await caches.delete(key); for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); })` and reload.
- Signed in as the demo patient, with the tours skipped.

Stop the server to go offline. `page.context().setOffline(true)` does not reach the requests of the service worker.

- **Save the app.** Stay on home until `await page.waitForFunction(async () => (await (await caches.open('reflow-offline-screen')).keys()).length > 5)` returns. The cache `reflow-offline-plan` then holds `/offline/plan`.
- **Go offline.** Run `verify.mjs web stop`.
- **Mark a dose on the open page.** On `/daily`, mark a dose as taken. The row shows "Taken at" and "Saved on this phone". The page does not reload.
- **Open it cold.** Close the tab and open `/`, `/plan`, `/daily`, `/daily/break-fast` and `/ar/daily` in a new one. Each shows "No internet" and the time of the saved plan. `/devices` and `/profile` say "This page needs the internet." The dose is still marked.
- **Raise the alert.** The minute job does not run here. Run `select public.monitor_closed_dose('<version id>', '<dose id>', 'iftar', now())` as `service_role`, with the ids from the cache `reflow-unsent-doses`.
- **Come back.** Run `verify.mjs web start`. Within 15 seconds the page opens the live daily log on its own, without "Saved on this phone".
- **Check the rows.** `dose_logs.taken_at` is the time of the tap, not of the sync. The alert is `closed`, its row in `reflow_private.monitor_close_notes` is `sent-late`, and the patient does not see it. An alert about a dose marked as not taken stays open.
- **Read it as the pharmacist.** On `/console/monitor`, the closed alert says "The patient took this dose on time."
- **Ring a reminder.** While offline, set the clock to 8 seconds before a dose: `localStorage.setItem('reflow.clock-correction', String(Date.parse('2027-02-10T17:24:00Z') - 8000 - Date.now()))`. Open `/` with notifications granted and wait 12 seconds. `(await (await navigator.serviceWorker.ready).getNotifications())` has "Time for your medicines". Set the value back to `0`.
- **Sign out.** Online, sign out on `/profile`. The cache `reflow-offline-plan` is empty or gone. Stop the server and open `/`: it says "No plan is saved on this phone." `/daily/break-fast` still opens.

## Gotchas

- The demo plan rings only on the days of the Ramadan timetable, online too. That is why the reminder step uses 2027-02-10.
- A page that is open while the server is away logs failed requests. Those are not findings here.
- The daily log uses the real day, and home shows a Ramadan date.
