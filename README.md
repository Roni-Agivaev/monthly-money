# Monthly Money

Turns the card company's monthly Excel export into spending insights. Phone-first web app, data synced through Supabase.

## One-time setup

1. **Supabase**
   - Create a free project at supabase.com.
   - SQL Editor → paste `supabase/schema.sql` → Run.
   - Authentication → URL Configuration: Site URL = your GitHub Pages URL (`https://<user>.github.io/<repo>/`); Redirect URLs = that URL with `**` appended, plus `http://localhost:5173/**`.
   - Authentication → Emails → **Magic Link** template: add the code to the email, so you can sign in with it as well as with the link. Suggested body:
     ```html
     <h2>Sign in to Monthly Money</h2>
     <p>Your code: <strong>{{ .Token }}</strong></p>
     <p>Or <a href="{{ .ConfirmationURL }}">open this link</a> on the same device.</p>
     ```
   - After your first sign-in: Authentication → Sign In / Providers → turn **off** "Allow new users to sign up", so nobody else can create an account.
2. **Local**
   - `npm install`
   - Copy `.env.example` to `.env.local`, fill in the Project URL and anon/publishable key (Project Settings → API).
   - `npm run dev` → http://localhost:5173
3. **GitHub**
   - Create a repo and push this folder (`git remote add origin …`, `git push -u origin main`).
   - Settings → Secrets and variables → Actions → add `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
   - Settings → Pages → Source: **GitHub Actions**.
   - Every push to `main` deploys. The "Keep Supabase awake" workflow runs twice a week.
4. **Phone**
   - Open the Pages URL → Share / menu → **Add to Home Screen**.
   - In the home-screen app, sign in with the **6-digit code** from the email, not the link: on iPhone the link opens in Safari, which keeps its own storage, so the installed app would never see that sign-in.

## Each month

Download the export from the card company → open the app → **+ Add export** → check the preview → **Save**.

## Development

- `npm test` — unit tests
- `npm run build` — type-check and build
- `npm run icons` — regenerate app icons from `public/favicon.svg`
