# Dose notifications

On the patient home screen, enable dose notifications. The browser asks for permission and the app saves its subscription. Open the app to receive alerts at countdown zero. The scheduled server push covers the app when it is closed.

## iPhone and iPad

Web push needs iOS 16.4 or later and Reflow on the Home Screen. In Safari the site shows how to add it in place of the button. Safari removes the permission when a push shows nothing, so `public/sw.js` shows a notification without details where Chrome stays silent.

## Android app, alerts and chat

The installed app gets a Firebase Cloud Messaging message that holds only its kind and the receiver's account ID. Red alerts go at once. Amber and green alerts make one summary at 10:00 Doha time for the day before. `POST /api/monitor/dispatch` sends what waits, and the minute job repeats what failed. Browsers get a chat notice without the message or a name.

## Without internet

A patient who opened Reflow once with internet can open it without. `public/sw.js` answers every address with the saved page `app/[lang]/offline`, and that page reads the saved plan.

- An open app keeps its reminders. It uses the plan that it already has and the last known difference between the phone's clock and the server's clock.
- A closed app cannot ring. The server push needs a connection, and a push that waits longer than 10 minutes is dropped. Browsers have no way to schedule a notification on the phone.
- A recorded dose waits in the service worker and goes to `POST /api/daily-doses` when the connection is back. The worker sends how long ago the tap was, and the server subtracts that from its own clock. In Chrome, Background Sync sends the dose also when the app is closed.
- The server refuses a dose of a replaced plan and a dose older than 7 days. The patient sees which records their pharmacy did not get.
- The minute job can report a dose as missed before the phone is back online. `record_daily_dose` closes that alert when the dose was taken on time, and the board shows why. The alert opens again if the patient changes that record to not taken or undoes it. A caregiver can still get the push of the first alert.

The saved pages come only from a production build, because file names in `next dev` do not change with their content.

## Deployment

Supply the following in the Next.js server environment:

- `REFLOW_VAPID_PUBLIC_KEY` and `REFLOW_VAPID_PRIVATE_KEY` are one stable VAPID pair. Generate them once with `npm exec -- web-push generate-vapid-keys` in `web/` and store the private key in the server's secret settings. Rotating the pair requires browsers to subscribe again.
- `REFLOW_VAPID_SUBJECT` is an operator-controlled HTTPS URL or `mailto:` contact. The local key pair stays in `web/.env.local`.
- `REFLOW_FIREBASE_SERVICE_ACCOUNT` is the JSON text of a Firebase service account that may send messages. Without it no message goes to the app, and web push works as before.
- `REFLOW_NOTIFICATION_CRON_SECRET` is a random secret of at least 32 characters. Use the same value in Supabase Vault as `reflow_notification_cron_secret`. Set the full deployed HTTPS URL of `/api/notifications/cron` in Vault as `reflow_notification_url`.
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SERVICE_ROLE_KEY` use the existing project configuration.

The migrations register the once-per-minute job. The job returns without a request until its Vault entries exist. Create the secrets using the project Dashboard or a secure SQL session. Individual delivery failures surface as failed runs on the route, and an expired subscription is removed. Use Cron job history and the `net._http_response` status from an authorized database session to check HTTP delivery.

The canonical scheduled dose ID is the UUIDv8 produced by `doseOccurrenceId(planLineId, scheduledUtcMillis)`. It identifies the same occurrence for foreground, server, and `DoseLog` consumers.
