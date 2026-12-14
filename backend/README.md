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
2. The released image carries its build id (the release commit's short sha) twice: as `VITE_BUILD_ID` in the bundle, which tapes carry so a game update does not look like cheating, and as the worker's `BUILD_ID`. The verifier runs that same image, so the two always match (D-697).
3. Start the verifier on your own machine (Mac M4 or the GB10); it only makes outbound HTTPS calls:

   ```text
   cd backend/verifier
   cp verifier.env.example verifier.env      # add SUPABASE_SERVICE_ROLE_KEY; never commit this file
   docker login ghcr.io                       # once, a token with read:packages
   docker compose run --rm verifier node backend/verifier/worker.mjs --self-test   # no network, prints a verdict
   docker compose up -d
   docker compose logs -f
   ```

   Set `HORDEN_IMAGE` in `backend/verifier/.env` only if the game's `compose.yml` pins one (for example `:edge`); both must run the same image.
4. On a release, `docker compose up -d` on the game's server and in `backend/verifier` each pull the new image. To do it with no manual step, give both machines the same cron line, so they switch within seconds of each other:

   ```text
   */5 * * * * cd /path/to/HORDEN && docker compose up -d --quiet-pull >/dev/null 2>&1                  # game server
   */5 * * * * cd /path/to/HORDEN/backend/verifier && docker compose up -d --quiet-pull >/dev/null 2>&1  # verifier machine
   ```

   `up -d` recreates a container only when its image changed. Tapes recorded by the game build before the switch come back `stale`, not rejected.
5. Moderation (SQL editor): `select public.leaderboard_ban('<user uuid>', true);`. Queue health: `select status, count(*) from public.run_submissions group by 1;`.
6. SQL tests, on any Postgres you run: `PGHOST=... PGPORT=... PGUSER=postgres backend/test/run.sh` (applies a Supabase stub and every migration, then `leaderboards.test.sql` and `lobbies.test.sql`).

## Co-op lobbies (D-681)

1. Apply `migrations/0003_lobbies.sql` in the SQL editor, after 0002. It adds `lobbies` and `lobby_members` to the `supabase_realtime` publication.
2. Schedule the cleanup (Database > Extensions > enable `pg_cron`, then): `select cron.schedule('lobby-cleanup', '*/5 * * * *', 'select public.lobby_cleanup()');`
3. `backend/test/run.sh` also runs `lobbies.test.sql`.

## Friends (social layer, D-687)

Design: `docs/design/26-social-friends-party-chat.md`.

1. Apply `migrations/0004_friends.sql` in the SQL editor, after 0001 to 0003. It needs the leaderboard players table from 0002.
2. Realtime: the migration adds `friendships` to the `supabase_realtime` publication. Check Database > Replication shows it.
3. Optional: schedule `select public.social_cleanup()` with `pg_cron` every hour (it only trims the request log).
4. Every signed-in player has a leaderboard name (D-692), so Friends works right after sign-in.

## Party invites (D-688)

Apply `migrations/0005_lobby_invites.sql` after 0004. It adds `lobby_invites` to the Realtime publication (Database > Replication should list it). No new schedule: old invites are deleted by the next invite call.

## Lobby chat (D-689)

Apply `migrations/0006_lobby_chat.sql` after 0005. It adds `lobby_chat` to the Realtime publication (Database > Replication should list it). Reports land in `social_reports`: read them in the Table editor; no player can read them. Chat rows disappear with their lobby (`lobby_cleanup`, already scheduled from 0003).
## Co-op relay (D-690): hide players' IP addresses

Co-op is **relay-only**. Every player connects to a TURN relay that you run (coturn) and never to another player, so nobody learns anyone else's IP address. The browser is told `iceTransportPolicy: "relay"`, host and reflexive candidates are dropped in both directions as a second guard, and if the relay or its credentials cannot be reached the lobby shows an error: it never falls back to a direct link.

How it fits together:

- `backend/relay/` is the coturn container (`docker-compose.yml`, `turnserver.conf`, `relay.env.example`).
- `backend/functions/turn-credentials/` is a Supabase Edge Function. A signed-in member of a **started** lobby calls it and gets credentials valid for 6 hours (coturn's TURN REST API: `username = "<expiry>:<user id>"`, `credential = base64(HMAC-SHA1(secret, username))`). The shared secret exists only in coturn's environment and in the function's secrets, never in the client.

What you must set up (once), on the VPS that already hosts HORDEN:

1. **Give the relay its own name.** Cloudflare cannot proxy the relay, so it answers on `relay.kylelabs.site`, a grey-cloud (DNS only) A record to the VPS (`deploy/README.md` §7). TLS for `turns:` is terminated by Nginx Proxy Manager, not by coturn: add a **Stream** from incoming TCP port `5349` to `127.0.0.1:3478` (TCP) with an SSL certificate for `relay.kylelabs.site`. NPM renews it, so coturn holds no certificate or key. Be aware that NPM writes a stream access log (`stream-<id>_access.log`) with the connecting client IPs: turn it off for this stream or keep it short-lived, and keep the privacy page's wording true (step 6).
2. **Firewall** (the provider's ingress rules and `firewalld`/`ufw`): allow `3478` UDP and TCP, `5349` TCP (NPM) and UDP `49160-49400`. Leave 80/443 to the web server. **Then add the host rule that confines coturn** (below) before the first `docker compose --profile relay up`.
3. **Secrets and variables.** `openssl rand -hex 32` makes `TURN_SECRET`. Add to the `.env` next to `compose.yml` (see `backend/relay/relay.env.example`): `TURN_SECRET`, `TURN_EXTERNAL_IP` (the VPS public IPv4), `TURN_RELAY_IP` (its private address, e.g. `10.0.0.170` on OCI) and optionally `TURN_REALM`. Start it next to the game: `docker compose --profile relay up -d`. The `coturn` service in `compose.yml` uses host networking like the game; the `horden` service is unaffected.
4. **Deploy the function** with the same secret and the URLs the browsers use. The Supabase CLI deploys only from `supabase/functions/<name>/` under the folder it runs in, and this repo keeps the function in `backend/functions/`, so copy it into a temporary `supabase` folder at the repo root, deploy, and delete the copy (it is not tracked). From the repo root:

   ```text
   mkdir -p supabase/functions && cp -r backend/functions/turn-credentials supabase/functions/
   supabase functions deploy turn-credentials --project-ref yzhclhblrmpwzeadjuwl --no-verify-jwt --use-api
   rm -rf supabase
   ```

   In Windows PowerShell, the copy and the clean-up are:

   ```text
   New-Item -ItemType Directory -Force supabase\functions | Out-Null
   Copy-Item -Recurse -Force backend\functions\turn-credentials supabase\functions\
   Remove-Item -Recurse -Force supabase
   ```

   Then set the secrets:

   ```text
   supabase secrets set --project-ref yzhclhblrmpwzeadjuwl TURN_SECRET=<the same value> \
     TURN_URLS='turn:relay.kylelabs.site:3478?transport=udp,turns:relay.kylelabs.site:5349?transport=tcp'
   ```

   No client environment variable is needed: the browser gets the URLs and credentials from the function. Keep the platform's JWT check off (`--no-verify-jwt`, or Edge Functions > turn-credentials > Details > Enforce JWT verification off): it only reads legacy tokens, so on the newer signing keys it refuses every player before the function runs ([Supabase: Edge Function 401](https://supabase.com/docs/guides/troubleshooting/edge-function-401-error-response)). The function checks the player's token against Supabase Auth itself.
5. **Check it:** in two browsers sign in, make a lobby, start it. Open `chrome://webrtc-internals` and confirm the selected candidate pair is `relay`. Edge Functions > turn-credentials > Logs shows 200s; a 503 means the secrets are not set, a 403 means the caller was not in a started lobby. The lobby window shows an error code for each case ("Error codes" below).
6. **Privacy page** already says IP addresses are hidden behind the relay. coturn keeps no log of connecting addresses (`no-stdout-log`, `log-file=/dev/null`), but the NPM stream in front of it can (step 1): disable that log, or change the sentence. If the VPS firewall is a cloud firewall, remember it is separate from `ufw`.

Hardening (already in `compose.yml` and `backend/relay/turnserver.conf`; check it stays that way):

- **Cannot reach the VPS's other services.** coturn refuses to relay to loopback, all RFC 1918 and link-local ranges (10/8, 172.16/12 which covers the Docker bridge 172.17.0.0/16 and compose networks, 192.168/16, 169.254/16, 100.64/10), multicast and IPv6 loopback, unique-local and link-local. So a player cannot use the relay to probe the game, the verifier or any container. The single exception is `TURN_RELAY_IP`, the server's own private address (`--allowed-peer-ip`): two players' relay allocations live there and must reach each other. That makes the server's own UDP ports reachable from a relay peer, so **the host firewall is what protects them**: a permanent `firewalld` direct rule lets only uid 65534 (coturn's user, shared with the container under host networking) open new UDP flows to that address on `49160-49400` and rejects every other new UDP flow from it (replace `10.0.0.170` with your `TURN_RELAY_IP`):

  ```text
  firewall-cmd --permanent --direct --add-rule ipv4 filter OUTPUT 0 -m owner --uid-owner 65534 -d 10.0.0.170 -p udp --dport 49160:49400 -j ACCEPT
  firewall-cmd --permanent --direct --add-rule ipv4 filter OUTPUT 1 -m owner --uid-owner 65534 -d 10.0.0.170 -p udp -j REJECT
  firewall-cmd --reload
  ```

  A rebuilt server needs this rule before coturn starts. If you change Docker's `default-address-pools` to a range outside those, add it to `denied-peer-ip`.
- **Not root.** The container runs as `nobody` (65534), with all Linux capabilities dropped except `NET_BIND_SERVICE` (coturn does not start without it), `no-new-privileges`, a read-only filesystem, a process cap and 512 MB / 1 CPU. All its ports are above 1024.
- **Pinned, current image.** `coturn/coturn:4.9.0` by digest. Update by changing both the tag and the digest (`docker buildx imagetools inspect coturn/coturn:<tag>`); check coturn's security advisories now and then.
- **Quotas and caps.** `user-quota=12` allocations per credential, `total-quota=200` overall, `max-bps=262144` (256 kB/s) per allocation, `bps-capacity=20000000` for the whole relay, no TCP relaying, no CLI, the relay port range limited to 49160-49400.
- **Credentials.** 6-hour HMAC credentials, issued only to members of a started lobby; the secret is in `.env` (keep it `chmod 600`, never in git) and the Supabase function secrets only.
- **Firewall.** Open only the ports in step 2. Do not open 5766 (the coturn CLI is off) or any range wider than 49160-49400.

Tuning: the quotas and bitrate caps in `turnserver.conf` are generous for lockstep input (a few kB/s per player). To rotate the secret, change it in both places; credentials already issued stop working at their expiry (at most 6 hours).

## Error codes

When an online feature cannot reach its server, the window shows only "無法連上伺服器" (Could not reach the server) and a code; the reason goes to the browser's dev console. A code is `AREA-NN`, and `01` is always "the server did not answer". Codes are permanent: a retired one is never reused. The list lives in `src/ui/settings/error-codes.ts`.

| Code | Where | What happened | What to check |
|---|---|---|---|
| `LBY-01` | Party lobby | A lobby call (create, join, ready, start) got no answer. | The player's connection; the Supabase project is up. |
| `RLY-01` | Party lobby, after Start | The relay credentials call got no answer (network, CORS, or an unexpected status). | Edge Functions > turn-credentials > Logs; the browser's Network tab for the `turn-credentials` request. |
| `RLY-02` | Party lobby, after Start | The credentials call was refused as not signed in (401). | With no function log line, the platform's JWT check refused the token: deploy with `--no-verify-jwt` ("Co-op relay" step 4). With a log line, the player's session expired: sign in again. |
| `RLY-03` | Party lobby, after Start | The player is not a member of a started lobby (403). | The lobby was closed or the player was removed before Start finished. |
| `RLY-04` | Party lobby, after Start | The credentials function does not exist (404). | Deploy `turn-credentials` ("Co-op relay" step 4). |
| `RLY-05` | Party lobby, after Start | The relay is not configured (503): `TURN_SECRET` or `TURN_URLS` is missing, or the secret is under 16 characters. | `supabase secrets list`; set both secrets. |
| `RLY-06` | Party lobby, connecting | Credentials arrived, but a player could not connect through the relay. | DNS for the relay name, the firewall ports (3478 UDP/TCP, 5349 TCP, 49160-49400 UDP), the NPM stream and its certificate, that `TURN_SECRET` matches coturn's, and that coturn is running (`docker compose --profile relay ps`). |
| `FRD-01` | Friends | A friends call got no answer. | The player's connection; migrations 0004 and 0005 are applied. |
| `CHT-01` | Chat | A chat call got no answer. | The player's connection; migration 0006 is applied. |

## Friend code changes

1. Apply `migrations/0009_friend_code_first_change.sql` in the SQL editor, after 0008. A player's first friend code change is no longer refused as "too many tries"; the once-a-day limit counts from the last change. Every existing player gets one free change when it is applied.

## Automatic leaderboard join (D-692)

1. Apply `migrations/0007_leaderboard_autojoin.sql` in the SQL editor, after 0006. It adds `leaderboard_join()` (every signed-in player gets a profile under a default name) and drops `leaderboard_my_profile()` and `leaderboard_leave()`. A game built from this change needs it: without it, sign-in leaves the Leaderboards block without a name.

## Play history (12-save.md §17)

1. Apply `migrations/0008_run_history.sql` in the SQL editor, after 0007. It lets `saves` hold the `history` record and re-creates `save_put` with `history` allowed; nothing else changes. Until it is applied, a signed-in player's history stays on the device and its uploads are refused.
2. `backend/test/run.sh` also runs `saves.test.sql`.
