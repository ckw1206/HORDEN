# 17 — Backend and services (post-MVP, not built)

**Status:** No backend exists yet. §1 to §3 are the original stub (seams the client keeps open). §4 to §13 are a **design amendment, accepted by the owner 2026-12-11 (`DECISIONS.md` D-664)**: Google sign-in and cloud save first. Phase 1 may be implemented as designed. **§15 to §22 amend it for phase 2, server-verified leaderboards (`DECISIONS.md` D-653)**; phases 3 and 4 still need their own amendment.
**Owner:** the repo owner. Owns no layer, module, type or rule.
**Depends on:** `01-core-rules.md` (rule IDs cited, never restated), `10-modules.md` §11 (`SaveBoundary`), `12-save.md`, `19-client-security.md`, `docs/horden_spec_and_development_plan_init.md` §20 (MVP ceiling).

## 1. Position

HORDEN is a static client. There is no server, no account, no network call from the game, no hosting decision and no telemetry. The sim runs in the player's tab. The only persistence is local IndexedDB, written by `services/save` as the single writer (`R-18.8`). Anything that needs a server is outside the MVP (init brief §20) and must not be built early (`AGENTS.md` §5).

## 2. Seams the client keeps open

These are properties of the existing client that would let a backend be added later without rewriting the sim. Each was checked against the repo; none is a backend feature.

| Seam                           | What exists                                                                                                                                                                           | Where                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Versioned save envelope        | The save is a versioned envelope (`saveVersion`, per-domain versions, an integrity field) with a migration chain; the format is defined in `12-save.md` §4 and §6.                    | `src/services/save/envelope.ts`, `12-save.md`                |
| Single save boundary           | `SaveService` (`services/save`) is the single writer; `SaveBoundary` covers load/save/settle, and purchase, settings and character reads are concrete `SaveService` methods. A remote implementation would replace `SaveService`; today it is local only. | `src/services/save/save-service.ts`                          |
| Content version tag            | The content registry exposes a `contentVersion` fingerprint, folded into the replay hash seed (`R-16.8`).                                                                             | `src/content/registry/registry.ts`                           |
| Seeded deterministic sim       | Fixed timestep, seeded RNG streams, no wall clock in sim (`R-16.1`, `R-16.3`), and a replay state hash (`R-16.5`). The same seed and input sequence produce the same hash (`R-14.8`). | `src/core/rng/`, `tests/determinism/`                        |
| Replay tape                    | A recorded input sequence can be replayed headlessly and its hash compared; a golden tape is committed.                                                                               | `tests/harness/tape.ts`, `tests/fixtures/replays/golden.bin` |
| `RunResult` as a frozen record | A run's only output into durable storage is a `RunResult` computed once at run end and frozen (`R-14.10`). A server could accept or verify the same record.                           | `src/sim/progression/run-result.ts`                          |
| Branded identifiers            | Content and entity ids are nominal types (`EntityHandle`, `*DefId`); entity handles are stable under recycling (`R-16.7`).                                                            | `src/core/ids/index.ts`                                      |
| Layer boundary                 | `sim` imports nothing from `render`, `ui` or `app`, so it can run outside a browser tab (`AGENTS.md` §3).                                                                             | `pnpm run depcruise`                                         |

The save envelope's integrity field is a corruption check, not authentication; see `19-client-security.md`. Nothing in the client is authoritative against a determined player.

## 3. Post-MVP (not designed, not scheduled)

- Accounts and cloud save (`12-save.md` §12.3).
- Leaderboards and server-side run verification by replay.
- Multiplayer or co-op (§2 records the seams that keep this possible; nothing here designs it).
- Telemetry and analytics.

If any of these is started, it begins with a design amendment and an owner decision. The owner has approved a backend (2026-12-11), in this order: (1) Google sign-in plus cloud save, (2) server-verified leaderboards by seed replay, (3) telemetry, (4) co-op. §4 onward designs phase 1 in full and sketches phase 2; phases 3 and 4 get a paragraph each and need their own amendment.

---

## 4. Goals and non-goals (phase 1)

**Goals.** A player can sign in with Google, and their profile, settings and character records follow them between devices. Signing in is optional; the game stays fully playable offline and as a guest. A lost browser profile no longer loses progress.

**Non-goals.** No leaderboards, telemetry or multiplayer in phase 1. No other sign-in providers. No server-side game logic. No change to the sim, to `RunResult`, or to the local save format. Cloud save is **not anti-cheat**: a signed-in player can still edit their local save, and the server stores what the client sends (`19-client-security.md` §6). Phase 2 is where trust begins.

