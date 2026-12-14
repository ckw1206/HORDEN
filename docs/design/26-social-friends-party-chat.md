# 26. Social layer: friends, party and chat

Status: design, 2026-12-13 (owner request: "start from friend, team-up lobby, in game chat first"). Builds on
`17-backend-and-services.md` §16 (lobbies, peer transport) and `next-phase/03-coop-backend.md`. Supersedes that
doc's line "no chat in v1 (use preset pings)": the owner now wants text chat, with the moderation in §6.
The UI follows the design system (https://claude.ai/artifact/DewGyKDiQHgG6RyKfWRm1C): the existing `hz-` window
chrome, segmented controls and `coop-panel` look, ink outline, no new visual language.

## 1. Readiness today (what exists, what does not)

Exists: Google sign-in and cloud save; a public player handle (`leaderboard_players.display_name`, 2 to 16
characters, unique case-insensitively, no email ever); lobbies by 6-character code with ready-up and host start;
WebRTC mesh transport signalled over Realtime; lockstep core and N-player sim; Camp "Play together" window.
Does not exist: friends, presence, invites, party flow beyond a typed code, any chat, block or report.
The sim, transport and lockstep layers need nothing from this design. Everything here is rendezvous-side
(Supabase) and UI, so it cannot touch determinism.

## 2. Principles

1. Identity is the existing handle. A player needs a handle before any social feature (same flow as the
   leaderboards "join" step). No email, Google name or user id is ever shown to another player.
2. The server owns every rule. All writes are `security definer` RPCs that check `auth.uid()`; tables are
   select-only for `authenticated`, and RLS limits selects to rows the caller belongs to.
3. No enumeration. There is no player search and no prefix lookup. A player is found by exact handle or by their
   friend code. Request rate is limited.
4. Realtime is a hint, not a source of truth: clients re-read through RPCs when notified, and poll slowly
   when silent (the pattern `LobbyClient.watch` already uses).
5. Chat is not part of the sim and not on the lockstep transport. It rides Supabase, so a chat bug can never desync a run.

## 3. Data model (migrations 0004, 0005, 0006)

All tables in `public`, RLS on, `revoke all ... from anon, authenticated`, then narrow grants.

### 3.1 `0004_friends.sql` (slice 1)

| Table | Columns | Notes |
|---|---|---|
| `social_profiles` | `user_id pk`, `friend_code text unique` (`^[A-HJ-NP-Z2-9]{8}$`), `status text` (`online`, `in-lobby`, `in-run`), `last_seen timestamptz`, `friend_requests_open bool default true` | Created by `social_ensure_profile()` (requires a `leaderboard_players` row). The code reuses the lobby alphabet, shown `ABCD-EFGH`. |
| `friendships` | `user_lo uuid`, `user_hi uuid` (`user_lo < user_hi`), `requested_by uuid`, `state text` (`pending`, `accepted`), `created_at`, `responded_at`; `primary key (user_lo, user_hi)` | One row per pair, so duplicates and crossed requests collapse. A crossed request (B asks A while A's request is pending) accepts it. |
| `social_blocks` | `blocker uuid`, `blocked uuid`, `created_at`; pk both | Private to the blocker; the blocked player is never told. |

RPCs (all return `jsonb {status:'ok'|'rejected', reason, ...}` like the lobby RPCs):

- `social_ensure_profile()` returns `{friend_code, handle}`; `social_regenerate_code()` (limit 1 a day).
- `friend_request(p_target text)`: `p_target` is a handle or a friend code. Rejects: `no-profile`, `not-found`
  (also returned when the target blocked the caller or closed requests, so existence is not revealed),
  `self`, `already-friends`, `rate-limited` (20 an hour), `too-many` (100 friends or 30 pending).
- `friend_respond(p_user uuid, p_accept bool)`; `friend_remove(p_user)`.
- `friend_list()` returns `{friends:[{user_id, handle, status, online, last_seen}], incoming:[...], outgoing:[...]}`.
  `online` is computed on read as `last_seen > now() - 90 s` and `status` is hidden when offline.
- `social_heartbeat(p_status text)`: sets `status` and `last_seen`; called every 30 s while the game is open
  and signed in, and on lobby or run changes. `social_go_offline()` on sign-out and on `pagehide`.
- `social_block(p_user)` (also removes the friendship and any invite either way), `social_unblock(p_user)`,
  `social_block_list()`.

Presence is `last_seen` plus a status, not Realtime Presence. Reason: it needs no channel per friend, works with
RLS, and 90 s staleness is fine for "who can I invite". Friends see each other's presence only when accepted.

Realtime: `friendships` is added to the `supabase_realtime` publication so a new request or acceptance reaches the
other client instantly (RLS: a member of the pair selects the row). Presence is polled every 20 s while the Friends
window is open and every 60 s otherwise, only for the badge.

### 3.2 `0005_lobby_invites.sql` (slice 2)

`lobby_invites(id uuid pk, lobby_id → lobbies on delete cascade, from_user, to_user, state text
(pending, accepted, declined, expired), created_at)`; unique `(lobby_id, to_user)` while pending.
RPCs: `lobby_invite(p_lobby, p_friend)` (the caller is a member of an open lobby with room, the target is an
online accepted friend, not blocked, not already in, 10 invites a minute; re-inviting refreshes the pending row),
`lobby_invites_incoming()` (pending, under five minutes old, lobby still open with room, inviter not blocked),
`lobby_invite_resolve(p_invite, p_accept)` (decline, or accept and return the lobby's join code; the client then calls
the existing `lobby_join`, so capacity, version match and rate limits stay in one place).
Invites expire after 5 minutes or when the lobby closes, starts or fills; rows older than an hour are deleted by the
next `lobby_invite` call, so no new cron job. Join by code stays open to everyone; the host cannot block-list code
joins (no host moderation in v1).
Realtime: `lobby_invites` in the publication (RLS: `to_user = auth.uid()` or `from_user = auth.uid()`).

### 3.3 `0006_lobby_chat.sql` (slice 3)

`lobby_chat(id bigint identity pk, lobby_id → lobbies on delete cascade, user_id, body text
(`char_length between 1 and 200`), created_at)`; index `(lobby_id, id)`; `social_reports(id, reporter, reported,
lobby_id, message_id, reason text, created_at)` write-only for clients (the owner reads it in the dashboard).
RPCs: `chat_send(p_lobby, p_body)`, `chat_history(p_lobby, p_after bigint)` (last 50, filtered so the caller never
gets messages from users they blocked), `chat_report(p_message, p_reason)`.
`chat_send` rules: caller is a member of an open or started lobby; body is trimmed, control, zero-width and bidi characters removed, whitespace collapsed, 1 to 200 characters (markup is
never interpreted: lines render as plain text, so `<` and `>` are left alone); rate limit 6 messages per 10 s and 40 per minute (`rate-limited`); identical message repeated three
times in 30 s is `duplicate`. Messages are deleted with the lobby (cleanup keeps closed lobbies a day, then they go).
No history outside a lobby: this is lobby and in-run chat, not a global channel and not private messages (see §8).
Realtime: `postgres_changes` INSERT on `lobby_chat` filtered by `lobby_id`, RLS: members only. Blocked senders'
rows are filtered on the client from the block list as well, because Realtime cannot join `social_blocks`.

### 3.4 `0011_friend_chat.sql` (friend messages and game news, D-707)

`friend_messages(id, sender, recipient, body 1..200, created_at, read_at)`: a member of the pair can select a row; nothing
is written directly. RPCs: `friend_chat_send(p_friend, p_body)` (accepted friends, not blocked, not banned; the lobby
chat's stripping, length, rate and duplicate rules; the last 200 per pair kept), `friend_chat_history(p_friend, p_after)`
(the last 50 after the cursor, oldest first; marks the friend's messages to the caller as read; `null` when not friends),
`friend_chat_unread()` (per friend: count, newest preview and time), `friend_chat_report(p_message, p_reason)` (into
`social_reports`). Ending a friendship or blocking deletes the pair's messages. `system_notices(id, title, body, title_zh,
body_zh, created_at, expires_at)` is written by the owner in the Table editor and read with `system_notices_list()`
(the last 20 not expired). `friend_messages` is in the Realtime publication; the client also polls.

## 4. Client structure

- `src/services/social` (new, imports no sim, content or ui): `SocialClient` interface (profile, requests,
  list, blocks, heartbeat, `watch`), `MemorySocialServer` test double that repeats the rules, `supabase-social.ts`
  adapter. Slice 2 adds `invite*`; slice 3 adds `chat*` to a `ChatClient` in the same module.
  dependency-cruiser: `social` is imported only by `app` and by `app/cloud` composition, like `net`.
- `src/app/social/social-controller.ts` implements the UI's `SocialPort` (state: handle, friend code, friends,
  incoming, outgoing, blocks, a message key); owns the heartbeat timer, the watch, and the status feed from the coop
  controller. It rides on `CloudPort.social`, so it exists only when the backend is configured and the player is signed in.
- UI: `src/ui/settings/social-*` beside `coop-*` (`social-view.ts`, `social-strings.ts` en and zh-Hant,
  `social-panel.tsx`, later `chat-*`). Strings follow the `coop-strings.ts` pattern; the Noto Sans TC subset is rebuilt for new glyphs.

## 5. UI flows

1. **Camp:** a "Friends" button next to "Play together" (badge = pending requests, invites and unread messages). Not shown without cloud.
2. **Friends window** (modal, same chrome as the lobby window; D-707): the bar shows how many friends are online. It opens
   on the **Friends** tab: online friends first, then offline, each row a status dot, handle, status, a Message button
   (with the unread count) and a "…" menu (Remove, Block). **Requests** holds lobby invites and friend requests (Accept /
   Decline; outgoing: Cancel); **Blocked** holds Unblock. The foot holds "Add friend" (a handle or a code) and, small,
   the player's name, friend code (`ABCD-EFGH`) and "New code". Message opens the conversation in the same window: Back,
   the friend's status, and the lobby chat panel (Report, Mute, Block per line). Escape goes back, then closes.
   First open without a handle shows the one-line "choose a name" step (the leaderboard profile call).
3. **Notification center** (D-707): a bell in the hub's top bar, before the language menu, with a red count of invites,
   requests, unread messages and unseen game news ("99+" past 99). It opens a list in that order, newest news last, each
   with its action (Join / Decline, Accept / Decline, Reply), a time as digits, and a Friends button; closing it marks the
   news seen. The invite toast shows while the list and the window are closed.
4. **Party lobby** (slice 2): the existing lobby window gains an "Invite friends" section listing online friends
   (greyed when in a run), an Invite button per friend, and the invitee sees a toast "X invited you to a
   lobby: Join / Decline" anywhere in the Camp. Ready-up and host-start are unchanged (host starts when
   everyone is ready, §16). The lobby window shows each member's hero and ready state as today.
5. **Chat** (slice 3): in the lobby window a message list (last 50, newest at the bottom), an input
   (Enter sends, 200 character counter), and per-message actions (Mute, Block, Report). In a run, a compact overlay: Enter
   opens the input (movement and skills are suspended while it has focus), messages fade after 8 s, `Esc` closes. A mute is
   local to the session; a block is the server list. A "Chat: on / off" setting hides it entirely.
6. **Errors** are keys (`notFound`, `rateLimited`, `full`, ...) mapped in the strings, never raw server text.

## 6. Moderation and abuse limits

Length 200, rate limits above, plain-text rendering (no HTML, no links made clickable), control and zero-width
characters stripped, duplicate suppression, block (server, also stops requests, invites and the blocked player's messages
reaching the blocker), mute (local), report (stored for the owner, rate-limited to 10 a day). A word filter is **not**
built: a naive list is easy to evade and mangles names; the report table is the signal. The owner can ban through the
existing `leaderboard_ban` flag: `chat_send` rejects banned users and a banned player cannot create a social profile. The privacy
page needs a paragraph: friend list and presence visible to friends, chat stored for the life of the lobby plus a day,
friend messages stored until the friendship ends (the last 200 per pair), reports kept for review.

## 7. Testing

SQL tests per migration in `backend/test/` (run by `run.sh` on plain Postgres): pair ordering and crossed requests,
no enumeration (`not-found` for blocked and closed), rate limits, caps, RLS (a third user sees nothing), invite-accept
capacity races, chat limits and block filtering. Unit tests: `MemorySocialServer` rules, controller, panel
rendering (en and zh-Hant), keyboard and focus. No Playwright in the two-browser sense (Supabase is unreachable from the cloud).

## 8. Not built (designed room only)

Global or guild chat, voice, party that persists across lobbies, join-friend-in-run, rich presence of
the current stage, a name or word filter service, an in-app moderation console. Each can be added as a new RPC
without changing tables above. Friend messages are built (§3.4); group conversations would add a `conversations` table.

## 9. What the owner must do (per slice, listed in the PR)

Run the migration in the Supabase SQL editor in order (0004, then 0005, then 0006), confirm Realtime is on for the
tables the migration names, and review the privacy paragraph. Nothing else is needed; no Edge Function and no new secret.

## 10. Slice 3 as built, and what is owed

- **Chat rides the lobby**, not the peer transport: a lobby window section and an in-run overlay read one `ChatPort`
  (`app/chat`), which follows `CoopUiState.lobbyId`. Lines render as plain text. Mute is local to the session; block calls
  the friends controller; report stores the message text for the owner (`social_reports`, ten a day).
- **In-run overlay:** mounted in the run UI when a co-op lobby exists (Enter opens the input, Enter sends, Escape closes; keys
  typed there never reach the input service). It cannot be exercised in a real run yet, because the shared run is not wired
  (D3 lockstep session). Owed with it: releasing the pointer lock while typing must not trigger the solo pause (co-op has no
  pause), and the input service should ignore game keys while the chat field has focus.
- **Setting:** "Chat: on / off" is in the lobby window and remembered per device (`horden-chat-enabled`).
