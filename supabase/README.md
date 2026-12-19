# Supabase Setup & Google OAuth Guide

## 1. Run the database migration
Open your Supabase project → **SQL Editor** → paste and run [`migrations/0001_initial_schema.sql`](./migrations/0001_initial_schema.sql), or push via the Supabase CLI:

```bash
supabase db push
```

## 2. Enable Google OAuth
1. In **Google Cloud Console** → **APIs & Services** → **Credentials**, create an **OAuth 2.0 Client ID** (Web application).
2. Add your Supabase callback URL to **Authorized redirect URIs**:
   ```
   https://<YOUR_PROJECT_REF>.supabase.co/auth/v1/callback
   ```
3. In **Supabase Dashboard** → **Authentication** → **Providers** → **Google**:
   - Enable Google sign-in.
   - Paste your Google **Client ID** and **Client Secret**.
4. In **Supabase Dashboard** → **Authentication** → **URL Configuration**:
   - Set **Site URL** to your production domain (or `http://localhost:3000` for local dev).
   - Add `http://localhost:3000` and your production URL to **Redirect URLs**.

## 3. Configure environment variables
Copy `.env.example` to `.env` and fill in your project credentials:

```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL="https://<YOUR_PROJECT_REF>.supabase.co"
VITE_SUPABASE_ANON_KEY="your-publishable-or-anon-key"
```

## 4. Deploy to Vercel
1. Import the repository in **Vercel** (Framework Preset: **Vite** — auto-detected via `vercel.json`).
2. Add the environment variables under **Project Settings → Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Deploy, then add your Vercel URL (`https://<your-app>.vercel.app` and any custom domain) to **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs** so Google OAuth redirects cleanly in production.
