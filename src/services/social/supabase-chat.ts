/**
 * `services/social/supabase-chat` — the Supabase adapter for {@link ChatClient} (RPCs from
 * `backend/migrations/0006_lobby_chat.sql`).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatClient, ChatFailure, ChatMessage, ChatResult } from "./chat-client";

const FAILURES: readonly ChatFailure[] = [
  "unauthenticated",
  "not-member",
  "banned",
  "bad-body",
  "too-long",
  "rate-limited",
  "duplicate",
  "not-found",
  "self",
  "bad-reason",
];
/** Poll when Realtime is silent, so a missed event never loses a message. */
export const CHAT_POLL_MS = 4000;

type Json = Record<string, unknown>;

export function parseMessages(data: unknown): ChatMessage[] | null {
  if (!Array.isArray(data)) return null;
  return (data as Json[]).map((m) => ({
    id: Number(m["id"]),
    userId: String(m["user_id"]),
    name: String(m["name"]),
    body: String(m["body"]),
    at: Date.parse(String(m["at"])) || 0,
  }));
}

export function createSupabaseChat(sb: SupabaseClient): ChatClient {
  async function rpc(fn: string, args: Record<string, unknown>): Promise<ChatResult<Json>> {
    try {
      const { data, error } = await sb.rpc(fn, args);
      if (error) return { ok: false, reason: "network" };
      const d = data as Json | null;
      if (d?.["status"] === "ok") return { ok: true, value: d };
      const reason = FAILURES.find((f) => f === d?.["reason"]);
      return { ok: false, reason: reason ?? "unknown" };
    } catch {
      return { ok: false, reason: "network" };
    }
  }
  return {
    async send(lobbyId, body) {
      const r = await rpc("chat_send", { p_lobby: lobbyId, p_body: body });
      return r.ok ? { ok: true, value: Number(r.value["id"]) } : r;
    },
    async history(lobbyId, afterId) {
      try {
        const { data, error } = await sb.rpc("chat_history", {
          p_lobby: lobbyId,
          p_after: afterId,
        });
        if (error) return { ok: false, reason: "network" };
        if (data === null) return { ok: false, reason: "not-member" };
        const list = parseMessages(data);
        return list === null ? { ok: false, reason: "unknown" } : { ok: true, value: list };
      } catch {
        return { ok: false, reason: "network" };
      }
    },
    async report(messageId, reason) {
      const r = await rpc("chat_report", { p_message: messageId, p_reason: reason });
      return r.ok ? { ok: true, value: null } : r;
    },
    watch(lobbyId, onChange) {
      const channel = sb
        .channel(`chat:${lobbyId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "lobby_chat",
            filter: `lobby_id=eq.${lobbyId}`,
          },
          onChange,
        )
        .subscribe();
      const timer = setInterval(onChange, CHAT_POLL_MS);
      return () => {
        clearInterval(timer);
        void sb.removeChannel(channel);
      };
    },
  };
}
