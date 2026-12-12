/**
 * `services/net/lobby-client` — the lobby calls the co-op UI makes (`backend/migrations/0003_lobbies.sql`).
 * The UI and the app controller know only {@link LobbyClient}; `supabase-coop.ts` is the one adapter
 * and {@link MemoryLobbyServer} is the double tests use. The server owns the rules (capacity, ready,
 * version match, host-only start); the double repeats them so controller tests mean something.
 */

import type { PeerId, Unsubscribe } from "./peer-transport";

export type LobbyMode = "survival" | "defense";
export type LobbyDifficulty = "Easy" | "Normal" | "Hard";
export type LobbyStatus = "open" | "started" | "closed";

export interface LobbyInfo {
  readonly id: string;
  readonly code: string;
  readonly hostId: PeerId;
  readonly modeId: LobbyMode;
  readonly difficulty: LobbyDifficulty;
  /** The shared run seed, as the decimal text the server stores. */
  readonly seed: string;
  readonly contentVersion: string;
  readonly maxPlayers: number;
  readonly status: LobbyStatus;
}

export interface LobbyMember {
  readonly userId: PeerId;
  readonly slot: number;
  readonly displayName: string;
  readonly creatureId: string;
  readonly ready: boolean;
}

export interface LobbySnapshot {
  readonly lobby: LobbyInfo;
  /** Ordered by slot. */
  readonly members: readonly LobbyMember[];
}

export type LobbyFailure =
  | "unauthenticated"
  | "bad-name"
  | "bad-setup"
  | "rate-limited"
  | "busy"
  | "not-found"
  | "started"
  | "version-mismatch"
  | "full"
  | "not-open"
  | "not-member"
  | "not-host"
  | "too-few"
  | "not-ready"
  | "network"
  | "unknown";

export type LobbyResult =
  | { readonly ok: true; readonly snapshot: LobbySnapshot }
  | { readonly ok: false; readonly reason: LobbyFailure };

export interface CreateLobbyArgs {
  readonly displayName: string;
  readonly creatureId: string;
  readonly modeId: LobbyMode;
  readonly difficulty: LobbyDifficulty;
  readonly contentVersion: string;
  readonly maxPlayers: number;
}

export interface JoinLobbyArgs {
  readonly code: string;
  readonly displayName: string;
  readonly creatureId: string;
  readonly contentVersion: string;
}

export interface LobbyClient {
  create(args: CreateLobbyArgs): Promise<LobbyResult>;
  join(args: JoinLobbyArgs): Promise<LobbyResult>;
  /** Leave (or, for the host, close) whatever lobby the caller is in. Never throws. */
  leave(): Promise<void>;
  setReady(lobbyId: string, ready: boolean, creatureId: string | null): Promise<LobbyResult>;
  /** Host only. */
  start(lobbyId: string): Promise<LobbyResult>;
  /** `null` when the caller is not a member (or the lobby is gone). */
  get(lobbyId: string): Promise<LobbySnapshot | null>;
  /** Heartbeat. Best effort. */
  touch(lobbyId: string): Promise<void>;
  /** Call `onChange` whenever the lobby may have changed; the caller then calls `get`. */
  watch(lobbyId: string, onChange: () => void): Unsubscribe;
}

/** The join code alphabet: no 0/O/1/I, so a code read aloud survives. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Upper-case and strip spaces and dashes a player might type. `null` when it cannot be a code. */
export function normalizeCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, "").toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

/** The code shown as `ABC-DEF`. */
export function formatCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;
}

// ---------------------------------------------------------------------------------------------
// In-memory double
// ---------------------------------------------------------------------------------------------

interface MutableLobby {
  info: LobbyInfo;
  members: LobbyMember[];
}

/** One shared "server"; each player gets a {@link LobbyClient} view via {@link MemoryLobbyServer.as}. */
export class MemoryLobbyServer {
  private readonly lobbies = new Map<string, MutableLobby>();
  private readonly watchers = new Map<string, Set<() => void>>();
  private nextId = 1;
  private codeSeq = 0;

  /** The client a signed-in player `userId` would hold. */
  as(userId: PeerId): LobbyClient {
    return {
      create: (a) => Promise.resolve(this.create(userId, a)),
      join: (a) => Promise.resolve(this.join(userId, a)),
      leave: () => {
        this.leave(userId);
        return Promise.resolve();
      },
      setReady: (id, ready, creature) =>
        Promise.resolve(this.setReady(userId, id, ready, creature)),
      start: (id) => Promise.resolve(this.start(userId, id)),
      get: (id) => Promise.resolve(this.snapshotFor(userId, id)),
      touch: () => Promise.resolve(),
      watch: (id, onChange) => {
        const set = this.watchers.get(id) ?? new Set();
        set.add(onChange);
        this.watchers.set(id, set);
        return () => set.delete(onChange);
      },
    };
  }

