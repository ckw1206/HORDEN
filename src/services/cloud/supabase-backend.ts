/**
 * `services/cloud/supabase-backend.ts` — the Supabase adapter for `CloudClient`
 * (`17-backend-and-services.md` §6 to §8). The only file that imports `@supabase/supabase-js`.
 * The URL and anon key are public by design (row-level security protects the data); no
 * service-role key ever ships (`19-client-security.md` §3).
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CloudClient, CloudSession, PutResult, RecordRef, RemoteRow } from "./backend";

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
