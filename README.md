# Invoices

Create, send and track invoices and quotes. Available as a web app and as a desktop app for Windows and macOS that works offline and updates itself.

- **Web:** Next.js (static export) hosted on Vercel
- **Desktop:** Tauri 2, built and published by GitHub Actions to GitHub Releases, with built-in auto-update
- **Auth and database:** Supabase (email and password, plus magic link or code)
- **Email:** Resend, sent from a Supabase Edge Function so the API key never leaves the server
- **Offline:** data lives in a local database (IndexedDB) and syncs to Supabase in the background. Emails sent while offline wait in an outbox and go out when you reconnect.

## Features

- Invoices and quotes, numbered `2026-001` (quotes `Q2026-001`). Numbering restarts every January.
- Line items with quantity, unit, price, per-line discount and optional tax rates. Saved items (catalogue).
- Clients, several business profiles, and GBP plus other major currencies.
- PDF generation (Poppins font, your logo and accent colour), attached to emails.
- Manual payments (full or partial), "mark as paid", and void.
- Automatic payment reminders. The default schedule is 3 days before the due date, on the due date, then 7 and 14 days overdue. You can change the schedule, switch reminders off for everything, or switch them off per invoice.
- Recurring invoices that are either emailed automatically or created as drafts for you to review.
- Quote → invoice conversion, a dashboard, and CSV export.

---

## One-time setup

### 1. Supabase database

1. Open your project → **SQL Editor** → **New query**. Paste in all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
2. **Authentication → Users → Add user → Create new user.** Enter your email and a password, and tick *Auto confirm user*.
3. **Authentication → Sign In / Providers.** Turn **off** "Allow new users to sign up" (turn it back on if you ever open up sign-ups, see below). Make sure **Email** is enabled.
4. **Authentication → URL Configuration**
   - Site URL: your Vercel URL, e.g. `https://invoices-xyz.vercel.app`
   - Redirect URLs: add `https://invoices-xyz.vercel.app/**` and `http://localhost:3000/**`
5. **Authentication → Emails → SMTP Settings.** Turn on custom SMTP. Editing the email templates requires it, and Resend works for this too:
   - Sender email: `invoices@rossmackenzie.co.uk`. Sender name: whatever you'd like recipients to see.
   - Host `smtp.resend.com`, port `465`, username `resend`, password: a Resend API key. I'd create a separate key with *Sending access* only.

   Then go to **Emails → Templates → Magic Link** and add the one-time code to the template so you can sign in to the desktop app, where links can't open the app. For example:
   ```html
   <h2>Sign in to Invoices</h2>
   <p><a href="{{ .ConfirmationURL }}">Click here to sign in</a></p>
   <p>Or enter this code: <strong>{{ .Token }}</strong></p>
   ```

### 2. Supabase Edge Functions (email sending, reminders, recurring)

1. **Edge Functions → Secrets.** Add:
   - `RESEND_API_KEY`: your Resend API key
   - `CRON_SECRET`: any long random string, e.g. the output of `openssl rand -hex 32`
2. Deploy the functions. The easiest way is to let GitHub do it: add these **repository secrets** (GitHub → Settings → Secrets and variables → Actions → *Secrets*):
   - `SUPABASE_ACCESS_TOKEN`: create one at <https://supabase.com/dashboard/account/tokens>
   - `SUPABASE_PROJECT_REF`: the `xxxx` in `https://xxxx.supabase.co`

   Then go to **Actions → Deploy Supabase functions → Run workflow**. It also runs automatically whenever the functions change on `main`.

   (Or run this locally: `npx supabase functions deploy --project-ref xxxx`.)
3. Schedule the daily job. Open [`supabase/cron.sql`](supabase/cron.sql), replace `YOUR-PROJECT-REF` and `YOUR-CRON-SECRET`, and run it in the SQL Editor. It runs every day at 08:00 UTC.

