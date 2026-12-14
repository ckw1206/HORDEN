/**
 * `services/net/supabase-coop` — the Supabase adapter for {@link LobbyClient} (RPCs from
 * `backend/migrations/0003_lobbies.sql`) and the signalling room. Imports `@supabase/supabase-js`,
 * like `services/cloud/supabase-backend.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  LobbyClient,
  LobbyFailure,
  LobbyInfo,
  LobbyMember,
  LobbyResult,
  LobbySnapshot,
} from "./lobby-client";
import { parseIceConfig, type IceResult, type RelayFailure } from "./ice";
import { openRealtimeSignaling } from "./realtime-signaling";
import type { SignalingChannel } from "./signaling";
import type { PeerId } from "./peer-transport";

/** What the cloud client hands the co-op UI: lobby calls plus a signalling room per lobby. */
export interface CoopBackend {
  readonly lobby: LobbyClient;
  openSignaling(lobbyId: string, localId: PeerId): SignalingChannel;
  /**
   * Short-lived TURN credentials for a lobby the caller belongs to. Co-op is relay-only, so a
   * failure here fails the session; there is no direct fallback (D-690).
   */
  relay(lobbyId: string): Promise<IceResult>;
}

const FAILURES: readonly LobbyFailure[] = [
  "unauthenticated",
  "bad-name",
  "bad-setup",
  "rate-limited",
  "busy",
  "not-found",
  "started",
  "version-mismatch",
  "full",
  "not-open",
  "not-member",
  "not-host",
  "too-few",
  "not-ready",
];
/** Poll when Realtime is silent, so a missed event never strands a lobby screen. */
export const LOBBY_POLL_MS = 3000;
export const LOBBY_HEARTBEAT_MS = 30_000;

interface InfoJson {
  id: string;
  code: string;
  host_id: string;
  mode_id: LobbyInfo["modeId"];
  difficulty: LobbyInfo["difficulty"];
  seed: string;
  content_version: string;
  max_players: number;
  status: LobbyInfo["status"];
}
interface MemberJson {
  user_id: string;
  slot: number;
  display_name: string;
  creature_id: string;
  ready: boolean;
}

export function parseSnapshot(json: unknown): LobbySnapshot | null {
  const j = json as { lobby?: InfoJson; members?: MemberJson[] } | null;
  if (j?.lobby === undefined || !Array.isArray(j.members)) return null;
  const l = j.lobby;
  const lobby: LobbyInfo = {
    id: l.id,
    code: l.code,
    hostId: l.host_id,
    modeId: l.mode_id,
    difficulty: l.difficulty,
    seed: String(l.seed),
    contentVersion: l.content_version,
    maxPlayers: l.max_players,
    status: l.status,
  };
  const members: LobbyMember[] = j.members.map((m) => ({
    userId: m.user_id,
    slot: m.slot,
    displayName: m.display_name,
    creatureId: m.creature_id,
    ready: m.ready,
  }));
  return { lobby, members };
}

function toResult(data: unknown): LobbyResult {
  const r = data as { status?: string; reason?: string; snapshot?: unknown } | null;
  if (r?.status === "ok") {
    const snapshot = parseSnapshot(r.snapshot);
    if (snapshot !== null) return { ok: true, snapshot };
    return { ok: false, reason: "unknown" };
  }
  const reason = FAILURES.find((f) => f === r?.reason);
  return { ok: false, reason: reason ?? "unknown" };
}

const RELAY_FAILURES: readonly RelayFailure[] = ["not-configured", "unauthenticated", "not-member"];

/** Name of the Edge Function that mints TURN credentials (`backend/functions/turn-credentials`). */
export const TURN_FUNCTION = "turn-credentials";

export function createSupabaseCoop(sb: SupabaseClient): CoopBackend {
  const call = async (fn: string, args?: Record<string, unknown>): Promise<LobbyResult> => {
    try {
      const { data, error } = await sb.rpc(fn, args);
      if (error) return { ok: false, reason: "network" };
      return toResult(data);
    } catch {
      return { ok: false, reason: "network" };
    }
  };
  const lobby: LobbyClient = {
    create: (a) =>
      call("lobby_create", {
        p_display_name: a.displayName,
        p_creature_id: a.creatureId,
        p_mode_id: a.modeId,
        p_difficulty: a.difficulty,
        p_content_version: a.contentVersion,
        p_max_players: a.maxPlayers,
      }),
    join: (a) =>
      call("lobby_join", {
        p_code: a.code,
        p_display_name: a.displayName,
        p_creature_id: a.creatureId,
        p_content_version: a.contentVersion,
      }),
    async leave() {
      try {
        await sb.rpc("lobby_leave");
      } catch {
        // Leaving is best effort; the server sweeps silent members.
      }
    },
    setReady: (id, ready, creature) =>
      call("lobby_set_ready", { p_lobby: id, p_ready: ready, p_creature_id: creature }),
    start: (id) => call("lobby_start", { p_lobby: id }),
    async get(id) {
      try {
        const { data, error } = await sb.rpc("lobby_get", { p_lobby: id });
        return error ? null : parseSnapshot(data);
      } catch {
        return null;
      }
    },
    async touch(id) {
      try {
        await sb.rpc("lobby_touch", { p_lobby: id });
      } catch {
        // Best effort.
      }
    },
    watch(id, onChange) {
      // Row changes are filtered by RLS, so a member only hears about their own lobby.
      const channel = sb
        .channel(`lobby-rows:${id}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "lobby_members", filter: `lobby_id=eq.${id}` },
          onChange,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "lobbies", filter: `id=eq.${id}` },
          onChange,
        )
        .subscribe();
      const timer = setInterval(onChange, LOBBY_POLL_MS);
      return () => {
        clearInterval(timer);
        void sb.removeChannel(channel);
      };
    },
  };
  const relay = async (lobbyId: string): Promise<IceResult> => {
    try {
      const { data, error } = await sb.functions.invoke(TURN_FUNCTION, { body: { lobbyId } });
      if (error) {
        // A non-2xx reply carries the function's JSON body on `error.context` (a Response). A 404
        // or 401 without the function's own body comes from the platform in front of it: the
        // function is not deployed, or its JWT check refused the token.
        const context = (error as { context?: unknown }).context;
        const response = context instanceof Response ? context : null;
        const body = await response?.json().catch(() => null);
        const reason = RELAY_FAILURES.find(
          (f) => f === (body as { reason?: string } | null)?.reason,
        );
        if (reason !== undefined) return { ok: false, reason };
        if (response?.status === 404) return { ok: false, reason: "missing" };
        if (response?.status === 401) return { ok: false, reason: "unauthenticated" };
        return { ok: false, reason: "network" };
      }
      const config = parseIceConfig(data);
      return config === null ? { ok: false, reason: "not-configured" } : { ok: true, config };
    } catch {
      return { ok: false, reason: "network" };
    }
  };
  return { lobby, openSignaling: (id, localId) => openRealtimeSignaling(sb, id, localId), relay };
}
