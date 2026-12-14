/**
 * `app/chat/chat-controller` — wires the chat client to the UI's {@link ChatPort}
 * (`docs/design/26-social-friends-party-chat.md` §4): follows the co-op lobby, loads and polls
 * messages, hides muted and blocked players, and sends. Nothing here touches the sim.
 */

import {
  cleanChatBody,
  CHAT_MAX_LENGTH,
  type ChatClient,
  type ChatFailure,
  type ChatMessage,
} from "@/services/social";
import {
  CHAT_IDLE_STATE,
  type ChatError,
  type ChatLineView,
  type ChatPort,
  type ChatUiState,
} from "@/ui/settings";

export interface ChatControllerDeps {
  readonly client: ChatClient;
  /** The current lobby's id, or `null`. */
  readonly lobbyId: () => string | null;
  /** Called when the lobby may have changed (the coop state's subscribe). */
  readonly subscribeLobby: (fn: () => void) => () => void;
  readonly userId: () => Promise<string | null>;
  /** Ids the player blocked, from the friends controller. */
  readonly blockedIds: () => ReadonlySet<string>;
  /** Block on the server (the friends controller's `block`). */
  readonly blockUser: (userId: string) => void;
  readonly storage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
  readonly now?: () => number;
}

export interface ChatController extends ChatPort {
  dispose(): void;
}

const STORAGE_KEY = "horden-chat-enabled";
/** Lines kept in memory for the lobby window. */
const KEEP = 100;

const ERROR_FOR: Readonly<Partial<Record<ChatFailure, ChatError>>> = {
  "rate-limited": "rateLimited",
  duplicate: "duplicate",
  "too-long": "tooLong",
  "bad-body": "empty",
  banned: "banned",
  network: "network",
};

export function createChatController(deps: ChatControllerDeps): ChatController {
  const now = deps.now ?? (() => Date.now());
  let enabled = deps.storage?.getItem(STORAGE_KEY) !== "off";
  let state: ChatUiState = { ...CHAT_IDLE_STATE, available: true, enabled };
  const listeners = new Set<() => void>();
  let me: string | null = null;
  let raw: (ChatMessage & { readonly seenAt: number })[] = [];
  const muted = new Set<string>();
  let lobbyId: string | null = null;
  let unwatch: (() => void) | null = null;
  let loading = false;
  let again = false;
  let disposed = false;
  let epoch = 0;

  function lines(): ChatLineView[] {
    const blocked = deps.blockedIds();
    return raw
      .filter((m) => !muted.has(m.userId) && !blocked.has(m.userId))
      .map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.name,
        body: m.body,
        mine: m.userId === me,
        at: m.seenAt,
      }));
  }

  function publish(patch: Partial<ChatUiState> = {}): void {
    state = { ...state, ...patch, enabled, lobbyId, lines: lines() };
    for (const l of [...listeners]) l();
  }

  async function load(): Promise<void> {
    if (lobbyId === null) return;
    if (loading) {
      again = true;
      return;
    }
    loading = true;
    const mine = epoch;
    const id = lobbyId;
    const after = raw.length === 0 ? 0 : (raw[raw.length - 1]?.id ?? 0);
    const r = await deps.client.history(id, after);
    loading = false;
    if (disposed || mine !== epoch) return;
    if (r.ok && r.value.length > 0) {
      const t = now();
      raw = [...raw, ...r.value.map((m) => ({ ...m, seenAt: t }))].slice(-KEEP);
      publish();
    }
    if (again) {
      again = false;
      void load();
    }
  }

  function follow(): void {
    const next = deps.lobbyId();
    if (next === lobbyId) {
      publish();
      return;
    }
    epoch++;
    unwatch?.();
    unwatch = null;
    raw = [];
    loading = false;
    again = false;
    lobbyId = next;
    publish({ error: null });
    if (next !== null) {
      void deps.userId().then((id) => {
        me = id;
        publish();
      });
      unwatch = deps.client.watch(next, () => void load());
      void load();
    }
  }
  const unsubscribeLobby = deps.subscribeLobby(follow);
  follow();

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send(text) {
      if (lobbyId === null || state.sending || !enabled) return;
      const body = cleanChatBody(text);
      if (body === "") {
        publish({ error: "empty" });
        return;
      }
      if (body.length > CHAT_MAX_LENGTH) {
        publish({ error: "tooLong" });
        return;
      }
      const mine = epoch;
      publish({ sending: true, error: null });
      void deps.client.send(lobbyId, body).then((r) => {
        if (disposed || mine !== epoch) return;
        publish({ sending: false, error: r.ok ? null : (ERROR_FOR[r.reason] ?? "failed") });
        if (r.ok) void load();
      });
    },
    mute(userId) {
      muted.add(userId);
      publish();
    },
    unmute(userId) {
      muted.delete(userId);
      publish();
    },
    block(userId) {
      deps.blockUser(userId);
      muted.add(userId);
      publish();
    },
    report(messageId, reason) {
      void deps.client.report(messageId, reason).then((r) => {
        if (disposed) return;
        publish({ error: r.ok ? "reported" : (ERROR_FOR[r.reason] ?? "failed") });
      });
    },
    setEnabled(on) {
      enabled = on;
      deps.storage?.setItem(STORAGE_KEY, on ? "on" : "off");
      publish();
    },
    dismissError() {
      publish({ error: null });
    },
    dispose() {
      disposed = true;
      unsubscribeLobby();
      unwatch?.();
      listeners.clear();
    },
  };
}
