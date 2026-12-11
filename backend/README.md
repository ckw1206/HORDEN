# HORDEN backend (phase 1: cloud save)

Design: `docs/design/17-backend-and-services.md`. Decision: `D-651`.

## Supabase setup (once)

1. Dashboard > SQL editor > paste `migrations/0001_cloud_saves.sql` > Run. (Or `supabase db push` from a machine with the CLI.)
2. Authentication > Providers > Google: enable it, paste the Google client id and secret from below.
3. Authentication > URL configuration: set Site URL to `https://horden.kylelabs.site`; add `https://horden.kylelabs.site/**` and `http://localhost:5173/**` to the redirect allow-list.
4. Project Settings > API: copy the project URL and the `anon` public key into `.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) and into the host's build environment.

## Google OAuth client (once)

1. console.cloud.google.com > create or pick a project > APIs & Services > OAuth consent screen: user type External, app name HORDEN, support email, scopes `openid`, `email`, `profile` only. Add test users while it is in Testing; **publish** it before public release.
2. Credentials > Create credentials > OAuth client ID > Web application. Authorised JavaScript origins: `https://horden.kylelabs.site`, `http://localhost:5173`. Authorised redirect URI: `https://yzhclhblrmpwzeadjuwl.supabase.co/auth/v1/callback`.
3. Copy the client id and secret into Supabase (step 2 above). Never commit them.

## Secrets

Only the project URL and anon key go in the client. The database password and any service-role key never enter the repo, the bundle or chat.
