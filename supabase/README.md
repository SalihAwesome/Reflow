# Demo seed and box photo storage

Start local Supabase and apply the migrations. Set `REFLOW_DEMO_PASSWORD` in your shell, then load the seed once with the Postgres client. From the repo root in PowerShell, run:

```powershell
Get-Content -Raw supabase/seed/demo.sql | docker exec -i -e REFLOW_DEMO_PASSWORD supabase_db_Reflow psql -U postgres -d postgres
```

The demo pharmacist, caregiver, and Abu Khalid sign in as `pharmacist@reflow.test`, `caregiver@reflow.test`, and `patient@reflow.test` with the password you set. The seed marks the Auth identities and application records fake. Use a local demo stack with synthetic data.

Authenticated admins can call `reset_demo()`. It restores the seeded demo profiles, caregiver link, and clock state. It clears fake patient data and unused fake tags within that pharmacy. The Auth accounts and audit history persist across resets.

## Hosted demo accounts

Add an entry to [`seed/demo-accounts.json`](seed/demo-accounts.json) with a UUID, email, role, and display name. For a pharmacist, include the pharmacy ID and licence number. The demo pharmacy must already exist for the seeded pharmacist and patient records.

From the repo root, run `node tools/demo-accounts.mjs --dry-run` to preview changes, then run `node tools/demo-accounts.mjs` to apply them. The script reads `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `REFLOW_DEMO_PASSWORD` from the shell, with `web/.env.local` as a fallback. Set the same demo password in the web server environment to enable one-tap sign-in for the three shared accounts. Rerun the script to rotate the password or apply seed changes. It records a keyed password revision in Auth app metadata so repeated runs skip password writes.

## Box photos

U20 calls `deleteUnkeptPhotos(planVersionId)` from server code after approval succeeds. Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the server environment. Approval records the exact unkept object keys in the cleanup queue. If Storage fails, retry the helper with the same plan version ID. Use a new object key for each upload so a cleanup retry cannot delete a replacement photo.
