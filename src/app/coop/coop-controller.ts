/**
 * `app/coop/coop-controller` — wires the lobby client and the WebRTC transport to the UI's
 * {@link CoopPort} (`docs/design/17-backend-and-services.md` co-op amendment). L6.
 *
 * Flow: create or join a lobby, ready up, the host starts, then every player opens a WebRTC mesh over
 * the lobby's signalling room. When every other member's link is open the controller reports `ready`
 * and hands the transport and roster to `onSessionReady` (the lockstep layer, a later phase). Nothing
 * here knows the sim: a lobby is a roster, a seed and a transport.
 */

import {
  normalizeCode,
  WebRtcTransport,
  relayRtcConfiguration,
  type CoopBackend,
  type IceConfig,
  type LobbyClient,
  type LobbyFailure,
  type LobbySnapshot,
  type PeerTransport,
  type RelayFailure,
  type RtcConnectionLike,
  LOBBY_HEARTBEAT_MS,
} from "@/services/net";
import type { SocialClient } from "@/services/social";
import {
  COOP_IDLE_STATE,
  type CoopCreateOptions,
  type CoopMessage,
  type CoopPort,
  type CoopUiState,
} from "@/ui/settings";

/** What the lockstep layer receives once every player is connected to every other. */
export interface CoopSession {
  readonly lobby: LobbySnapshot["lobby"];
  readonly members: LobbySnapshot["members"];
  /** Index into `members` (their slot) for this player. */
  readonly localSlot: number;
  readonly transport: PeerTransport;
}

export interface CoopControllerDeps {
  readonly backend: CoopBackend;
  readonly userId: () => Promise<string | null>;
  readonly contentVersion: string;
  /** The name other players see: the leaderboard name, else a default. */
  readonly displayName: () => string;
  /** The hero selected in the Camp. */
  readonly creatureId: () => string;
  /** Friends, so the lobby can invite online ones; absent without a social backend. */
  readonly social?: SocialClient;
  readonly createConnection?: () => RtcConnectionLike;
  /** Called once per started lobby when every link is open. */
  readonly onSessionReady?: (session: CoopSession) => void;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
  readonly log?: (entry: Record<string, unknown>) => void;
}

export interface CoopController extends CoopPort {
  dispose(): void;
}

const FAILURE_MESSAGE: Readonly<Partial<Record<LobbyFailure, CoopMessage>>> = {
  "bad-name": "badName",
  "not-found": "notFound",
  started: "started",
  "version-mismatch": "versionMismatch",
  full: "full",
  "rate-limited": "rateLimited",
  "too-few": "tooFew",
  "not-ready": "notReady",
  network: "network",
};

const RELAY_MESSAGE: Readonly<Record<RelayFailure, CoopMessage>> = {
  "not-configured": "relayNotConfigured",
  unauthenticated: "relayAuth",
  "not-member": "relayNotMember",
  missing: "relayMissing",
  network: "relayUnavailable",
};

export function webRtcSupported(): boolean {
  return typeof RTCPeerConnection === "function";
}

