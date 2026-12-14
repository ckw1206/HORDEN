/**
 * `services/cloud/supabase-backend.ts` — the Supabase adapter for `CloudClient`
 * (`17-backend-and-services.md` §6 to §8). The only file that imports `@supabase/supabase-js`.
 * The URL and anon key are public by design (row-level security protects the data); no
 * service-role key ever ships (`19-client-security.md` §3).
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseCoop } from "../net";
import { createSupabaseChat, createSupabaseSocial } from "../social";
import type {
  BoardQuery,
  BoardRow,
  CloudClient,
  CloudSession,
  LeaderboardClient,
  MySubmission,
  ProfileResult,
  PutResult,
  RecordRef,
  RemoteRow,
  SubmissionStatus,
  SubmitResult,
} from "./backend";

export interface CloudConfig {
  readonly url: string;
  readonly anonKey: string;
}

/** `undefined` when either value is missing: cloud save is then disabled and the game is unchanged. */
export function readCloudConfig(env: {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}): CloudConfig | undefined {
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey || !/^https:\/\//.test(url)) return undefined;
  return { url, anonKey };
}

interface RowJson {
  store: RemoteRow["store"];
  key: string;
  envelope: unknown;
  rev: number | string;
  device_id: string;
  updated_at: string;
}

function toRow(r: RowJson): RemoteRow {
  return {
    store: r.store,
    key: r.key,
    envelope: JSON.stringify(r.envelope),
    rev: Number(r.rev),
    deviceId: r.device_id,
    updatedAt: Date.parse(r.updated_at) || 0,
  };
}

interface BoardRowJson {
  rank: number | string;
  display_name: string;
  value: number;
  run_time_s: number;
  score: number;
  total_kills: number;
  player_level: number;
  has_build: boolean;
  verified_at: string;
  is_me: boolean;
}

interface SubmissionJson {
  id: string;
  created_at: string;
  status: SubmissionStatus;
  reason: string | null;
  claim: {
    mode?: string;
    creature_id?: string;
    difficulty?: string;
    score?: number;
    run_time_s?: number;
  };
}

const PROFILE_REASONS = ["bad-name", "name-taken", "rate-limited", "unauthenticated"] as const;

/** A server before 0010 has no team size argument; a solo board is read without it there. */
function boardArgs(q: BoardQuery, modeBoards: boolean) {
  return {
    p_mode: q.mode,
    p_creature: q.creatureId,
    p_difficulty: q.difficulty,
    p_content_version: q.contentVersion,
    p_map: q.mapId,
    ...(modeBoards ? { p_team_size: q.teamSize } : {}),
  };
}

/** PostgREST's "no function with these arguments". */
const NO_FUNCTION = "PGRST202";

