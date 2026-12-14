# HORDEN backend (phase 1: cloud save, phase 2: leaderboards)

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

## Leaderboards (phase 2, D-653)

Design: `docs/design/17-backend-and-services.md` §15.

1. Apply `migrations/0002_leaderboards.sql` in the SQL editor, after 0001.
2. Set `VITE_BUILD_ID` to the git commit in the game's build environment (tapes carry it so a game update does not look like cheating).
3. Start the verifier on your own machine (Mac M4 or the GB10); it only makes outbound HTTPS calls:

   ```text
   cd backend/verifier
   cp verifier.env.example verifier.env      # add SUPABASE_SERVICE_ROLE_KEY; never commit this file
   export BUILD_ID=$(git rev-parse HEAD)      # the commit the live game was built from
   docker compose run --rm verifier node backend/verifier/worker.mjs --self-test   # no network, prints a verdict
   docker compose up -d --build
   docker compose logs -f
   ```

4. Order for a release: start the new worker first, then publish the game. Tapes recorded by an older game come back `stale`, not rejected.
5. Moderation (SQL editor): `select public.leaderboard_ban('<user uuid>', true);`. Queue health: `select status, count(*) from public.run_submissions group by 1;`.
6. SQL tests, on any Postgres you run: `PGHOST=... PGPORT=... PGUSER=postgres backend/test/run.sh` (applies a Supabase stub, 0001, 0002, then `leaderboards.test.sql`).

## Co-op lobbies (D-681)

1. Apply `migrations/0003_lobbies.sql` in the SQL editor, after 0002. It adds `lobbies` and `lobby_members` to the `supabase_realtime` publication.
2. Schedule the cleanup (Database > Extensions > enable `pg_cron`, then): `select cron.schedule('lobby-cleanup', '*/5 * * * *', 'select public.lobby_cleanup()');`
3. `backend/test/run.sh` also runs `lobbies.test.sql`.

## Friends (social layer, D-687)

Design: `docs/design/26-social-friends-party-chat.md`.

1. Apply `migrations/0004_friends.sql` in the SQL editor, after 0001 to 0003. It needs the leaderboard players table from 0002.
2. Realtime: the migration adds `friendships` to the `supabase_realtime` publication. Check Database > Replication shows it.
3. Optional: schedule `select public.social_cleanup()` with `pg_cron` every hour (it only trims the request log).
4. Players need a leaderboard name (Settings > Leaderboards) before Friends works.

## Party invites (D-688)

Apply `migrations/0005_lobby_invites.sql` after 0004. It adds `lobby_invites` to the Realtime publication (Database > Replication should list it). No new schedule: old invites are deleted by the next invite call.

## Lobby chat (D-689)

Apply `migrations/0006_lobby_chat.sql` after 0005. It adds `lobby_chat` to the Realtime publication (Database > Replication should list it). Reports land in `social_reports`: read them in the Table editor; no player can read them. Chat rows disappear with their lobby (`lobby_cleanup`, already scheduled from 0003).
