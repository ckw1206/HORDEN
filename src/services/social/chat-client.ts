/**
 * `services/social/chat-client` — lobby chat (`backend/migrations/0006_lobby_chat.sql`,
 * `docs/design/26-social-friends-party-chat.md` §3.3). The UI and the app controller know only
 * {@link ChatClient}; `supabase-chat.ts` is the adapter and {@link MemoryChatServer} the test double.
 * Chat is not part of the sim and not on the lockstep transport.
 */

import type { Unsubscribe } from "./social-client";

export const CHAT_MAX_LENGTH = 200;

export interface ChatMessage {
  readonly id: number;
  readonly userId: string;
  readonly name: string;
  readonly body: string;
  /** Epoch milliseconds. */
  readonly at: number;
}

export type ChatFailure =
  | "unauthenticated"
  | "not-member"
  | "banned"
  | "bad-body"
  | "too-long"
  | "rate-limited"
  | "duplicate"
  | "not-found"
  | "self"
  | "bad-reason"
  /** The server has no such call yet (its migration is not applied). */
  | "unavailable"
  | "network"
  | "unknown";

export type ChatResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: ChatFailure };

export type ReportReason = "abuse" | "spam" | "other";

export interface ChatClient {
  /** Returns the new message id. */
  send(lobbyId: string, body: string): Promise<ChatResult<number>>;
  /** Messages after `afterId` (the last 50 at most), oldest first. Messages from blocked players are left out. */
  history(lobbyId: string, afterId: number): Promise<ChatResult<readonly ChatMessage[]>>;
  report(messageId: number, reason: ReportReason): Promise<ChatResult<null>>;
  /** Call `onChange` when the lobby may have a new message; the caller then calls `history`. */
  watch(lobbyId: string, onChange: () => void): Unsubscribe;
}

/** Control, zero-width and bidi characters. */
/* eslint-disable no-control-regex -- stripping control characters is the point */
const STRIP = new RegExp(
  "[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u2064\\ufeff]",
  "g",
);
/* eslint-enable no-control-regex */

/** What the server stores for a typed message: plain text, whitespace collapsed. May be empty or too long. */
export function cleanChatBody(input: string): string {
  return input.replace(STRIP, "").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------------------------
// In-memory double
// ---------------------------------------------------------------------------------------------

interface Row extends ChatMessage {
  readonly lobbyId: string;
}

export interface MemoryChatOptions {
  readonly now?: () => number;
  /** Is this user in this lobby. */
  readonly isMember: (lobbyId: string, userId: string) => boolean;
  /** Has either user blocked the other. */
  readonly isBlocked?: (a: string, b: string) => boolean;
  readonly nameOf: (lobbyId: string, userId: string) => string;
}

/** One shared "server"; each player gets a {@link ChatClient} view via {@link MemoryChatServer.as}. */
export class MemoryChatServer {
  private readonly rows: Row[] = [];
  private readonly reports: {
    reporter: string;
    reported: string;
    reason: ReportReason;
    body: string;
  }[] = [];
  private readonly watchers = new Set<{ lobbyId: string; fn: () => void }>();
  private seq = 0;
  private readonly now: () => number;

  constructor(private readonly opts: MemoryChatOptions) {
    this.now = opts.now ?? (() => Date.now());
  }

  get reported(): readonly {
    reporter: string;
    reported: string;
    reason: ReportReason;
    body: string;
  }[] {
    return this.reports;
  }

  as(userId: string): ChatClient {
    return {
      send: (lobbyId, raw) => {
        if (!this.opts.isMember(lobbyId, userId)) return Promise.resolve(bad("not-member"));
        const body = cleanChatBody(raw);
        if (body === "") return Promise.resolve(bad("bad-body"));
        if (body.length > CHAT_MAX_LENGTH) return Promise.resolve(bad("too-long"));
        const t = this.now();
        const mine = this.rows.filter((r) => r.userId === userId);
        if (
          mine.filter((r) => r.at > t - 10_000).length >= 6 ||
          mine.filter((r) => r.at > t - 60_000).length >= 40
        ) {
          return Promise.resolve(bad("rate-limited"));
        }
        if (
          mine.filter((r) => r.lobbyId === lobbyId && r.body === body && r.at > t - 30_000)
            .length >= 2
        ) {
          return Promise.resolve(bad("duplicate"));
        }
        const id = ++this.seq;
        this.rows.push({
          id,
          lobbyId,
          userId,
          name: this.opts.nameOf(lobbyId, userId),
          body,
          at: t,
        });
        for (const w of [...this.watchers]) if (w.lobbyId === lobbyId) w.fn();
        return Promise.resolve({ ok: true, value: id } as const);
      },
      history: (lobbyId, afterId) => {
        if (!this.opts.isMember(lobbyId, userId)) return Promise.resolve(bad("not-member"));
        const rows = this.rows
          .filter(
            (r) =>
              r.lobbyId === lobbyId &&
              r.id > afterId &&
              !(this.opts.isBlocked?.(userId, r.userId) ?? false),
          )
          .slice(-50)
          .map((r) => ({ id: r.id, userId: r.userId, name: r.name, body: r.body, at: r.at }));
        return Promise.resolve({ ok: true, value: rows } as const);
      },
      report: (messageId, reason) => {
        const row = this.rows.find((r) => r.id === messageId);
        if (row === undefined || !this.opts.isMember(row.lobbyId, userId))
          return Promise.resolve(bad("not-found"));
        if (row.userId === userId) return Promise.resolve(bad("self"));
        this.reports.push({ reporter: userId, reported: row.userId, reason, body: row.body });
        return Promise.resolve({ ok: true, value: null } as const);
      },
      watch: (lobbyId, onChange) => {
        const w = { lobbyId, fn: onChange };
        this.watchers.add(w);
        return () => void this.watchers.delete(w);
      },
    };
  }
}

function bad(reason: ChatFailure): { readonly ok: false; readonly reason: ChatFailure } {
  return { ok: false, reason };
}