## 5. Hosting options

Owner assets: Docker, a self-hosted Mac M4 (arm64 CI runner), the domain `kylelabs.site`. The game is a static bundle; the backend needs auth, a small relational store, and later one verifier job.

| Option | What it is | Cost (approximate; **from memory, verify before committing**) | Ops burden | Fit |
| --- | --- | --- | --- | --- |
| **A. Hosted Supabase** | Managed Postgres, Google OAuth built in, row-level security (RLS), Edge Functions | Free tier covers a hobby game (about 50k monthly active users, 500 MB DB; projects pause after a week of inactivity). Pro about $25 a month removes the pause and adds backups | Lowest. Nothing to patch or keep online | Best: auth and RLS are the whole phase 1 |
| B. Firebase (Auth + Firestore) | Managed auth and document store | Free Spark tier, then pay-as-you-go | Low | Good auth, but a document store and per-read billing suit a versioned JSON blob less well; verifier work needs Cloud Functions (paid plan) |
| C. Own server on the Mac M4 | Docker Compose: Postgres plus a small API (or self-hosted Supabase), Cloudflare Tunnel to `api.kylelabs.site` | $0 plus the Mac's power. Domain exists | Highest. Uptime depends on one home machine, one home connection and manual backups; OAuth and TLS are yours to maintain | Good for phase 2's replay verifier (a Node job running the headless sim), poor as the only auth and save host |
| D. Cloudflare Workers + D1 + own OAuth | Edge functions and SQLite | Free tier generous | Medium: you write the OAuth flow and session handling | Cheap, but hand-rolled auth is the risk to avoid |

**Recommendation: A for phase 1, with C reserved for the phase 2 verifier.** Hosted Supabase gives Google OAuth, RLS and backups with no server to babysit. Supabase is open source and Postgres-based, so leaving it for a self-hosted copy on the Mac later (option C) is a migration of data and config, not a rewrite. Expected cost for phase 1: **$0, rising to about $25 a month** if the project must not pause or needs backups. Put the game at `horden.kylelabs.site` and, if the owner wants branded OAuth screens, use a Supabase custom domain (a paid add-on) or accept the `*.supabase.co` host.

The client talks to the backend through one narrow interface (§8), so the provider choice stays swappable.

## 6. Authentication flow (Google OAuth)

1. Sign-in is a button in the camp/settings screen. The game never blocks on it.
2. The client starts Google OAuth through the provider's JS client with the **PKCE authorization-code flow**. A full-page redirect to Google and back to `horden.kylelabs.site` is simplest and avoids popup blockers; the redirect returns to the same route with a code that the client exchanges for a session.
3. The session (short-lived access token plus refresh token) is kept by the provider client in `localStorage`. This is the one place the game holds a credential. It is never logged, never sent anywhere except the backend host, and never put in the save envelope.
4. The user's identity is the provider's user id (a UUID mapped to the Google `sub`). Email and display name are stored by the auth provider only; the game stores neither.
5. Sign-out clears the session and **leaves local progress untouched**. Switching accounts on a device that holds another account's local data triggers the first-link flow in §9.5.

Google Cloud Console needs an OAuth client (consent screen, authorised redirect URI of the auth provider, scopes `openid email profile` only). Publishing the consent screen out of "testing" mode is required before anyone but listed test users can sign in. This is an owner action.

## 7. Data model

The server stores **opaque envelopes**, exactly the shape `12-save.md` §4 defines, one row per local record. It never interprets the payload in phase 1, which keeps the server unaware of save format changes (the client migrates, §9.6).

```sql
-- one row per (user, store, key). key is '' for profile, settings and history, the character id for characters.
create table saves (
  user_id     uuid not null references auth.users on delete cascade,
  store       text not null check (store in ('profile','settings','characters','history')),
  key         text not null default '',
  envelope    jsonb not null,            -- the SaveEnvelope, verbatim
  rev         bigint not null default 1, -- server revision, +1 per accepted write
  device_id   text not null,             -- random id per browser profile, for diagnostics
  updated_at  timestamptz not null default now(),
  primary key (user_id, store, key),
  check (octet_length(envelope::text) <= 262144)   -- 256 KB cap per record
);
alter table saves enable row level security;
create policy own_rows on saves for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
```

