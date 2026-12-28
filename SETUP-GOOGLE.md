# Google Sheets sign-in for self-hosted n8n

You do this once. It uses Google's **Personal mode**, which costs nothing, needs no public web pages,
and has no weekly expiry. Checked on 28 December 2026 with n8n 2.49.9.

An app in Personal mode works only for the Google account that creates it. If several people need to sign
in, see [If one account isn't enough](#if-one-account-isnt-enough).

## 1. Create the app in Personal mode

Open <https://console.cloud.google.com/auth/overview/personal> with the account that will own the
spreadsheet.

- **Select Project:** Create a new project. Google names it `personal-mode-app`.
- **Application type:** Web application.
- **Name:** `n8n`.
- **Authorized redirect URIs:** click **Add URI** and paste this, with no slash at the end:

  ```text
  http://localhost:5678/rest/oauth2-credential/callback
  ```

  Google accepts plain `http` only for localhost. If n8n runs somewhere else, use
  `https://<your-n8n-url>/rest/oauth2-credential/callback`, and set `WEBHOOK_URL` and
  `N8N_EDITOR_BASE_URL` to that address so n8n sends Google the same one.

Leave **Authorized JavaScript origins** empty, read and accept the user data policy, and click **Continue**.

Copy the **Client ID** and **Client secret** before you close the next window. Google doesn't show the
secret again. Keep both out of this repo.

## 2. Check the two APIs

In the same project, open **APIs & Services > Library** and make sure that these are enabled:

- **Google Sheets API**, which reads and writes the rows.
- **Google Drive API**, which n8n needs to list your spreadsheets.

## 3. Connect it in n8n

Open **Credentials > Add credential > Google Sheets OAuth2 API**.

1. Check that the **OAuth Redirect URL** n8n shows matches the one from step 1. If it doesn't, copy
   n8n's version into Google Cloud.
2. Paste the Client ID and Client secret.
3. Click **Sign in with Google** and pick the account that created the app. You won't see an
   "unverified app" warning.

Choose the credential in both Sheets nodes of the workflow.

### Optional: let n8n open only its own files

By default, n8n asks for access to all your spreadsheets. To narrow that, turn on **Custom Scopes** in the
credential and enter `https://www.googleapis.com/auth/drive.file`. n8n can then open only the files this app
created, so n8n has to create the spreadsheet too. One you made by hand won't open. The run
recorded in the README used this scope.

## When it doesn't work

| Symptom | Cause |
|---|---|
| `redirect_uri_mismatch` | The address in Google Cloud isn't exactly the one n8n shows. Copy n8n's instead of typing it. |
| `client_user_mismatch` | You signed in with a different Google account from the one that created the app. |
| `invalid_client` | The Client ID or secret has a space in it, or comes from another project. |
| The credential connects, but the node can't list the spreadsheet | The Google Drive API is off (step 2). |
| The credential connects, but the spreadsheet isn't found | You used `drive.file`, and another app or person made the spreadsheet. |
| It worked for a week, then stopped | The app is an External one still in Testing. See below. |
| The sheet opens, but rows don't appear | The tabs must be named `applications` and `failures`, and row 1 must match the sample CSVs. |

## If one account isn't enough

**Another account of your own:** repeat step 1 with that account. Each one gets its own app.

**Other people:** they need an **External** app.

- While the app is in **Testing**, only the test users you add can sign in, and each sign-in
  expires after 7 days.
- **Publish app** removes the 7-day limit. On 28 December 2026 the button stayed off until the app had its
  Branding page filled in, and Google's
  [help page](https://support.google.com/cloud/answer/15549049) requires a public home page, privacy policy and
  terms of service.
- An External app can't be switched to Personal mode, or the other way round. Create a new one instead.

**No sign-in at all:** a service account skips it. Create one in Google Cloud, download its JSON key, and
share the spreadsheet with the service account's email address. In n8n, choose **Service Account** on the
Google credential. It can only reach files shared with it.

## For the Make and Zapier comparison

All of this is needed because self-hosted n8n makes you the owner of the Google app. Zapier and Make have
their own, so there you only click to connect your account. Record the setup time as part of the comparison.
