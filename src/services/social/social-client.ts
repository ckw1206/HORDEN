/**
 * `services/social/social-client` — the friends calls the UI makes (`backend/migrations/0004_friends.sql`,
 * `docs/design/26-social-friends-party-chat.md`). The UI and the app controller know only
 * {@link SocialClient}; `supabase-social.ts` is the one adapter and {@link MemorySocialServer} is the
 * double tests use. The server owns every rule; the double repeats them so controller tests mean something.
 */

export type Unsubscribe = () => void;
export type PresenceStatus = "online" | "in-lobby" | "in-run";

export interface FriendEntry {
  readonly userId: string;
  readonly handle: string;
  readonly online: boolean;
  /** `null` when offline: presence is hidden. */
  readonly status: PresenceStatus | null;
}
export interface RequestEntry {
  readonly userId: string;
  readonly handle: string;
}
export interface BlockEntry {
  readonly userId: string;
  /** `null` when the blocked player has left the boards. */
  readonly handle: string | null;
}
/** A lobby invite waiting for the caller. */
export interface InviteEntry {
  readonly id: string;
  readonly fromHandle: string;
  readonly modeId: string;
  readonly difficulty: string;
  readonly players: number;
  readonly maxPlayers: number;
}
export interface SocialLists {
  readonly friends: readonly FriendEntry[];
  readonly incoming: readonly RequestEntry[];
  readonly outgoing: readonly RequestEntry[];
}
export interface SocialProfile {
  readonly handle: string;
  /** Eight characters, no separator. */
  readonly friendCode: string;
}

export type SocialFailure =
  | "unauthenticated"
  | "no-profile"
  | "not-found"
  | "self"
  | "already-friends"
  | "rate-limited"
  | "too-many"
  | "bad-status"
  | "not-member"
  | "not-open"
  | "full"
  | "not-friends"
  | "offline"
  | "already-in"
  | "expired"
  | "network"
  | "unknown";

export type SocialResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: SocialFailure };

export interface SocialClient {
  /** Create the social profile (needs a leaderboard handle). */
  ensureProfile(): Promise<SocialResult<SocialProfile>>;
  regenerateCode(): Promise<SocialResult<string>>;
  /** By exact handle or friend code. A crossed request is accepted at once. */
  request(target: string): Promise<SocialResult<"pending" | "accepted">>;
  respond(userId: string, accept: boolean): Promise<SocialResult<null>>;
  /** Remove a friend, or cancel an outgoing request. */
  remove(userId: string): Promise<SocialResult<null>>;
  list(): Promise<SocialResult<SocialLists>>;
  heartbeat(status: PresenceStatus): Promise<SocialResult<null>>;
  /** Appear offline now. Best effort, never throws. */
  goOffline(): Promise<void>;
  block(userId: string): Promise<SocialResult<null>>;
  unblock(userId: string): Promise<SocialResult<null>>;
  blocks(): Promise<SocialResult<readonly BlockEntry[]>>;
  /** A lobby member invites an online friend into their open lobby. */
  invite(lobbyId: string, friendId: string): Promise<SocialResult<null>>;
  /** Invites waiting for the caller: pending, unexpired, into an open lobby with room. */
  invites(): Promise<SocialResult<readonly InviteEntry[]>>;
  /** Decline, or accept and get the lobby's join code (the caller then joins with the lobby client). */
  resolveInvite(
    id: string,
    accept: boolean,
  ): Promise<SocialResult<{ readonly code: string } | null>>;
  /** Call `onChange` whenever the lists may have changed; the caller then calls `list`. */
  watch(onChange: () => void): Unsubscribe;
}

/** The friend code alphabet: the lobby's, so a code read aloud survives. */
const FRIEND_CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;

/** Upper-case and strip spaces and dashes. `null` when it cannot be a friend code. */
export function normalizeFriendCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, "").toUpperCase();
  return FRIEND_CODE_RE.test(code) ? code : null;
}

