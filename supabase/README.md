# Database setup, demo data and box photos

The demo is fictional. Visitors share its accounts and change its data, so the database restores it every night at 03:00 in Doha.

| Account | What a visitor sees |
|---|---|
| `patient@reflow.test`, Abu Khalid | An active plan with five medicines and one missed dose |
| `caregiver@reflow.test` | Abu Khalid's doses and alert |
| `pharmacist@reflow.test` | Umm Yousef's case waiting for review, and the monitoring board |
| `review@reflow.test`, Umm Yousef | The case that waits for the pharmacist. No button signs in to it. |

[`seed/demo-accounts.json`](seed/demo-accounts.json) lists the accounts. [`seed/demo.json`](seed/demo.json) holds every row they own.

## Set up accounts

Patients and caregivers create their own account on `/sign-up`. Pharmacists send a request there, and an administrator approves it on `/console/access`.

### Create the first administrator

No screen creates an administrator.

1. Create a caregiver account on `/sign-up` with the address that the administrator will use.
2. Run this in the SQL editor of the Supabase project:

   ```sql
   update public.app_users set role = 'admin'
   where id = (select id from auth.users where email = '<address>');
   ```

3. Sign in with that address. `/console/access` opens.

### Set the pharmacy phone

Enter the number under "Pharmacies" on `/console/access`. Until you do, patients see no "Call the pharmacy" button.

### Turn on password reset

"Forgot your password?" does not appear on `/sign-in` until you finish these steps.

1. Connect an email provider in the Supabase project under Authentication. The built-in sender is only for tests.
2. Add `<origin>/reset-password` and `<origin>/ar/reset-password` to the allowed redirect URLs.
3. Set `REFLOW_PASSWORD_RESET_ORIGIN` in the web server environment to the public address of the app, for example `https://reflow.example`.

### Turn on Google sign-in

"Continue with Google" does not appear on `/sign-in` and `/sign-up` until you finish these steps.

1. In Google Cloud, create a web client ID. Add the callback address that Supabase shows for the Google provider.
2. In the Supabase project, turn on the Google provider under Authentication with that client ID and its secret.
3. Add `<origin>/api/auth/google/callback` to the allowed redirect URLs.
4. Set `REFLOW_GOOGLE_CLIENT_ID` in the web server environment to the same client ID.

## Load the demo

1. Apply the migrations.
2. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `REFLOW_DEMO_PASSWORD` in your shell. The script reads `web/.env.local` for any that you leave out, so check which database that file names.
3. Run `node tools/load-demo.mjs --dry-run` from the repo root, then run it again without `--dry-run`.

The script creates or updates the sign-ins. It then deletes everything that the demo accounts own and writes the saved rows. It does not change the data of people who signed up at the demo pharmacy, but the shared caregiver account stops following them. Run it again to change the password. Set the same password in the web server environment, or "Try the demo" does not appear.

## Reset the demo

The `reflow-demo-reset` cron job runs `reflow_private.restore_demo()` every night. An admin can run the same reset at any time with "Reset demo" on `/console/demo`. Account IDs, open sessions, and the audit log stay. Saved times move by whole days, so the case and the alert always look recent.

A new table that holds patient rows and blocks their deletion must be in `reflow_private.demo_rows()`. `demo_reset_test.sql` fails until you add it.

## Change the demo

`web/scripts/demo/story.ts` walks the two patients through the app's own server code, so the saved plans always pass the app's checks. Use a local Supabase.

1. Edit the story.
2. Set the local `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `REFLOW_DEMO_PASSWORD`.
3. Run `npm run demo:build` in `web/`. It replaces `seed/demo.json`.
4. Load the demo again.

## Box photos

U20 calls `deleteUnkeptPhotos(planVersionId)` from server code after approval succeeds. Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the server environment. Approval records the exact unkept object keys in the cleanup queue. If Storage fails, retry the helper with the same plan version ID. Use a new object key for each upload so a cleanup retry cannot delete a replacement photo.
