/**
 * `services/social/supabase-friend-chat` — the Supabase adapter for {@link FriendChatClient} (RPCs from
 * `backend/migrations/0011_friend_chat.sql`). Until that migration is applied PostgREST answers
 * `PGRST202` (no such function) and every call fails with `unavailable`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatFailure, ChatResult } from "./chat-client";
import type { FriendChatClient, SystemNotice, UnreadEntry } from "./friend-chat";
import { CHAT_POLL_MS, parseMessages } from "./supabase-chat";
import { SOCIAL_POLL_MS } from "./supabase-social";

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

type Json = Record<string, unknown>;

function errorReason(error: { code?: string } | null): ChatFailure {
  return error?.code === "PGRST202" ? "unavailable" : "network";
}

function time(v: unknown): number {
  return Date.parse(String(v)) || 0;
}

export function parseUnread(data: unknown): UnreadEntry[] | null {
  if (!Array.isArray(data)) return null;
  return (data as Json[]).map((u) => ({
    userId: String(u["user_id"]),
    handle: String(u["handle"]),
    count: Number(u["count"]) || 0,
    preview: String(u["preview"] ?? ""),
    at: time(u["at"]),
  }));
}

export function parseNotices(data: unknown): SystemNotice[] | null {
  if (!Array.isArray(data)) return null;
  const opt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
  return (data as Json[]).map((n) => ({
    id: Number(n["id"]),
    title: String(n["title"]),
    body: String(n["body"] ?? ""),
    titleZh: opt(n["title_zh"]),
    bodyZh: opt(n["body_zh"]),
    at: time(n["at"]),
  }));
}

export function createSupabaseFriendChat(sb: SupabaseClient): FriendChatClient {
  async function call<T>(
    fn: string,
    args: Record<string, unknown>,
    parse: (data: unknown) => T | null,
  ): Promise<ChatResult<T>> {
    try {
      const { data, error } = await sb.rpc(fn, args);
      if (error) return { ok: false, reason: errorReason(error) };
      if (data === null) return { ok: false, reason: "not-member" };
      const value = parse(data);
      return value === null ? { ok: false, reason: "unknown" } : { ok: true, value };
    } catch {
      return { ok: false, reason: "network" };
    }
  }
  async function act(fn: string, args: Record<string, unknown>): Promise<ChatResult<Json>> {
    const r = await call(fn, args, (d) => d as Json);
    if (!r.ok) return r;
    if (r.value["status"] === "ok") return r;
    const reason = FAILURES.find((f) => f === r.value["reason"]);
    return { ok: false, reason: reason ?? "unknown" };
  }
  function subscribe(name: string, filter: string | null, onChange: () => void, pollMs: number) {
    const channel = sb
      .channel(name)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "friend_messages",
          ...(filter === null ? {} : { filter }),
        },
        onChange,
      )
      .subscribe();
    const timer = setInterval(onChange, pollMs);
    return () => {
      clearInterval(timer);
      void sb.removeChannel(channel);
    };
  }
  return {
    async send(friendId, body) {
      const r = await act("friend_chat_send", { p_friend: friendId, p_body: body });
      return r.ok ? { ok: true, value: Number(r.value["id"]) } : r;
    },
    history: (friendId, afterId) =>
      call("friend_chat_history", { p_friend: friendId, p_after: afterId }, parseMessages),
    async report(messageId, reason) {
      const r = await act("friend_chat_report", { p_message: messageId, p_reason: reason });
      return r.ok ? { ok: true, value: null } : r;
    },
    unread: () => call("friend_chat_unread", {}, parseUnread),
    notices: () => call("system_notices_list", {}, parseNotices),
    // RLS sends a row only to its sender and recipient, so the friend's rows are the ones to the player.
    watch: (friendId, onChange) =>
      subscribe(`dm:${friendId}`, `sender=eq.${friendId}`, onChange, CHAT_POLL_MS),
    watchInbox: (onChange) => subscribe("dm-inbox", null, onChange, SOCIAL_POLL_MS),
  };
}