  private snap(l: MutableLobby): LobbySnapshot {
    return { lobby: l.info, members: [...l.members].sort((a, b) => a.slot - b.slot) };
  }

  private snapshotFor(user: PeerId, id: string): LobbySnapshot | null {
    const l = this.lobbies.get(id);
    return l !== undefined && l.members.some((m) => m.userId === user) ? this.snap(l) : null;
  }

  private changed(id: string): void {
    for (const w of [...(this.watchers.get(id) ?? [])]) w();
  }

  private reject(reason: LobbyFailure): LobbyResult {
    return { ok: false, reason };
  }

  private validName(name: string): boolean {
    const n = name.trim();
    return n.length >= 1 && n.length <= 24 && !/[<>&"'\\]/.test(n);
  }

  private create(user: PeerId, a: CreateLobbyArgs): LobbyResult {
    if (!this.validName(a.displayName)) return this.reject("bad-name");
    if (a.maxPlayers < 2 || a.maxPlayers > 4 || a.contentVersion === "")
      return this.reject("bad-setup");
    this.leave(user);
    const id = `lobby-${this.nextId++}`;
    let code = "";
    for (let i = 0, n = ++this.codeSeq * 7919; i < 6; i++, n = Math.floor(n / 3) + 11) {
      code += CODE_ALPHABET[(n + i * 5) % CODE_ALPHABET.length]!;
    }
    const info: LobbyInfo = {
      id,
      code,
      hostId: user,
      modeId: a.modeId,
      difficulty: a.difficulty,
      seed: String(1000 + this.nextId),
      contentVersion: a.contentVersion,
      maxPlayers: a.maxPlayers,
      status: "open",
    };
    const l: MutableLobby = {
      info,
      members: [
        {
          userId: user,
          slot: 0,
          displayName: a.displayName.trim(),
          creatureId: a.creatureId,
          ready: false,
        },
      ],
    };
    this.lobbies.set(id, l);
    return { ok: true, snapshot: this.snap(l) };
  }

  private join(user: PeerId, a: JoinLobbyArgs): LobbyResult {
    if (!this.validName(a.displayName)) return this.reject("bad-name");
    const code = normalizeCode(a.code);
    const l = [...this.lobbies.values()].find(
      (x) => x.info.code === code && x.info.status !== "closed",
    );
    if (l === undefined) return this.reject("not-found");
    if (l.info.status === "started") return this.reject("started");
    if (l.info.contentVersion !== a.contentVersion) return this.reject("version-mismatch");
    if (l.members.some((m) => m.userId === user)) return { ok: true, snapshot: this.snap(l) };
    let slot = 0;
    while (l.members.some((m) => m.slot === slot)) slot++;
    if (slot >= l.info.maxPlayers) return this.reject("full");
    this.leave(user);
    l.members.push({
      userId: user,
      slot,
      displayName: a.displayName.trim(),
      creatureId: a.creatureId,
      ready: false,
    });
    this.changed(l.info.id);
    return { ok: true, snapshot: this.snap(l) };
  }

  private leave(user: PeerId): void {
    for (const l of this.lobbies.values()) {
      if (!l.members.some((m) => m.userId === user)) continue;
      if (l.info.hostId === user) l.info = { ...l.info, status: "closed" };
      l.members = l.members.filter((m) => m.userId !== user);
      this.changed(l.info.id);
    }
  }

  private setReady(user: PeerId, id: string, ready: boolean, creature: string | null): LobbyResult {
    const l = this.lobbies.get(id);
    if (l === undefined || l.info.status !== "open") return this.reject("not-open");
    const i = l.members.findIndex((m) => m.userId === user);
    if (i < 0) return this.reject("not-member");
    l.members[i] = { ...l.members[i]!, ready, creatureId: creature ?? l.members[i]!.creatureId };
    this.changed(id);
    return { ok: true, snapshot: this.snap(l) };
  }

  private start(user: PeerId, id: string): LobbyResult {
    const l = this.lobbies.get(id);
    if (l === undefined || l.info.hostId !== user) return this.reject("not-host");
    if (l.info.status !== "open") return this.reject("not-open");
    if (l.members.length < 2) return this.reject("too-few");
    if (l.members.some((m) => !m.ready)) return this.reject("not-ready");
    l.info = { ...l.info, status: "started" };
    this.changed(id);
    return { ok: true, snapshot: this.snap(l) };
  }
}
