# Accounts

Every role signs in on one page. Patients and caregivers create an account and use it at once. A pharmacist sends a request, and an administrator approves it. Each person can change their name and password, and patients and caregivers can delete their account.

## Sub-features

- `account-sign-in` opens the right page for each role.
- `account-sign-up` creates a patient or caregiver account.
- `account-request` sends a pharmacist's request and refuses the sign-in until it is approved.
- `account-approve` lets an administrator approve or reject a request.
- `account-phone` sets the number behind "Call the pharmacy".
- `account-settings` changes the name and the password.
- `account-delete` deletes the account and everything it owns.
- `account-reset` sets a new password from a link.

## How to get to it (user POV)

- Choose "Sign in" in the header of the start page, or open `/sign-in`.
- Open a protected page signed out. It goes to `/sign-in` and comes back after the sign-in.
- Choose "Get started", "Create a caregiver account", or "Request access" on the start page.
- Choose "Account settings" on `/profile` or `/caregiver`, or "Account" in the console menu.
- As an administrator, sign in. `/console/access` opens.

## Driving it with the Playwright MCP

Preconditions:

- Signed out, at 412 by 915 for patients and caregivers and 1440 by 900 for the console.
- No account uses the addresses below. `restore_demo()` does not delete sign-ups. `down` does.

- **Sign up as a caregiver.** Open `/sign-up?as=caregiver`. "A caregiver" is chosen. Fill "Name" with `Verify Admin`, "Email" with `verify-admin@example.test`, and "Password" (with `{ exact: true }`) with `verify-password`. Click "Create an account". `/caregiver` opens.
- **Create a local administrator.** No screen does this. Run `verify.mjs sql "update public.app_users set role = 'admin' where display_name = 'Verify Admin'"`, then click "Sign out".
- **Ask for pharmacist access.** Open `/sign-up?as=pharmacist`. Fill "Name" with `Verify Pharmacist`, "Pharmacy where you work" with `Verify Pharmacy`, "Licence number" with `V-1`, "Email" with `verify-pharmacist@example.test`, and "Password". Click "Send request". "Your request is sent" appears.
- **Try to sign in too early.** Sign in as that pharmacist on `/sign-in`. The alert reads "An administrator still has to approve your request." `select count(*) from public.app_users where display_name = 'Verify Pharmacist'` is 0.
- **Approve the request.** Sign in as the administrator. On `/console/access`, the request shows the name, email, pharmacy, and licence number. Choose "Reflow Demo Pharmacy" in "Approve for this pharmacy" and click "Approve". "No requests are waiting." appears, and `app_users` has the pharmacist.
- **Sign in as the pharmacist.** Click "Sign out" and sign in again as the pharmacist. `/console` opens.
- **Change the name.** Open `/account`. Fill "Your name" and click "Save". "Your name is saved." appears and stays true after a reload.
- **Change the password.** The page has two fields named "Current password" for patients and caregivers, so use `.first()`. Fill it and "New password", then click the button "Change password". "Your password is changed." appears. Sign out. The old password is refused, and the new one works.
- **Delete an account.** Sign in as a caregiver or patient that you created. Open `/account`, click the summary "Delete account", fill the last "Current password", tick the box, and click "Delete my account". `/sign-in` reads "Your account and its records are deleted." The login is gone from `auth.users`.

## Gotchas

- The demo accounts are shared, so `/account` shows them no forms.
- Pharmacists and administrators cannot delete their own account. The page tells them to ask an administrator.
- "Reject" opens a confirmation. The button that deletes the request reads "Delete the request".
- "Forgot your password?" appears only when the server has `REFLOW_PASSWORD_RESET_ORIGIN`. The link in the mail opens `/reset-password` with a token in the URL hash, and it works once.
- A pharmacist who waits for approval can set a new password from a reset link. The sign-in still says that an administrator has to approve the request.
- Supabase limits sign-in attempts. After many wrong passwords the page reads "Too many attempts."