- **Writes go through one RPC**, `save_put(store, key, envelope, base_rev, device_id)`, which does the compare-and-set in §9.3 server-side and returns the new `rev` or a conflict result containing the current row. Direct table writes are denied by RLS policy so the CAS cannot be bypassed.
- Backups: the local store already rotates a backup (`12-save.md` §9). The server keeps only the latest row; the provider's database backups (Pro tier) are the disaster net. A `saves_history` table is **not** added in phase 1.
- `characters` records are separate rows so a conflict on one character never touches another.
- Phase 2 adds `runs` and `leaderboard_entries` tables; nothing in `saves` changes (§11).

## 8. Where it plugs into the client

- A new module `src/services/cloud/` (auth session, the HTTP client, the sync queue). It may import `services/save` types and nothing from `sim`, `render` or `ui`. The `depcruise` rules get one new row for it. UI reaches it through a thin store the way it reaches `SaveService` today.
- **`SaveService` stays the single local writer (R-18.8).** The cloud module never writes IndexedDB. It reads envelopes through `SaveService` and applies a downloaded envelope through one new method, `SaveService.applyRemote(store, key, envelope)`, which runs the **same load pipeline as a local read**: structural parse, integrity check, migration chain, domain validation and repair (`12-save.md` §7), and refuses what fails. A cloud envelope is untrusted input like any save file (`19-client-security.md` §5, prototype pollution rules apply).
- **Upload triggers** are the existing write events, not new ones: after T1 (settle), T5 (rank), T6 (convert) and camp purchases commit locally, the cloud module is told "record X changed" and enqueues an upload. Settings uploads are debounced like the local ones. Nothing is uploaded per tick.
- **The sim, `RunResult` and tape code are untouched.**
- `19-client-security.md` §3 ("no secrets in the client") still holds: the Supabase URL and anon key are public by design and protected by RLS; no service-role key ever ships. §9's CSP rows gain `connect-src 'self' https://<project>.supabase.co`, `form-action` stays `'none'` (OAuth is a navigation, not a form post), and the redirect target is allow-listed in the provider.

## 9. Sync and conflict handling

### 9.1 Principle

**Local is authoritative while playing; the cloud is a replica that reconciles at safe points.** The game never waits for the network and never changes state mid-run because a download arrived.

### 9.2 Safe points

Pull and reconcile only at boot (after the local load, non-blocking, 3 second timeout) and when the camp screen is shown. Never during a run, never during results settlement. A download that arrives mid-run is held and applied at the next camp screen.

### 9.3 Compare-and-set

The client remembers, per record, the `baseRev` it last synced and a hash of that synced envelope payload. On upload it sends `baseRev`. The server accepts only if its `rev` equals `baseRev` (or the row is absent and `baseRev` is 0). Otherwise it returns the current row and the client resolves.

### 9.4 Resolution by record

For each record, compare the local state with `baseRev`'s snapshot and the cloud's current row:

| Local changed since base | Cloud changed since base | Outcome |
| --- | --- | --- |
| no | no | nothing |
| yes | no | upload (CAS succeeds) |
| no | yes | `applyRemote` the cloud envelope |
| yes | yes | **diverged**: resolve below |

**Diverged resolution (recommended policy).**
- `profile`: not auto-merged. Currencies, purchases and `lastSettledRunId` are not mergeable without double counting or loss, and R-15.4's idempotency key (`lastSettledRunId`) is per local history. The player sees one prompt with both summaries (Essence, unlocks count, runs settled, last played) and picks **Keep this device** or **Keep cloud**. The loser is written to the local backup store first, so the choice can be undone from a recovery screen.
- `characters/<id>`: same prompt rule per character, but the default highlight is the record with the higher rank tier, since the rank is monotonic (`12-save.md` §5.5).
- `history` (`12-save.md` §17, D-693): **merged, silently.** The play history is a list of finished runs and holds nothing earned, so the client merges the two lists (union by id, local copy wins a shared id, capped), stores the merge and uploads it on the cloud's revision. `backend/migrations/0008_run_history.sql` adds the store to the table check and to `save_put`.
- `settings`: **last writer wins, silently.** Settings are low value and there is no safe merge to prompt about. (Open: whether settings sync at all, §13.)
- Never auto-delete: keeping the cloud copy writes the replaced local copy into the local backup slot first. Keeping this device overwrites the cloud copy (the server holds one row per record), and the dialog says so.

