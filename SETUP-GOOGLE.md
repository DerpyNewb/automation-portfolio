# Google Sheets OAuth for self-hosted n8n

About 20 minutes. Do it once, in daylight, not as the last step of a build session.

> **Read this first.** Google expires refresh tokens after **7 days** while an OAuth
> app is in *Testing* status. Leave it in Testing and your workflow silently stops
> working every week for eight weeks — which would wreck Phase 2 and teach you
> nothing except that OAuth is annoying. **Step 6 fixes this. Don't skip it.**

---

## 1. Create a Google Cloud project

<https://console.cloud.google.com> → project dropdown (top left) → **New Project**.

Name it something you'll recognise in a year: `n8n-job-tracker`. Create, then make
sure it's the selected project before continuing — picking the wrong project is the
most common way to lose half an hour here.

## 2. Enable the two APIs

**APIs & Services → Library**, then enable both:

- **Google Sheets API** — reading and writing the rows
- **Google Drive API** — n8n needs it to find and list your spreadsheet

Enabling Sheets alone is the second most common failure. You need both.

## 3. Configure the OAuth consent screen

**APIs & Services → OAuth consent screen**.

- **User type: External.** Internal is only available on Google Workspace accounts,
  and a personal Gmail account can't use it. External is correct here.
- App name: `n8n job tracker`. User support email and developer contact: your own
  address. Everything else can stay blank.
- **Scopes:** skip this screen. n8n requests the scopes it needs at sign-in time.
- **Test users:** add your own Gmail address. Required while the app is in Testing.

## 4. Create the OAuth client

**APIs & Services → Credentials → Create Credentials → OAuth client ID**.

- Application type: **Web application**
- Name: `n8n`
- **Authorised redirect URIs → Add URI:**

  ```
  http://localhost:5678/rest/oauth2-credential/callback
  ```

  Exactly that, for n8n on localhost. No trailing slash. `http`, not `https` —
  Google allows plain http for localhost specifically.

  Running n8n somewhere other than localhost? The URI is
  `https://<your-n8n-url>/rest/oauth2-credential/callback`, it must be real HTTPS,
  and n8n needs `WEBHOOK_URL` and `N8N_EDITOR_BASE_URL` set to that host or it will
  hand Google the wrong callback.

Create it, then copy the **Client ID** and **Client secret**. You can reopen them
later, so don't panic if you close the dialog.

## 5. Connect it in n8n

In n8n: **Credentials → Add credential → Google Sheets OAuth2 API**.

- The dialog shows an **OAuth Redirect URL** at the top. Confirm it matches what you
  pasted in step 4 — if it doesn't, copy n8n's version into Google Cloud instead of
  trusting this document.
- Paste the Client ID and Client secret.
- Click **Sign in with Google**, pick your account.
- You'll get a **"Google hasn't verified this app"** warning. That's expected for a
  personal app. **Advanced → Go to n8n job tracker (unsafe)** → Allow.

Credential should now show as connected. Assign it to both Sheets nodes in the
workflow.

## 6. Publish the app — the step that stops it breaking weekly

Back in **OAuth consent screen**, find **Publishing status**.

If it says **Testing**, click **Publish app** and confirm. Status becomes
*In production*.

You do **not** need Google verification for this. Unverified production apps still
work — you'll keep seeing the "hasn't verified this app" screen on future sign-ins,
and there's a 100-user cap that's irrelevant for a tool with one user. What changes
is that refresh tokens stop expiring after 7 days.

If you already connected the credential while in Testing, disconnect and re-sign-in
after publishing so you get a non-expiring refresh token.

---

## When it doesn't work

| Symptom | Cause |
|---|---|
| `redirect_uri_mismatch` | The URI in Google Cloud doesn't byte-match n8n's. Copy n8n's, don't retype it. Trailing slashes and `http` vs `https` both count. |
| `access_blocked` / app not verified, no bypass | Your account isn't in **Test users** and the app is still in Testing. Add yourself, or publish. |
| Credential connects, node can't see the sheet | Google Drive API not enabled (step 2). |
| Worked for a week, now fails | Publishing status is still Testing. Step 6. |
| `invalid_client` | Client ID or secret pasted with whitespace, or from a different project. |
| Sheet found, rows don't appear | Not an auth problem — check tab names are exactly `applications` and `failures`, and that row 1 headers match the sample CSVs. |

---

## The alternative, if this becomes a fight

A **service account** skips the consent screen and the sign-in flow entirely:
create one under **Credentials → Create Credentials → Service account**, download
its JSON key, then share your spreadsheet with the service account's email address
the same way you'd share it with a colleague. In n8n, choose **Service Account**
authentication on the Google credential and paste the key.

No consent screen, no 7-day token expiry, no verification warning. The trade-off is
that it's a separate identity — it can only touch files explicitly shared with it,
which for one spreadsheet is arguably the better security posture anyway.

---

## Worth noting for the Phase 4 comparison

This whole document exists because self-hosted n8n makes *you* the OAuth app. In
Zapier and Make you click "Connect Google account" and it's done in fifteen seconds,
because the platform owns a verified OAuth app and absorbs all of the above.

That's a real trade-off, and it belongs in the comparison table as a row: the
free-and-unlimited platform charges you in setup friction instead of invoices. Time
this step and record the number.