/** The code shown as `ABCD-EFGH`. */
export function formatFriendCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** The server treats a heartbeat older than this as offline. */
export const PRESENCE_TTL_MS = 90_000;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const REQUESTS_PER_HOUR = 20;
const MAX_FRIENDS = 100;
const MAX_PENDING = 30;

// ---------------------------------------------------------------------------------------------
// In-memory double
// ---------------------------------------------------------------------------------------------

interface Profile {
  handle: string;
  code: string;
  status: PresenceStatus;
  lastSeen: number;
  requestsOpen: boolean;
  log: number[];
}
/** What the double needs to know about a lobby; tests set it (the real server reads its tables). */
export interface MemoryLobby {
  readonly code: string;
  readonly modeId: string;
  readonly difficulty: string;
  readonly maxPlayers: number;
  readonly members: Set<string>;
  open: boolean;
}
interface Invite {
  id: string;
  lobbyId: string;
  from: string;
  to: string;
  state: "pending" | "accepted" | "declined";
  at: number;
}
const INVITE_TTL_MS = 300_000;
interface Pair {
  lo: string;
  hi: string;
  requestedBy: string;
  state: "pending" | "accepted";
  at: number;
}

const ok = <T>(value: T): SocialResult<T> => ({ ok: true, value });
const fail = (reason: SocialFailure): SocialResult<never> => ({ ok: false, reason });

/** One shared "server"; each player gets a {@link SocialClient} view via {@link MemorySocialServer.as}. */
export class MemorySocialServer {
  private readonly profiles = new Map<string, Profile>();
  private readonly handles = new Map<string, string>();
  private readonly pairs: Pair[] = [];
  private readonly blocked: { blocker: string; blocked: string }[] = [];
  private readonly watchers = new Set<{ userId: string; fn: () => void }>();
  private readonly lobbies = new Map<string, MemoryLobby>();
  private readonly inviteRows: Invite[] = [];
  private seq = 0;
  private inviteSeq = 0;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Give a user a leaderboard handle, as the real server has before social starts. */
  setHandle(userId: string, handle: string): void {
    this.handles.set(userId, handle);
  }

  /** Register or update a lobby the invites refer to. */
  setLobby(id: string, lobby: MemoryLobby): void {
    this.lobbies.set(id, lobby);
  }

  private newCode(): string {
    // Deterministic for tests: a counter written in the 32-character alphabet.
    this.seq += 1;
    let n = this.seq;
    let code = "";
    for (let i = 0; i < 8; i++) {
      code = (ALPHABET[n % 32] ?? "A") + code;
      n = Math.floor(n / 32);
    }
    return code;
  }

  private isBlocked(a: string, b: string): boolean {
    return this.blocked.some(
      (x) => (x.blocker === a && x.blocked === b) || (x.blocker === b && x.blocked === a),
    );
  }
  private pair(a: string, b: string): Pair | undefined {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    return this.pairs.find((p) => p.lo === lo && p.hi === hi);
  }
  private drop(a: string, b: string): void {
    const i = this.pairs.findIndex((p) => this.pair(a, b) === p);
    if (i >= 0) this.pairs.splice(i, 1);
  }
  private notify(...users: string[]): void {
    for (const w of [...this.watchers]) if (users.includes(w.userId)) w.fn();
  }

