/**
 * `services/social/supabase-social` — the Supabase adapter for {@link SocialClient} (RPCs from
 * `backend/migrations/0004_friends.sql`). Imports `@supabase/supabase-js`, like `net/supabase-coop.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  BlockEntry,
  FriendEntry,
  InviteEntry,
  PresenceStatus,
  RequestEntry,
  SocialClient,
  SocialFailure,
  SocialLists,
  SocialResult,
} from "./social-client";

const FAILURES: readonly SocialFailure[] = [
  "unauthenticated",
  "no-profile",
  "not-found",
  "self",
  "already-friends",
  "rate-limited",
  "too-many",
  "bad-status",
  "not-member",
  "not-open",
  "full",
  "not-friends",
  "offline",
  "already-in",
  "expired",
];
/** Poll when Realtime is silent, so a missed event never strands the friends window. */
export const SOCIAL_POLL_MS = 20_000;
export const SOCIAL_HEARTBEAT_MS = 30_000;

type Json = Record<string, unknown>;

function parseStatus(v: unknown): PresenceStatus | null {
  return v === "online" || v === "in-lobby" || v === "in-run" ? v : null;
}

export function parseLists(json: unknown): SocialLists | null {
  const j = json as { friends?: unknown; incoming?: unknown; outgoing?: unknown } | null;
  if (
    j === null ||
    !Array.isArray(j.friends) ||
    !Array.isArray(j.incoming) ||
    !Array.isArray(j.outgoing)
  ) {
    return null;
  }
  const req = (r: Json): RequestEntry => ({
    userId: String(r["user_id"]),
    handle: String(r["handle"]),
  });
  return {
    friends: (j.friends as Json[]).map((f): FriendEntry => ({
      userId: String(f["user_id"]),
      handle: String(f["handle"]),
      online: f["online"] === true,
      status: f["online"] === true ? parseStatus(f["status"]) : null,
    })),
    incoming: (j.incoming as Json[]).map(req),
    outgoing: (j.outgoing as Json[]).map(req),
  };
}

function reasonOf(data: unknown): SocialFailure {
  const r = (data as { reason?: string } | null)?.reason;
  return FAILURES.find((f) => f === r) ?? "unknown";
}

export function createSupabaseSocial(sb: SupabaseClient): SocialClient {
  async function rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): Promise<SocialResult<Json> | null> {
    try {
      const { data, error } = await sb.rpc(fn, args);
      if (error) return { ok: false, reason: "network" };
      const d = data as Json | null;
      if (d?.["status"] === "ok") return { ok: true, value: d };
      return null === d ? { ok: false, reason: "unknown" } : { ok: false, reason: reasonOf(d) };
    } catch {
      return { ok: false, reason: "network" };
    }
  }
  const plain = async (fn: string, args?: Record<string, unknown>): Promise<SocialResult<null>> => {
    const r = await rpc(fn, args);
    return r?.ok === true ? { ok: true, value: null } : (r as SocialResult<null>);
  };
  return {
    async ensureProfile() {
      const r = await rpc("social_ensure_profile");
      if (r === null || !r.ok) return r as SocialResult<never>;
      return {
        ok: true,
        value: { handle: String(r.value["handle"]), friendCode: String(r.value["friend_code"]) },
      };
    },
    async regenerateCode() {
      const r = await rpc("social_regenerate_code");
      if (r === null || !r.ok) return r as SocialResult<never>;
      return { ok: true, value: String(r.value["friend_code"]) };
    },
    async request(target) {
      const r = await rpc("friend_request", { p_target: target });
      if (r === null || !r.ok) return r as SocialResult<never>;
      return { ok: true, value: r.value["result"] === "accepted" ? "accepted" : "pending" };
    },
    respond: (id, accept) => plain("friend_respond", { p_user: id, p_accept: accept }),
    remove: (id) => plain("friend_remove", { p_user: id }),
    async list() {
      try {
        const { data, error } = await sb.rpc("friend_list");
        if (error) return { ok: false, reason: "network" };
        const lists = parseLists(data);
        return lists === null ? { ok: false, reason: "unknown" } : { ok: true, value: lists };
      } catch {
        return { ok: false, reason: "network" };
      }
    },
    heartbeat: (status) => plain("social_heartbeat", { p_status: status }),
    async goOffline() {
      try {
        await sb.rpc("social_go_offline");
      } catch {
        // Best effort; the server treats a silent player as offline after 90 s.
      }
    },
    block: (id) => plain("social_block", { p_user: id }),
    unblock: (id) => plain("social_unblock", { p_user: id }),
    async blocks() {
      try {
        const { data, error } = await sb.rpc("social_block_list");
        if (error || !Array.isArray(data)) return { ok: false, reason: "network" };
        return {
          ok: true,
          value: (data as Json[]).map((b): BlockEntry => ({
            userId: String(b["user_id"]),
            handle: typeof b["handle"] === "string" ? b["handle"] : null,
          })),
        };
      } catch {
        return { ok: false, reason: "network" };
      }
    },
    invite: (lobbyId, friendId) => plain("lobby_invite", { p_lobby: lobbyId, p_friend: friendId }),
    async invites() {
      try {
        const { data, error } = await sb.rpc("lobby_invites_incoming");
        if (error || !Array.isArray(data)) return { ok: false, reason: "network" };
        return {
          ok: true,
          value: (data as Json[]).map((i): InviteEntry => ({
            id: String(i["id"]),
            fromHandle: String(i["from_handle"]),
            modeId: String(i["mode_id"]),
            difficulty: String(i["difficulty"]),
            players: Number(i["players"]),
            maxPlayers: Number(i["max_players"]),
          })),
        };
      } catch {
        return { ok: false, reason: "network" };
      }
    },
    async resolveInvite(id, accept) {
      const r = await rpc("lobby_invite_resolve", { p_invite: id, p_accept: accept });
      if (r === null || !r.ok) return r as SocialResult<never>;
      const code = r.value["code"];
      return { ok: true, value: typeof code === "string" ? { code } : null };
    },
    watch(onChange) {
      // Row changes are filtered by RLS, so a player only hears about their own friendships.
      const channel = sb
        .channel(`friends:${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, onChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "lobby_invites" }, onChange)
        .subscribe();
      const timer = setInterval(onChange, SOCIAL_POLL_MS);
      return () => {
        clearInterval(timer);
        void sb.removeChannel(channel);
      };
    },
  };
}
