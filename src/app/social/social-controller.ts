/**
 * `app/social/social-controller` — wires the social client to the UI's {@link SocialPort}
 * (`docs/design/26-social-friends-party-chat.md` §4): the friend lists, requests, blocks and the
 * presence heartbeat. Nothing here knows the sim or the lobby; the lobby's state reaches it as a
 * `status` callback.
 */

import {
  SOCIAL_HEARTBEAT_MS,
  type PresenceStatus,
  type SocialClient,
  type SocialFailure,
  type SocialLists,
} from "@/services/social";
import {
  SOCIAL_IDLE_STATE,
  type SocialMessage,
  type SocialPort,
  type SocialUiState,
} from "@/ui/settings";

export interface SocialControllerDeps {
  readonly client: SocialClient;
  readonly userId: () => Promise<string | null>;
  /** What friends see: in a run, in a lobby, or just online. */
  readonly status: () => PresenceStatus;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
  /** Join the lobby with this code (the co-op controller's `join`). */
  readonly joinLobby?: (code: string) => void;
  /** Register a callback for the tab closing; returns an unregister function. */
  readonly onPageHide?: (fn: () => void) => () => void;
}

export interface SocialController extends SocialPort {
  dispose(): void;
}

const FAILURE_MESSAGE: Readonly<Partial<Record<SocialFailure, SocialMessage>>> = {
  "not-found": "notFound",
  self: "self",
  "already-friends": "alreadyFriends",
  "rate-limited": "rateLimited",
  "too-many": "tooMany",
  expired: "inviteExpired",
  full: "inviteExpired",
  "not-open": "inviteExpired",
  network: "network",
};

const EMPTY: SocialLists = { friends: [], incoming: [], outgoing: [] };

export function createSocialController(deps: SocialControllerDeps): SocialController {
  const setTimer = deps.setTimer ?? ((fn, ms) => setInterval(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>));
  let state: SocialUiState = { ...SOCIAL_IDLE_STATE, available: true };
  const listeners = new Set<() => void>();
  let active = false;
  let unwatch: (() => void) | null = null;
  let beat: unknown = null;
  let unHide: (() => void) | null = null;
  let disposed = false;
  let epoch = 0;

  function publish(patch: Partial<SocialUiState>): void {
    state = { ...state, ...patch };
    for (const l of [...listeners]) l();
  }

  async function reload(): Promise<void> {
    const mine = epoch;
    const [lists, blocks, invites] = await Promise.all([
      deps.client.list(),
      deps.client.blocks(),
      deps.client.invites(),
    ]);
    if (disposed || mine !== epoch) return;
    const l = lists.ok ? lists.value : EMPTY;
    publish({
      friends: l.friends.map((f) => ({
        id: f.userId,
        handle: f.handle,
        presence: f.online ? (f.status ?? "online") : "offline",
      })),
      incoming: l.incoming.map((r) => ({ id: r.userId, handle: r.handle })),
      outgoing: l.outgoing.map((r) => ({ id: r.userId, handle: r.handle })),
      invites: invites.ok
        ? invites.value.map((i) => ({
            id: i.id,
            fromHandle: i.fromHandle,
            players: i.players,
            maxPlayers: i.maxPlayers,
            difficulty: i.difficulty,
          }))
        : [],
      blocked: blocks.ok ? blocks.value.map((b) => ({ id: b.userId, handle: b.handle })) : [],
      ...(lists.ok ? {} : { message: FAILURE_MESSAGE[lists.reason] ?? "failed" }),
    });
  }

  function pulse(): void {
    void deps.client.heartbeat(deps.status());
  }

  function stop(): void {
    active = false;
    epoch++;
    unwatch?.();
    unwatch = null;
    if (beat !== null) clearTimer(beat);
    beat = null;
    unHide?.();
    unHide = null;
  }

  function start(): void {
    if (active) return;
    active = true;
    unwatch = deps.client.watch(() => void reload());
    pulse();
    beat = setTimer(pulse, SOCIAL_HEARTBEAT_MS);
    unHide = deps.onPageHide?.(() => void deps.client.goOffline()) ?? null;
  }

  async function act<T>(
    call: () => Promise<{ ok: true; value: T } | { ok: false; reason: SocialFailure }>,
    success: SocialMessage | null | ((value: T) => SocialMessage | null),
    failures: Readonly<Partial<Record<SocialFailure, SocialMessage>>> = FAILURE_MESSAGE,
  ): Promise<void> {
    if (state.busy) return;
    publish({ busy: true, message: null });
    const r = await call();
    if (disposed) return;
    publish({
      busy: false,
      message: r.ok
        ? typeof success === "function"
          ? success(r.value)
          : success
        : (failures[r.reason] ?? "failed"),
    });
    await reload();
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh() {
      void (async () => {
        const id = await deps.userId();
        if (disposed) return;
        if (id === null) {
          if (active) void deps.client.goOffline();
          stop();
          publish({ ...SOCIAL_IDLE_STATE, available: true });
          return;
        }
        const profile = await deps.client.ensureProfile();
        if (disposed) return;
        if (!profile.ok) {
          stop();
          publish({
            ...SOCIAL_IDLE_STATE,
            available: true,
            signedIn: true,
            hasHandle: profile.reason !== "no-profile",
            message:
              profile.reason === "no-profile"
                ? null
                : (FAILURE_MESSAGE[profile.reason] ?? "failed"),
          });
          return;
        }
        publish({
          signedIn: true,
          hasHandle: true,
          handle: profile.value.handle,
          friendCode: profile.value.friendCode,
        });
        start();
        await reload();
      })();
    },
    addFriend(target) {
      const t = target.trim();
      if (t === "") return;
      void act(
        () => deps.client.request(t),
        (result) => (result === "accepted" ? "nowFriends" : "requestSent"),
      );
    },
    accept: (id) => void act(() => deps.client.respond(id, true), "nowFriends"),
    decline: (id) => void act(() => deps.client.respond(id, false), null),
    remove: (id) => void act(() => deps.client.remove(id), null),
    block: (id) => void act(() => deps.client.block(id), null),
    unblock: (id) => void act(() => deps.client.unblock(id), null),
    acceptInvite(id) {
      void act(async () => {
        const r = await deps.client.resolveInvite(id, true);
        if (r.ok && r.value !== null) deps.joinLobby?.(r.value.code);
        return r;
      }, null);
    },
    declineInvite: (id) => void act(() => deps.client.resolveInvite(id, false), null),
    regenerateCode() {
      void act(
        async () => {
          const r = await deps.client.regenerateCode();
          if (r.ok) publish({ friendCode: r.value });
          return r;
        },
        "codeChanged",
        // The server allows one change a day (`0009_friend_code_first_change.sql`).
        { ...FAILURE_MESSAGE, "rate-limited": "codeTooSoon" },
      );
    },
    dismissMessage() {
      publish({ message: null });
    },
    dispose() {
      disposed = true;
      if (active) void deps.client.goOffline();
      stop();
      listeners.clear();
    },
  };
}