Emails are sent from the address in **Settings → Business profile → Email**. The defaults are `invoices@rossmackenzie.co.uk`, with replies going to `ross@rossmackenzie.co.uk`. The from address must be on your Resend-verified domain.

### 3. Vercel (web app)

Import the repo in Vercel; it detects Next.js automatically. Add these environment variables:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://xxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API Keys → the **anon** / **publishable** key |
| `NEXT_PUBLIC_ALLOW_SIGNUPS` | `false` |

### 4. GitHub (desktop builds and auto-update)

GitHub → Settings → Secrets and variables → Actions:

- **Variables** tab: add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (same values as on Vercel). These get built into the desktop app.
- **Secrets** tab: add `TAURI_SIGNING_PRIVATE_KEY`. Its value is the full contents of the updater private key file. The key has no password, so `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` isn't needed.

The updater key proves that updates come from you. It is **not** a code-signing certificate and is free. Its public half is already in `src-tauri/tauri.conf.json`. **Keep the private key safe.** If you lose it, installed apps can't verify future updates. Fixing that means generating a new pair (`npx tauri signer generate -w invoices-updater.key`), putting the new public key in `tauri.conf.json`, and reinstalling the app once by hand.

---

## Releasing a desktop version

Go to **Actions → Release desktop app → Run workflow**. There's nothing to fill in.

The version number comes from the date (UK time) as `year.month.DDNN`, where `NN` counts the releases made that day. For example, the first release on 28 Nov 2026 is `2026.11.2801`, a second that day is `2026.11.2802`, and the next day's first is `2026.11.2901`. The number always goes up, which the auto-updater needs.

GitHub Actions builds `Invoices_<version>_x64-setup.exe` (Windows) and `Invoices_<version>_universal.dmg` (macOS, Apple Silicon and Intel), then publishes them as a GitHub Release. Installed apps check for updates when they start and every 6 hours. They show an **Update & restart** banner, and you can also check from **Settings → Desktop app**.

### Installing an unsigned app (first install only)

- **Windows:** SmartScreen may say "Windows protected your PC". Click **More info → Run anyway**.
- **macOS:** open the `.dmg` and drag *Invoices* into Applications. If macOS says the app "is damaged" or "can't be opened", run this once:
  ```bash
  xattr -cr /Applications/Invoices.app
  ```
  Alternatively, right-click the app → **Open** → **Open**.

Updates after that install silently.

---

## Local development

```bash
cp .env.example .env.local   # fill in your Supabase URL + anon key
npm install
npm run dev                  # web app on http://localhost:3000
npm run desktop              # desktop app (needs Rust: https://rustup.rs)
npm test                     # unit tests
```

## Turning on sign-ups later

1. Set `NEXT_PUBLIC_ALLOW_SIGNUPS=true` on Vercel and as a GitHub variable.
2. Turn on "Allow new users to sign up" in Supabase.

Every table uses row-level security, so each account only ever sees its own data. Invoice numbers are counted separately for each account.

## How it fits together

```
src/                       Next.js app (all client-side, exported as static files)
  lib/db.ts                Local IndexedDB (Dexie) – one database per signed-in user
  lib/sync.ts              Push dirty rows → Supabase, pull changes, process outbox
  lib/data.ts              Create/save helpers, payments, send
src-tauri/                 Desktop app shell (Tauri 2) + updater config
supabase/schema.sql        Tables, numbering trigger, last-write-wins trigger, RLS
supabase/cron.sql          Daily pg_cron job
supabase/functions/
  _shared/                 Code shared by the app and the functions (PDF, totals, email templates)
  send-document/           Emails an invoice/quote/reminder with the PDF attached
  daily/                   Creates recurring invoices + sends reminders
.github/workflows/         CI, desktop release, Supabase function deploy
```

Sync conflicts are resolved "last edit wins", based on when each edit was made. Invoice numbers are always assigned by the server. An invoice created offline therefore shows *Pending* until it syncs, which means two devices can never hand out the same number.