  as(userId: string): SocialClient {
    const me = (): Profile | undefined => this.profiles.get(userId);
    return {
      ensureProfile: () => {
        const handle = this.handles.get(userId);
        if (handle === undefined) return Promise.resolve(fail("no-profile"));
        let p = me();
        if (p === undefined) {
          p = {
            handle,
            code: this.newCode(),
            status: "online",
            lastSeen: 0,
            requestsOpen: true,
            log: [],
          };
          this.profiles.set(userId, p);
        }
        p.handle = handle;
        return Promise.resolve(ok({ handle, friendCode: p.code }));
      },
      regenerateCode: () => {
        const p = me();
        if (p === undefined) return Promise.resolve(fail("no-profile"));
        p.code = this.newCode();
        return Promise.resolve(ok(p.code));
      },
      request: (target) => {
        const p = me();
        if (p === undefined) return Promise.resolve(fail("no-profile"));
        const t = target.trim();
        const now = this.now();
        p.log = p.log.filter((x) => x > now - 3_600_000);
        p.log.push(now);
        if (p.log.length > REQUESTS_PER_HOUR) return Promise.resolve(fail("rate-limited"));
        const code = normalizeFriendCode(t);
        let tid: string | undefined;
        for (const [id, q] of this.profiles) {
          if ((code !== null && q.code === code) || q.handle.toLowerCase() === t.toLowerCase())
            tid = id;
        }
        const tp = tid === undefined ? undefined : this.profiles.get(tid);
        if (tid === undefined || tp === undefined) return Promise.resolve(fail("not-found"));
        if (tid === userId) return Promise.resolve(fail("self"));
        if (this.isBlocked(userId, tid)) return Promise.resolve(fail("not-found"));
        const existing = this.pair(userId, tid);
        if (existing !== undefined) {
          if (existing.state === "accepted") return Promise.resolve(fail("already-friends"));
          if (existing.requestedBy === userId) return Promise.resolve(ok("pending" as const));
          existing.state = "accepted";
          this.notify(userId, tid);
          return Promise.resolve(ok("accepted" as const));
        }
        if (!tp.requestsOpen) return Promise.resolve(fail("not-found"));
        const pending = this.pairs.filter(
          (x) => x.state === "pending" && x.requestedBy === userId,
        ).length;
        const friends = this.pairs.filter(
          (x) => x.state === "accepted" && (x.lo === userId || x.hi === userId),
        ).length;
        if (pending >= MAX_PENDING || friends >= MAX_FRIENDS)
          return Promise.resolve(fail("too-many"));
        this.pairs.push({
          lo: userId < tid ? userId : tid,
          hi: userId < tid ? tid : userId,
          requestedBy: userId,
          state: "pending",
          at: now,
        });
        this.notify(userId, tid);
        return Promise.resolve(ok("pending" as const));
      },
      respond: (other, accept) => {
        const f = this.pair(userId, other);
        if (f === undefined || f.state !== "pending" || f.requestedBy === userId) {
          return Promise.resolve(fail("not-found"));
        }
        if (accept) f.state = "accepted";
        else this.drop(userId, other);
        this.notify(userId, other);
        return Promise.resolve(ok(null));
      },
      remove: (other) => {
        this.drop(userId, other);
        this.notify(userId, other);
        return Promise.resolve(ok(null));
      },
      list: () => {
        const now = this.now();
        const lists = {
          friends: [] as FriendEntry[],
          incoming: [] as RequestEntry[],
          outgoing: [] as RequestEntry[],
        };
        for (const f of this.pairs) {
          if (f.lo !== userId && f.hi !== userId) continue;
          const other = f.lo === userId ? f.hi : f.lo;
          const q = this.profiles.get(other);
          if (q === undefined || this.isBlocked(userId, other)) continue;
          if (f.state === "accepted") {
            const online = q.lastSeen > now - PRESENCE_TTL_MS;
            lists.friends.push({
              userId: other,
              handle: q.handle,
              online,
              status: online ? q.status : null,
            });
          } else if (f.requestedBy === other)
            lists.incoming.push({ userId: other, handle: q.handle });
          else lists.outgoing.push({ userId: other, handle: q.handle });
        }
        lists.friends.sort(
          (a, b) => Number(b.online) - Number(a.online) || a.handle.localeCompare(b.handle),
        );
        return Promise.resolve(ok(lists));
      },
      heartbeat: (status) => {
        const p = me();
        if (p === undefined) return Promise.resolve(fail("no-profile"));
        p.status = status;
        p.lastSeen = this.now();
        return Promise.resolve(ok(null));
      },
      goOffline: () => {
        const p = me();
        if (p !== undefined) p.lastSeen = 0;
        return Promise.resolve();
      },
      block: (other) => {
        if (other === userId) return Promise.resolve(fail("self"));
        if (!this.blocked.some((b) => b.blocker === userId && b.blocked === other)) {
          this.blocked.push({ blocker: userId, blocked: other });
        }
        this.drop(userId, other);
        this.notify(userId, other);
        return Promise.resolve(ok(null));
      },
      unblock: (other) => {
        const i = this.blocked.findIndex((b) => b.blocker === userId && b.blocked === other);
        if (i >= 0) this.blocked.splice(i, 1);
        return Promise.resolve(ok(null));
      },
      blocks: () => {
        return Promise.resolve(
          ok(
            this.blocked
              .filter((b) => b.blocker === userId)
              .map((b) => ({
                userId: b.blocked,
                handle: this.profiles.get(b.blocked)?.handle ?? null,
              })),
          ),
        );
      },
      invite: (lobbyId, friendId) => {
        const lob = this.lobbies.get(lobbyId);
        if (lob === undefined || !lob.members.has(userId))
          return Promise.resolve(fail("not-member"));
        if (!lob.open) return Promise.resolve(fail("not-open"));
        const f = this.pair(userId, friendId);
        if (f?.state !== "accepted" || this.isBlocked(userId, friendId)) {
          return Promise.resolve(fail("not-friends"));
        }
        const q = this.profiles.get(friendId);
        const now = this.now();
        if (q === undefined || q.lastSeen <= now - PRESENCE_TTL_MS)
          return Promise.resolve(fail("offline"));
        if (lob.members.has(friendId)) return Promise.resolve(fail("already-in"));
        if (lob.members.size >= lob.maxPlayers) return Promise.resolve(fail("full"));
        const recent = this.inviteRows.filter(
          (i) => i.from === userId && i.at > now - 60_000,
        ).length;
        if (recent >= 10) return Promise.resolve(fail("rate-limited"));
        for (let i = this.inviteRows.length - 1; i >= 0; i--) {
          const r = this.inviteRows[i];
          if (r?.lobbyId === lobbyId && r.to === friendId && r.state === "pending")
            this.inviteRows.splice(i, 1);
        }
        this.inviteRows.push({
          id: `inv${++this.inviteSeq}`,
          lobbyId,
          from: userId,
          to: friendId,
          state: "pending",
          at: now,
        });
        this.notify(friendId);
        return Promise.resolve(ok(null));
      },
      invites: () => {
        const now = this.now();
        const out: InviteEntry[] = [];
        for (const i of this.inviteRows) {
          const lob = this.lobbies.get(i.lobbyId);
          const from = this.profiles.get(i.from);
          if (i.to !== userId || i.state !== "pending" || now - i.at >= INVITE_TTL_MS) continue;
          if (lob === undefined || !lob.open || lob.members.size >= lob.maxPlayers) continue;
          if (from === undefined || this.isBlocked(i.from, userId)) continue;
          out.push({
            id: i.id,
            fromHandle: from.handle,
            modeId: lob.modeId,
            difficulty: lob.difficulty,
            players: lob.members.size,
            maxPlayers: lob.maxPlayers,
          });
        }
        return Promise.resolve(ok(out));
      },
      resolveInvite: (id, accept) => {
        const i = this.inviteRows.find((r) => r.id === id && r.to === userId);
        if (i?.state !== "pending") return Promise.resolve(fail("expired"));
        if (!accept) {
          i.state = "declined";
          return Promise.resolve(ok(null));
        }
        const lob = this.lobbies.get(i.lobbyId);
        if (
          lob === undefined ||
          !lob.open ||
          this.now() - i.at >= INVITE_TTL_MS ||
          this.isBlocked(i.from, userId)
        ) {
          i.state = "declined";
          return Promise.resolve(fail("expired"));
        }
        i.state = "accepted";
        return Promise.resolve(ok({ code: lob.code }));
      },
      watch: (onChange) => {
        const w = { userId, fn: onChange };
        this.watchers.add(w);
        return () => void this.watchers.delete(w);
      },
    };
  }
}