function createLeaderboardClient(sb: SupabaseClient): LeaderboardClient {
  let modeBoards: Promise<boolean> | null = null;
  /** Asked once: does `leaderboard_top` take a team size (migration 0010)? A failed probe asks again. */
  function hasModeBoards(): Promise<boolean> {
    modeBoards ??= Promise.resolve(
      sb.rpc("leaderboard_top", {
        p_mode: "survival",
        p_creature: "",
        p_difficulty: "Normal",
        p_content_version: "",
        p_limit: 1,
        p_team_size: 1,
      }),
    ).then(({ error }) => {
      if (error && error.code !== NO_FUNCTION) {
        modeBoards = null;
        throw new Error(error.message);
      }
      return !error;
    });
    return modeBoards;
  }
  return {
    hasModeBoards,
    async join() {
      const { data, error } = await sb.rpc("leaderboard_join");
      if (error) throw new Error(error.message);
      const p = data as { display_name: string; hidden: boolean; created: boolean };
      return { displayName: p.display_name, hidden: p.hidden, created: p.created };
    },
    async setProfile(displayName, hidden): Promise<ProfileResult> {
      const { data, error } = await sb.rpc("leaderboard_set_profile", {
        p_name: displayName,
        p_hidden: hidden,
      });
      if (error) throw new Error(error.message);
      const r = data as { status: string; reason?: string };
      if (r.status === "ok") return { ok: true };
      const reason = PROFILE_REASONS.find((x) => x === r.reason);
      return { ok: false, reason: reason ?? "unknown" };
    },
    async submit(tapeBase64, claim): Promise<SubmitResult> {
      const { data, error } = await sb.rpc("run_submit", { p_tape: tapeBase64, p_claim: claim });
      if (error) throw new Error(error.message);
      const r = data as { status: string; id?: string; reason?: string };
      if ((r.status === "queued" || r.status === "duplicate") && r.id !== undefined) {
        return { status: r.status, id: r.id };
      }
      return { status: "rejected", reason: r.reason ?? "unknown" };
    },
    async mySubmissions(limit): Promise<MySubmission[]> {
      const { data, error } = await sb
        .from("run_submissions")
        .select("id, created_at, status, reason, claim")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return ((data ?? []) as SubmissionJson[]).map((r) => ({
        id: r.id,
        createdAt: Date.parse(r.created_at) || 0,
        status: r.status,
        reason: r.reason,
        mode: r.claim.mode ?? "",
        creatureId: r.claim.creature_id ?? "",
        difficulty: r.claim.difficulty ?? "",
        score: r.claim.score ?? 0,
        runTimeS: r.claim.run_time_s ?? 0,
      }));
    },
    async top(query, limit, offset): Promise<BoardRow[]> {
      const { data, error } = await sb.rpc("leaderboard_top", {
        ...boardArgs(query, await hasModeBoards()),
        p_limit: limit,
        p_offset: offset,
      });
      if (error) throw new Error(error.message);
      return ((data ?? []) as BoardRowJson[]).map((r) => ({
        rank: Number(r.rank),
        displayName: r.display_name,
        value: r.value,
        runTimeS: r.run_time_s,
        score: r.score,
        totalKills: r.total_kills,
        playerLevel: r.player_level,
        hasBuild: r.has_build,
        verifiedAt: Date.parse(r.verified_at) || 0,
        isMe: r.is_me,
      }));
    },
    async myRank(query) {
      const { data, error } = await sb.rpc(
        "leaderboard_my_rank",
        boardArgs(query, await hasModeBoards()),
      );
      if (error) throw new Error(error.message);
      const row = ((data ?? []) as Array<{ rank: number | string; value: number }>)[0];
      return row === undefined ? null : { rank: Number(row.rank), value: row.value };
    },
  };
}

export function createSupabaseClient(config: CloudConfig): CloudClient {
  const sb: SupabaseClient = createClient(config.url, config.anonKey, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  const sessionOf = (s: { user: { id: string } } | null): CloudSession | null =>
    s ? { userId: s.user.id } : null;

  return {
    leaderboard: createLeaderboardClient(sb),
    coop: createSupabaseCoop(sb),
    social: createSupabaseSocial(sb),
    chat: createSupabaseChat(sb),
    async getSession() {
      try {
        const { data } = await sb.auth.getSession();
        return sessionOf(data.session);
      } catch {
        return null;
      }
    },
    async signInWithGoogle() {
      const { error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}${window.location.pathname}` },
      });
      if (error) throw error;
    },
    async signOut() {
      await sb.auth.signOut();
    },
    onSessionChange(listener) {
      const { data } = sb.auth.onAuthStateChange((_event, session) => listener(sessionOf(session)));
      return () => data.subscription.unsubscribe();
    },
    async getAll() {
      const { data, error } = await sb.rpc("save_get_all");
      if (error) throw new Error(error.message);
      return ((data ?? []) as RowJson[]).map(toRow);
    },
    async put(
      ref: RecordRef,
      envelope: string,
      baseRev: number,
      deviceId: string,
    ): Promise<PutResult> {
      const { data, error } = await sb.rpc("save_put", {
        p_store: ref.store,
        p_key: ref.key,
        p_envelope: JSON.parse(envelope) as unknown,
        p_base_rev: baseRev,
        p_device_id: deviceId,
      });
      if (error) throw new Error(error.message);
      const r = data as {
        status: "ok" | "conflict" | "rejected";
        rev?: number;
        reason?: string;
        envelope?: unknown;
        device_id?: string;
        updated_at?: string;
      };
      if (r.status === "ok") return { status: "ok", rev: Number(r.rev) };
      if (r.status === "conflict") {
        const row =
          r.envelope === undefined
            ? null
            : toRow({
                store: ref.store,
                key: ref.key,
                envelope: r.envelope,
                rev: r.rev ?? 0,
                device_id: r.device_id ?? "",
                updated_at: r.updated_at ?? "",
              });
        return { status: "conflict", row };
      }
      return { status: "rejected", reason: r.reason ?? "unknown" };
    },
    async deleteAllData() {
      const { error } = await sb.rpc("save_delete_account");
      if (error) throw new Error(error.message);
      await sb.auth.signOut();
    },
  };
}
