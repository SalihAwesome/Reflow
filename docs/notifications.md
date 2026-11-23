# Dose notifications

On the patient home screen, enable dose notifications in Chrome on Android. Chrome asks for permission and the app saves that browser's subscription. Open the app to receive alerts at countdown zero. The scheduled server push covers the app when it is closed.

## Deployment

Supply the following in the Next.js server environment:

- `REFLOW_VAPID_PUBLIC_KEY` and `REFLOW_VAPID_PRIVATE_KEY` are one stable VAPID pair. Generate them once with `npm exec -- web-push generate-vapid-keys` in `web/` and store the private key in the server's secret settings. Rotating the pair requires browsers to subscribe again.
- `REFLOW_VAPID_SUBJECT` is an operator-controlled HTTPS URL or `mailto:` contact. The local key pair stays in `web/.env.local`.
- `REFLOW_NOTIFICATION_CRON_SECRET` is a random secret of at least 32 characters. Use the same value in Supabase Vault as `reflow_notification_cron_secret`. Set the full deployed HTTPS URL of `/api/notifications/cron` in Vault as `reflow_notification_url`.
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SERVICE_ROLE_KEY` use the existing project configuration.

The migrations register the once-per-minute job. The job returns without a request until its Vault entries exist. Create the secrets using the project Dashboard or a secure SQL session. Individual delivery failures surface as failed runs on the route, and an expired subscription is removed. Use Cron job history and the `net._http_response` status from an authorized database session to check HTTP delivery.

The canonical scheduled dose ID is the UUIDv8 produced by `doseOccurrenceId(planLineId, scheduledUtcMillis)`. It identifies the same occurrence for foreground, server, and `DoseLog` consumers.