export function createCoopController(deps: CoopControllerDeps): CoopController {
  const setTimer = deps.setTimer ?? ((fn, ms) => setInterval(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>));
  const lobby: LobbyClient = deps.backend.lobby;
  const supported = deps.createConnection !== undefined || webRtcSupported();
  /**
   * Every connection is relay-only: TURN servers with short-lived credentials and
   * `iceTransportPolicy: "relay"`. There is no direct or STUN path, by design (D-690).
   */
  const makeConnection =
    (ice: IceConfig): (() => RtcConnectionLike) =>
    () =>
      deps.createConnection?.() ??
      (new RTCPeerConnection(relayRtcConfiguration(ice)) as unknown as RtcConnectionLike);

  let state: CoopUiState = { ...COOP_IDLE_STATE, available: true, supported };
  const listeners = new Set<() => void>();
  let me: string | null = null;
  let snapshot: LobbySnapshot | null = null;
  let unwatch: (() => void) | null = null;
  let heartbeat: unknown = null;
  let transport: WebRtcTransport | null = null;
  let connected = new Set<string>();
  let reported = false;
  let opening = false;
  let relayFailed = false;
  let disposed = false;
  let friends: readonly { id: string; handle: string }[] = [];
  const invited = new Set<string>();
  let friendsAt = 0;
  /** Bumps on every lobby change of identity so a late reply for an old lobby is ignored. */
  let epoch = 0;

  function publish(patch: Partial<CoopUiState>): void {
    state = { ...state, ...patch };
    for (const l of [...listeners]) l();
  }

  function view(): Partial<CoopUiState> {
    if (snapshot === null) {
      return {
        lobbyId: null,
        code: null,
        isHost: false,
        members: [],
        canStart: false,
        phase: "idle",
        invitable: [],
      };
    }
    const { lobby: info, members } = snapshot;
    const starting = info.status === "started";
    const others = members.filter((m) => m.userId !== me);
    const allLinked = others.every((m) => connected.has(m.userId));
    const phase = !starting ? "lobby" : allLinked && reported ? "ready" : "connecting";
    return {
      phase,
      lobbyId: info.id,
      code: info.code,
      isHost: info.hostId === me,
      maxPlayers: info.maxPlayers,
      difficulty: info.difficulty,
      members: members.map((m) => ({
        slot: m.slot,
        name: m.displayName,
        heroId: m.creatureId,
        ready: m.ready,
        isMe: m.userId === me,
        isHost: m.userId === info.hostId,
        connected: m.userId === me || connected.has(m.userId),
      })),
      invitable: friends
        .filter((f) => !members.some((m) => m.userId === f.id))
        .map((f) => ({ id: f.id, handle: f.handle, invited: invited.has(f.id) })),
      canStart:
        info.hostId === me &&
        info.status === "open" &&
        members.length >= 2 &&
        members.every((m) => m.ready),
    };
  }

  /** Online friends who are not in a run, for the invite list. At most every 10 s. */
  function loadFriends(force = false): void {
    const social = deps.social;
    if (social === undefined || snapshot === null) return;
    const now = Date.now();
    if (!force && now - friendsAt < 10_000) return;
    friendsAt = now;
    const mine = epoch;
    void social.list().then((r) => {
      if (disposed || mine !== epoch || !r.ok) return;
      friends = r.value.friends
        .filter((f) => f.online && f.status !== "in-run")
        .map((f) => ({ id: f.userId, handle: f.handle }));
      publish({ invitable: view().invitable ?? [] });
    });
  }

  function stopSession(): void {
    unwatch?.();
    unwatch = null;
    if (heartbeat !== null) clearTimer(heartbeat);
    heartbeat = null;
    transport?.close();
    transport = null;
    connected = new Set();
    reported = false;
    opening = false;
    relayFailed = false;
  }

  function reset(message: CoopMessage | null): void {
    epoch++;
    stopSession();
    snapshot = null;
    friends = [];
    invited.clear();
    friendsAt = 0;
    publish({ ...view(), message });
  }

  function openTransport(): void {
    if (transport !== null || opening || relayFailed || snapshot === null || me === null) return;
    const id = snapshot.lobby.id;
    const mine = epoch;
    const self = me;
    opening = true;
    // Fetch short-lived TURN credentials first. If the relay is unreachable the session fails
    // clearly; it never falls back to a direct link, which would show players each other's IP.
    void deps.backend.relay(id).then((result) => {
      opening = false;
      if (disposed || mine !== epoch || snapshot === null) return;
      if (!result.ok) {
        relayFailed = true;
        deps.log?.({ event: "relay-unavailable", reason: result.reason });
        publish({ message: RELAY_MESSAGE[result.reason] });
        return;
      }
      startTransport(id, self, result.config);
    });
  }

  function startTransport(id: string, self: string, ice: IceConfig): void {
    const t = new WebRtcTransport({
      signaling: deps.backend.openSignaling(id, self),
      createConnection: makeConnection(ice),
      relayOnly: true,
      ...(deps.setTimer === undefined ? {} : { setTimer: deps.setTimer }),
      ...(deps.clearTimer === undefined ? {} : { clearTimer: deps.clearTimer }),
      ...(deps.log === undefined ? {} : { log: deps.log }),
    });
    transport = t;
    t.onPeer((peer, s) => {
      if (s === "open") connected.add(peer);
      else {
        connected.delete(peer);
        const wasMember = snapshot?.members.some((m) => m.userId === peer) === true;
        if (wasMember && !reported) publish({ message: "connectFailed" });
      }
      check();
    });
    for (const p of t.peers()) connected.add(p);
  }

  function check(): void {
    if (snapshot === null || me === null || transport === null) return;
    const others = snapshot.members.filter((m) => m.userId !== me);
    if (!reported && others.every((m) => connected.has(m.userId))) {
      reported = true;
      const localSlot = snapshot.members.find((m) => m.userId === me)?.slot ?? 0;
      deps.onSessionReady?.({
        lobby: snapshot.lobby,
        members: snapshot.members,
        localSlot,
        transport,
      });
    }
    publish(view());
  }

  function adopt(next: LobbySnapshot): void {
    snapshot = next;
    if (next.lobby.status === "open") loadFriends();
    if (next.lobby.status === "started") openTransport();
    publish({ ...view(), message: state.message });
    check();
  }

  function begin(id: string): void {
    const mine = ++epoch;
    unwatch?.();
    unwatch = lobby.watch(id, () => {
      void lobby.get(id).then((s) => {
        if (disposed || mine !== epoch) return;
        if (s === null || s.lobby.status === "closed") {
          // The host left or we were removed.
          reset(snapshot?.lobby.hostId === me ? null : "lobbyClosed");
          void lobby.leave();
          return;
        }
        if (s.lobby.status === "started" || snapshot !== null) adopt(s);
      });
    });
    if (heartbeat !== null) clearTimer(heartbeat);
    heartbeat = setTimer(() => void lobby.touch(id), LOBBY_HEARTBEAT_MS);
  }

  async function run(call: () => ReturnType<LobbyClient["create"]>): Promise<void> {
    if (state.phase === "busy") return;
    publish({ phase: "busy", message: null });
    const was = epoch;
    const result = await call();
    if (disposed || was !== epoch) return;
    if (!result.ok) {
      publish({
        phase: snapshot === null ? "idle" : (view().phase ?? "idle"),
        message: FAILURE_MESSAGE[result.reason] ?? "failed",
      });
      return;
    }
    stopSession();
    connected = new Set();
    snapshot = result.snapshot;
    begin(result.snapshot.lobby.id);
    adopt(result.snapshot);
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh() {
      void deps.userId().then((id) => {
        if (disposed) return;
        me = id;
        publish({ signedIn: id !== null, ...(id === null && snapshot !== null ? view() : {}) });
        if (id === null && snapshot !== null) reset(null);
      });
    },
    create(options: CoopCreateOptions) {
      void run(() =>
        lobby.create({
          displayName: deps.displayName(),
          creatureId: deps.creatureId(),
          modeId: "survival",
          difficulty: options.difficulty,
          contentVersion: deps.contentVersion,
          maxPlayers: options.maxPlayers,
        }),
      );
    },
    join(code) {
      const normal = normalizeCode(code);
      if (normal === null) {
        publish({ message: "notFound" });
        return;
      }
      void run(() =>
        lobby.join({
          code: normal,
          displayName: deps.displayName(),
          creatureId: deps.creatureId(),
          contentVersion: deps.contentVersion,
        }),
      );
    },
    setReady(ready) {
      if (snapshot === null || snapshot.lobby.status !== "open") return;
      const id = snapshot.lobby.id;
      void lobby.setReady(id, ready, deps.creatureId()).then((r) => {
        if (disposed) return;
        if (r.ok) adopt(r.snapshot);
        else publish({ message: FAILURE_MESSAGE[r.reason] ?? "failed" });
      });
    },
    start() {
      if (snapshot === null || !state.canStart) return;
      void lobby.start(snapshot.lobby.id).then((r) => {
        if (disposed) return;
        if (r.ok) adopt(r.snapshot);
        else publish({ message: FAILURE_MESSAGE[r.reason] ?? "failed" });
      });
    },
    invite(friendId) {
      const social = deps.social;
      if (social === undefined || snapshot === null || snapshot.lobby.status !== "open") return;
      invited.add(friendId);
      publish({ invitable: view().invitable ?? [] });
      void social.invite(snapshot.lobby.id, friendId).then((r) => {
        if (disposed || r.ok) return;
        invited.delete(friendId);
        publish({ invitable: view().invitable ?? [], message: "inviteFailed" });
        loadFriends(true);
      });
    },
    leave() {
      reset(null);
      void lobby.leave();
    },
    dismissMessage() {
      publish({ message: null });
    },
    dispose() {
      disposed = true;
      const inLobby = snapshot !== null;
      stopSession();
      if (inLobby) void lobby.leave();
      listeners.clear();
    },
  };
}