An option the owner may prefer later is a field-wise profile merge (union of unlocks, max of stats and rank, take the higher `lastSettledRunId` side's currency). It is **not recommended for phase 1**: it can mint Essence, and the exact merge needs its own tests and a `12-save.md` rule.

### 9.5 First link

On first sign-in on a device:
- Local has progress, cloud empty: upload everything. No prompt.
- Local is a fresh install, cloud has progress: `applyRemote` everything. No prompt. Under §9.8 every account new on a browser whose cloud has progress is this case.
- Both have progress: the diverged prompt above, once per record.
- A guest session's unconverted data follows `12-save.md`'s guest rule (T6) unchanged: cloud save only ever uploads what the local profile holds.

### 9.6 Versions

The server does not migrate. An envelope carries `saveVersion`. A client that downloads a **newer** `saveVersion` than it understands treats it as F4 (`12-save.md` §7.3) and refuses it with the existing "newer version" notice; it does not upload over it. A client uploading an **older** `saveVersion` than the row holds is rejected by the RPC. A newer client migrates a downloaded older record locally, as it does for any old local save, then uploads the migrated record normally.

### 9.7 Offline

Everything works offline. Failed uploads stay queued in memory and are rebuilt from the local state next boot (a persistent queue is unnecessary because the local store is the source of truth: the sync state is just "which records differ from `baseRev`"). Retry with backoff, capped, paused while a run is active. Signed-in-but-offline shows a small "not synced" indicator and nothing more.

### 9.8 One local save per account

Each browser keeps one local save (one IndexedDB database) per signed-in account and one for the signed-out player (D-707). A session only syncs the save it owns, so one account's progress is never shown, played or uploaded as another's, and a second browser never mixes its signed-out progress into an account.
- The save is picked once per page load, before it opens. A session for another account, or a sign-out, reloads the page on the right save.
- An account new on the browser takes the signed-out save when its cloud holds no profile (that progress carries into the account, and the signed-out player starts fresh). Otherwise it starts empty and downloads its cloud copy, with no prompt.
- The single save of a build before D-707 belongs to the account signed in at that build's first boot, or stays the signed-out save if none is.
- A conflict prompt therefore only appears when the same account changed on two devices or browsers between syncs.

## 10. Privacy and security

- **Data held on the server:** the provider's account row (Google id, email, name, avatar URL) and the `saves` rows. No gameplay telemetry, no IP logging by the game's own code.
- **Minimal scopes:** `openid email profile`. No Drive, contacts or anything else.
- **Account deletion:** an in-game "delete my cloud data" action calls an RPC that deletes the user's `saves` rows and then the auth user (`on delete cascade` covers the rows). Local progress is not touched. A privacy page at `horden.kylelabs.site/privacy` stating the above is required before public sign-in (owner writes or approves the text; this document is not legal advice).
- **Abuse limits:** 256 KB per record, three stores, at most one character row per defined character id, an upload rate limit per user (about 1 write per record per 10 seconds, enforced in the RPC), and RLS isolation per user.
- **Trust:** cloud save adds no trust. A malicious player can upload any valid envelope. The envelope integrity field is a corruption check, not authentication (`19` §6). Phase 1 therefore must never feed anything from `saves` into a ranking.
- **Threats considered:** token theft by XSS (mitigated by the existing no-HTML-sink rule `19` §4 and the CSP in §9 of that document); malformed downloaded envelopes (the load pipeline plus size cap); CSRF (not applicable to bearer tokens; the OAuth redirect uses PKCE and a state parameter); account takeover through Google (out of scope).

## 11. How phase 2 (leaderboards) builds on this

The seams in §2 exist for this. Sketch, not a design:

1. The game already freezes a `RunResult` and can record an input tape. A leaderboard submission is `{seed, contentVersion, characterId, difficulty, tape, claimedResult}` from a signed-in user (phase 1's identity is the only new prerequisite).
2. The server **replays the tape headlessly** with the same sim build (`sim` runs outside a browser, `AGENTS.md` §3) and compares the replay state hash and `RunResult` to the claim (R-16.5, R-14.8). A mismatch, or a `contentVersion` the server does not have, rejects the entry. Only server-computed results enter the board.
3. Replay is CPU work. It runs as a queue worker, most naturally on the Mac M4 (option C) fed by a database queue table, while Supabase stays the auth and storage host. Tape size and replay time bound the submissions; a run length cap and a per-user daily limit apply.
4. Cloud `saves` stays separate from verified results: the board reads `runs`, never `saves`.
5. Prerequisite from `12-save.md` §5.5.3 (E-12.3) is thereby met: a trustworthy ladder needs accounts and server authority, which phases 1 and 2 supply. That doc's rank remains personal until phase 2 ships.

Phase 3 (telemetry) would be opt-in, event-batch, no personal data beyond the user id, and needs its own privacy section. Phase 4 (co-op) conflicts with the fixed-timestep, single-tab sim assumptions (`02-simulation.md`) and needs a netcode design; nothing here prepares it beyond keeping the sim headless.

## 12. Implementation plan (for after approval)

1. `docs`: accept D-664, edit `12-save.md` §12.3, `19` §3 and §9 and `10-modules.md` to match this amendment.
2. Supabase project, `saves` table, RLS and `save_put` RPC as a checked-in SQL migration under `backend/` (new top-level folder, not part of the Vite bundle).
3. `services/cloud` plus `SaveService.applyRemote`, with unit tests using a fake backend: CAS success, each row of §9.4, newer-version refusal, malformed envelope, offline queue.
4. UI: sign-in button, sync indicator, the diverged-record prompt, delete-cloud-data. Browser smoke test with a mocked backend, because CI runs on the Mac runner and must not need real Google credentials.
5. Manual end-to-end with two browser profiles before release.

## 13. Owner decisions (answered 2026-12-11)

1. **Hosting:** hosted Supabase, free tier to start. Project ref `yzhclhblrmpwzeadjuwl`, region `ap-northeast-2` (Seoul). Move to Pro only if the free tier's inactivity pause or lack of backups hurts.
2. **Diverged profile or character:** the player is prompted; the copy that loses is kept in the local backup slot.
3. **Settings:** synced, last writer wins.
4. **Domain:** `horden.kylelabs.site`, no paid auth domain (the OAuth redirect and the `*.supabase.co` host stay as they are).
5. **Google OAuth:** the owner creates the Google Cloud project and OAuth client and publishes the consent screen (steps in `backend/README.md`).
6. **Privacy and deletion:** a privacy page and an in-game "delete my cloud data" action (RPC `save_delete_account`) are both required before public sign-in.

Open items that stay with the owner: sign-in prompt placement (camp screen only unless told otherwise) and the privacy page text.

## 14. Implementation notes (as built)

- `backend/migrations/0001_cloud_saves.sql` creates `saves`, RLS, `save_put`, `save_get_all` and `save_delete_account`. `backend/README.md` lists setup steps. Migrations are applied by the owner in the Supabase SQL editor (or with the CLI), never from CI.
- `src/services/cloud/` holds the sync engine (`sync.ts`), the backend interface (`backend.ts`), the Supabase adapter (`supabase-backend.ts`) and the per-record sync state. The engine depends on `CloudBackend` and `CloudSaveStore` interfaces only, so tests use fakes.
- `SaveService` gained `exportRecord`, `listCharacterIds` and `applyRemote`. `applyRemote` validates the downloaded envelope with the same attempt pipeline a local load uses, writes it through `writeRecordWithRotation` (so the replaced local copy becomes the backup), then reinstalls the cache.
- Configuration is `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. When either is unset, cloud save is disabled and the game behaves as before.
- UI: `src/ui/settings/cloud-panel.tsx` adds the Cloud save block to the Settings tab's Progress section (sign-in, status, sync now, sign out, delete my cloud data, privacy link) and `CloudConflictDialog`, mounted in the hub shell so it shows wherever the player is. The UI sees only the `CloudPort` of `cloud-view.ts`; `src/app/cloud/` implements it. Reconcile runs at boot, on sign-in and on "Sync now"; uploads run 15 seconds after a local profile change and every 60 seconds; nothing runs while a run is live. Settings and records re-read after a download.
- `public/privacy.html` is draft text for the owner to review. Owner and contact (owner, 2026-12-13): KyleLabs Co., service@kylelabs.site; the pages' other placeholders are still open.
- The Noto Sans TC subset was rebuilt for the new zh-Hant strings (same upstream file, hash recorded in `public/fonts/README.md`).

---

## 15. Phase 2: server-verified leaderboards (D-653)

### 15.1 Goals and non-goals

**Goals.** Every signed-in player is on the boards and sees their finished runs ranked per mode, hero and difficulty. Every ranked figure comes from a replay of the run on a machine the owner controls; nothing the browser says is ranked. The one choice is the display name, and the game never waits on any of it (D-692).

**Non-goals.** No daily boards in this build (§15.8 designs them). No Challenge or custom-map boards. No anti-bot detection: a replay proves the sim produced the result from those inputs, not that a human supplied them (§15.7). No change to the sim, to `RunResult`, to the save format or to cloud save; the board never reads `saves`.

### 15.2 The run tape

A tape is everything the deterministic sim needs to reproduce one run (`02` §7.3, R-16.3). The run driver records it live; nothing else enters the sim, so nothing else is recorded.

| Part | Content | Why it is enough |
| --- | --- | --- |
| Header (JSON) | format version, `contentVersion` (R-16.8), client `build` id, `runSeed`, mode, difficulty, creature, optional map and challenge, `reduceMotion`, the equipped gear and tree ranks the run launched with | exactly the arguments `createRunSim` takes (`create-run-sim.ts`) |
| Steps | one per `stepSimulation(sim, dt, frame)` call: tick count `dt` and the latched `InputFrame` (R-14.6), delta-coded against the previous frame, doubles stored at full width | the replay makes the same calls with the same bits |
| Commands | level-up selection or skip, pause, resume, abandon, in order with the steps | these are the only UI calls that change sim state (`run-ui-bridge.ts`); the replay applies them through the same bridge, so a stale or illegal command does exactly what it did live |

The recorder seals the tape on the step after which the session phase is `RUN_RESULTS` and keeps the `R-16.5` state hash of that tick. Wire form: little-endian binary, then gzip. A run that the dev admin overlay or a scripted scene touched is tainted and yields no tape (D-541, D-557). Limits, enforced by the decoder and the submission RPC alike: 3 MiB compressed, 48 MiB inflated, 40 minutes of ticks, 600,000 events, 32 KiB header. The decoder treats the blob as hostile (bounded lengths, finite doubles, no prototype keys, no unknown events).

Measured on the cloud VM with the play bot, which moves its aim every tick and so is the worst case: 18,661 ticks recorded to 229 KB gzip (about 12 bytes a tick), so a 40-minute run is about 1.7 MB, inside the cap. Replay ran at about 2,600 ticks a second including the bot, roughly 40 times real time, so a 40-minute tape takes about a minute. Re-measure on the worker's machine.

### 15.3 Submission

`run_submit(p_tape, p_claim)` (base64 gzip tape, JSON claim) checks, in order: a signed-in user with a leaderboard profile who is not banned; size and gzip magic; claim shape (mode, difficulty, outcome, creature, content version, seed, score, run seconds, final hash); rankable (no Challenge; Classic needs `victory`; Survival `victory` or `failure`, never `abandoned`); duplicate tape for that user (returns the earlier id); rate limits (§15.7); then inserts a `pending` row. The claim only routes the job and is compared with the replay; it is never ranked.

### 15.4 Verifier worker and queue

`run_submissions` is the queue. The worker (`backend/verifier/worker.mjs`, run from the released game image) polls `run_claim_next`, which leases the oldest job with `for update skip locked` for the replay budget plus two minutes. A lease that runs out is claimed again; after three attempts the job becomes `error`. The worker loads the sim through Vite's SSR loader (as `tools/balance-probe.mjs` does), so it runs the game's own source. For each job `verify.ts`:

1. inflates and parses the tape; any failure is `rejected: bad-tape`;
2. refuses another `contentVersion` as `stale` (the game moved on; not the player's fault);
3. refuses a Challenge, an unknown hero, an illegal build (gear not in the tables, affix rolls out of range, upgrade level over its awakening's cap (`R-23.35`), more items than there are gear slots, a tree allocation no purchase order can reach, or over `TREE_POINTS_MAX`) and any header that disagrees with the claim (`claim-mismatch`);
4. replays under a wall-clock deadline (`MAX_REPLAY_SECONDS`, default 300); a sim that throws is `bad-tape`; a missed deadline is `error` (retried);
5. requires the tape to end in `RUN_RESULTS` (`incomplete`) and the final hash to equal the claim: a mismatch from a tape built by another client build is `stale: build-mismatch`, from the same build it is `rejected: hash-mismatch`;
6. requires the replay's outcome, score and run seconds to equal the claim, and the outcome to be rankable.

Only then does `run_complete` run, with the replay's own figures (mode, hero, difficulty, map, content version, outcome, run seconds, score, kills, level, whether gear or tree were used). It deletes the tape (the free tier holds 500 MB), records the verdict, and upserts `leaderboard_entries` only when the run beats that player's best on the board. The worker holds the service-role key; the key can call `run_claim_next` and `run_complete` and is never in the repository, the image or the client. A worker that is down only delays verdicts: submissions queue, up to 300 in flight.

The client build id (`VITE_BUILD_ID`) and the worker's `BUILD_ID` must be equal. The verifier runs the released game image itself, which sets `BUILD_ID` from `VITE_BUILD_ID` at build time (D-697), so updating the game's and the verifier's containers to the same image keeps them equal with no setting to copy. Tapes from the build before an update come back `stale` instead of being counted against anyone.

### 15.5 Client flow

After a run reaches `RUN_RESULTS` the lifecycle finishes the tape (sealed hash, gzip) and hands the shell a `RecordedRun` unless the run was modified. A recorder exists only when cloud save is configured. The cloud controller submits when the player is signed in, their leaderboard profile has loaded, and the run is rankable. The player sees one-line notices (queued, then verified, not accepted or out of date), the Settings panel lists the last five submissions with their verdicts, and a failed or refused submission leaves the local save untouched. Submitting is never part of "Keep progress".

### 15.6 Boards, names and privacy

- **Boards:** one per (mode, hero, difficulty, map, content version). Classic ranks the fastest verified victory; Survival ranks the highest verified score. A player has one best entry per board; ties break by earlier verification. Gear and tree are allowed and marked with a star, because the server cannot prove the player earned them (§15.7). A content-version change starts new boards.
- **Reads:** `leaderboard_top` (a page, up to 100) and `leaderboard_my_rank`. Both are security-definer functions that return display names, never user ids, emails or Google names. `leaderboard_top` is open to signed-out readers.
- **Joining:** automatic. After sign-in the client calls `leaderboard_join()` (`0007_leaderboard_autojoin.sql`), which returns the caller's profile and, the first time, creates it under a default name `Player` plus the first six hex characters of the user id (more characters if that name is taken). The first rename is not rate-limited. When the call created the profile, the hub shows a one-time name prompt (Save or Later); the name can be changed later in Settings. Every verified run is submitted; there is no auto-submit toggle.
- **Names:** 2 to 16 characters, unique case-insensitively, no control characters and none of the characters < > & " ' ` or backslash, changeable once every ten minutes. There is no profanity list; the owner can ban a user in SQL (`leaderboard_ban`), which removes them from every board.
- **Hide:** a hidden player's runs are still verified, but their name is not listed. The game has no control for it; only SQL sets the flag, and a rename keeps it.
- **Leaving:** there is no leave control. **Delete my cloud data** (phase 1) deletes the auth user and, through `on delete cascade`, every leaderboard row.
- **Where:** a Leaderboards block under Cloud save in Settings > Progress (the display name field, the board filters and the player's recent runs, en and zh-Hant), shown only when cloud save is configured. The board filters are mode, hero (labelled with the class hero, `Maren (Mage)`) and difficulty, each a key of `leaderboard_entries`. It was the smallest place that needed no new hub tab, store or route; a dedicated tab is a follow-up.
- The privacy page must name the leaderboard data (display name, verified results, submitted tapes kept until a verdict) before public sign-in.

### 15.7 Anti-abuse, and what verification does not prove

Enforced: the tape limits in §15.2; at most 3 submissions in flight, 20 an hour and 100 a day per user; five cheating-shaped rejections (`hash-mismatch`, `claim-mismatch`, `bad-tape`, `illegal-build`) in 24 hours block submission for the day; a global queue cap of 300; one tape cannot be submitted twice; all RLS is owner-only and the worker functions are executable by the service role alone.

**Not proved.** The replay shows the sim produced this result from these inputs. It does not show a human supplied them: a bot or a tool-assisted run verifies. It does not show the player earned the claimed gear and tree: they come from the untrusted local save, so the server checks only that the build is legal under the content tables and the permanent-build clamps (R-22.8), and marks it on the board. It does not show the claimed hero was unlocked. A player who wants an unmistakably clean board can read the starred rows apart from the rest; a separate "no gear" board is a later option. Phase 2 therefore raises the cost of cheating from editing a save to writing a legal input script; it does not remove it.

### 15.8 Daily seed (designed, not built)

A daily board needs a shared seed. The server would expose `daily_seed()` (a hash of the UTC date and a server secret, as a u32) and the client a "Daily run" entry that starts a run with that seed; the claim would carry the date, `run_submit` would accept a seed only if it equals that date's seed within one day of now, and entries would gain a nullable `daily_date` in the primary key. The migration leaves room (nothing else changes) but ships none of it, because without the start flow it would be a board nobody can play (`AGENTS.md` §5).

### 15.9 Operations

1. Apply `backend/migrations/0002_leaderboards.sql` in the SQL editor, after 0001, then `0007_leaderboard_autojoin.sql` after 0006.
2. The release workflow sets the build id (the release commit's short sha) in the image; nothing to set by hand.
3. On the worker's machine copy `backend/verifier/verifier.env.example` to `verifier.env`, add the service-role key, then `docker compose up -d` in `backend/verifier`, which runs the same image as the game. Run `docker compose run --rm verifier node backend/verifier/worker.mjs --self-test` first; it replays a recorded bot run with no network. On each release, `docker compose up -d` on both machines (or the cron line in `backend/README.md`) pulls the new image.
4. Update the privacy page, then test with two accounts: sign in, pick a name, play a short Survival run to death, watch the status line go from checking to verified.
5. Watch `select status, count(*) from run_submissions group by 1` and the worker log. Ban with `select leaderboard_ban('<uuid>', true)`.

### 15.10 Choices made on the owner's behalf

Each is reversible in one place.

1. Free-tier Supabase plus a worker on the owner's own machine, polling over HTTPS with the service-role key (no inbound port, no database password on the worker).
2. Boards per content version, so balance changes reset boards rather than mix scores.
3. Gear and tree are allowed and marked, not forbidden (§15.7).
4. Signing in is the consent step: every signed-in player is listed under a default name until they choose one, and every verified run is submitted (D-692).
5. Survival counts deaths as well as wins; Classic counts victories only; abandoned runs are never ranked.
6. Tapes are deleted at verdict; only the verdict and the replay's figures stay.
7. Display names are unique and self-chosen, with no word filter; moderation is a ban switch.
8. No daily board, Challenge board or per-map board in this build.
9. The panel lives in Settings, not a new hub tab.

### 15.11 Implementation notes (as built)

- `src/app/replay/` holds the tape format, recorder and `replayTape`; the run driver records through the loop's step seam and a wrapper over the UI bridge; `RunLifecycle` hands the finished tape to the shell.
- `backend/migrations/0002_leaderboards.sql`, `0007_leaderboard_autojoin.sql` and their tests (`backend/test/run.sh` runs them on a plain Postgres with a Supabase stub; they are not in CI, which has no Postgres).
- `backend/verifier/` (`verify.ts`, `worker.mjs`, `self-test.ts`, `docker-compose.yml`, which runs the released `preview` image).
- `services/cloud` gained `LeaderboardClient`; `app/cloud/leaderboard-controller.ts` implements the UI's `LeaderboardPort`; `ui/settings/leaderboard-panel.tsx` draws it.
- The tape's discriminator field is `op`, not `kind`, because NS-1 reserves `kind` branches for content registries.

## 16. Co-op lobbies and transport (as built, D-681)

Phase 4 starts with the rendezvous and the pipe; the lockstep sim layer is a later amendment (`next-phase/03-coop-backend.md`).

- **Tables and RPCs:** `backend/migrations/0003_lobbies.sql`: `lobbies`, `lobby_members`, `coop_sessions`, `lobby_join_attempts`; RPCs `lobby_create`, `lobby_join`, `lobby_leave`, `lobby_set_ready`, `lobby_start`, `lobby_get`, `lobby_touch`; `lobby_cleanup()` is scheduled by `pg_cron` (the file shows the call). Clients may only `select` rows they belong to. SQL tests: `backend/test/lobbies.test.sql`, run by `backend/test/run.sh`.
- **`src/services/net`:** `PeerTransport` (bytes between peers, reliable and ordered), `WebRtcTransport` (full mesh; the smaller id offers, so there is no glare; ICE queued until the remote description; a 15 s connect timeout), `SignalingChannel` (Realtime broadcast room `lobby:<id>`; payloads validated), `LobbyClient` (RPC adapter), and test doubles: `LoopbackNetwork` (virtual clock, latency, jitter, loss as a retransmission delay, deterministic seed), `MemorySignalingHub`, `MemoryLobbyServer`. `net` imports no sim or content module.
- **`src/app/coop`:** `createCoopController` implements the UI's `CoopPort`; when every other member's channel is open it calls `onSessionReady({lobby, members, localSlot, transport})`, the seam the lockstep layer will use.
- **UI:** `ui/settings/coop-*`; the port rides on `CloudPort.coop`, so it exists only when the backend is configured. The Camp shows "Play together" beside Begin run.
- **Supabase setup:** apply `0003_lobbies.sql` after 0002; Realtime must be enabled for `lobbies` and `lobby_members` (the migration adds them to the `supabase_realtime` publication); schedule `lobby_cleanup()` every 5 minutes.
